import { DOCUMENT, Injectable, inject, linkedSignal, signal } from '@angular/core';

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

/** The models a visitor has connected, read without the library: that is loaded once one of them is to be asked or set. */
@Injectable({ providedIn: 'root' })
export class SavedModels {
  private readonly window = inject(DOCUMENT).defaultView;
  /** This browser keeps what is saved on this page; not where its site data is blocked. */
  readonly areKept = signal(true);
  readonly all = signal<readonly SavedModel[]>([]);
  /** The id of the model to ask, a saved one or {@link BUILT_IN}: one that was just added, or else the same as before. */
  readonly chosen = linkedSignal<readonly SavedModel[], string | undefined>({
    source: this.all,
    computation: (all, previous) => {
      const added = all.find(({ id }) => !previous?.source.some(known => known.id === id));
      if (!added && previous?.value === BUILT_IN) return BUILT_IN;
      return (added ?? all.find(({ id }) => id === previous?.value) ?? all.at(0))?.id;
    },
  });

  constructor() {
    void this.refresh();
  }

  /** Reads again what is saved. */
  async refresh(): Promise<void> {
    const saved = await savedIn(this.window).catch(() => null);
    this.areKept.set(saved !== null);
    this.all.set((saved ?? []).map(({ id, name }) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)));
  }
}

/** Rejects where the browser gives a page no database. */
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
        reading.onerror = () => resolve([]);
      } catch {
        resolve([]);
      } finally {
        database.close();
      }
    };
  });
}
