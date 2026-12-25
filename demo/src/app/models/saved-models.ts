import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';

/** The database of this browser that the library keeps the settings of each model in. */
export const MODELS_DATABASE = 'pixel-hexmap-models';
/** The one store in it, as `BrowserIndexedDBStorage` of the library calls it. */
const STORE = 'configs';

/** The id of the model that comes with the browser, beside those of the saved ones. */
export const BUILT_IN = 'built-in';

/** The settings of a model as far as they show in a list: no key, and no address. */
export interface SavedModel {
  readonly id: string;
  readonly name: string;
}

const STORED_AS = 'pixel-hexmap-demo-model';

/** The models there are, and the one the visitor chose. Those they connected are read without the library: that is loaded once one of them is to be asked or set. */
@Injectable({ providedIn: 'root' })
export class SavedModels {
  private readonly window = inject(DOCUMENT).defaultView;
  /** This browser keeps what is saved on this page; not where its site data is blocked. */
  readonly areKept = signal(true);
  /** Null until they were read. */
  private readonly read = signal<readonly SavedModel[] | null>(null);
  readonly all = computed(() => this.read() ?? []);
  /** The browser has a model of its own; null until that was asked. */
  readonly hasBuiltIn = signal<boolean | null>(null);

  private readonly set = signal(this.stored());
  /** The id the visitor chose, a saved one or {@link BUILT_IN}, there or not; null for somebody who never did. */
  readonly chosen = this.set.asReadonly();
  /** The chosen one, if it is there. */
  readonly toAsk = computed(() => {
    const chosen = this.chosen();
    return (chosen === BUILT_IN ? this.hasBuiltIn() : this.all().some(({ id }) => id === chosen)) ? chosen : null;
  });
  /** The chosen one is among those saved here, which could not be read yet: nobody knows whether it is there. */
  readonly isUnread = computed(() => this.read() === null && !this.areKept() && this.chosen() !== null && this.chosen() !== BUILT_IN);
  /** The chosen one was looked for, and is not there. */
  readonly isLost = computed(() => this.chosen() !== null && this.toAsk() === null && (this.chosen() === BUILT_IN ? this.hasBuiltIn : this.read)() !== null);

  private readings = 0;

  constructor() {
    void this.refresh();
  }

  /**
   * Chooses the model `id`, for later visits with this browser as well. Only for an act of the visitor: another model can cost money, and gets
   * their words.
   */
  choose(id: string): void {
    this.set.set(id);
    try {
      this.window?.localStorage.setItem(STORED_AS, id);
    } catch {
      this.forget();
    }
  }

  /** Has the next visit begin without a choice, where the new one cannot be kept: the one before is not to come back by itself. */
  private forget(): void {
    try {
      this.window?.localStorage.removeItem(STORED_AS);
    } catch {
      // A browser that keeps nothing holds no choice from before.
    }
  }

  /** Chooses a model that the visitor just connected here. */
  add({ id, name }: SavedModel): void {
    this.readings++;
    this.read.set(sorted([...this.all().filter(one => one.id !== id), { id, name }]));
    this.choose(id);
  }

  /** Reads again what is saved; where that fails, the list stays as it was. */
  async refresh(): Promise<void> {
    const reading = ++this.readings;
    const saved = await savedIn(this.window).catch(() => null);
    // A later one knows more.
    if (reading !== this.readings) return;
    this.areKept.set(saved !== null);
    if (saved) this.read.set(sorted(saved.map(({ id, name }) => ({ id, name }))));
  }

  private stored(): string | null {
    try {
      return this.window?.localStorage.getItem(STORED_AS) ?? null;
    } catch {
      return null;
    }
  }
}

function sorted(models: readonly SavedModel[]): readonly SavedModel[] {
  return [...models].sort((a, b) => a.name.localeCompare(b.name));
}

/** Rejects where they cannot be read, as in a browser that gives a page no database. */
function savedIn(window: Window | null): Promise<readonly SavedModel[]> {
  return new Promise((resolve, reject) => {
    const opening = window!.indexedDB.open(MODELS_DATABASE);
    let isNew = false;
    // There is none yet. The library makes its store only in a database it creates itself.
    opening.onupgradeneeded = () => {
      isNew = true;
      opening.transaction!.abort();
    };
    opening.onerror = () => (isNew ? resolve([]) : reject(opening.error));
    opening.onsuccess = () => {
      const database = opening.result;
      try {
        const reading = database.transaction(STORE).objectStore(STORE).getAll();
        reading.onsuccess = () => resolve(reading.result);
        reading.onerror = () => reject(reading.error);
      } catch (e) {
        reject(e);
      } finally {
        database.close();
      }
    };
  });
}
