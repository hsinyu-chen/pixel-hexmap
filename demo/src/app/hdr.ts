import { DOCUMENT, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

const STORED_AS = 'pixel-hexmap-demo-hdr';
const OFF = 'off';

/** Whether the lights on the map are brighter than white. */
@Injectable({ providedIn: 'root' })
export class Hdr {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly screen = this.window?.matchMedia('(dynamic-range: high)');
  private readonly isHdrScreen = signal(this.screen?.matches ?? false);
  private readonly isOffAtFirst = this.wasTurnedOff();
  private readonly wanted = signal(!this.isOffAtFirst);
  readonly isOn = this.wanted.asReadonly();
  /** This browser can show them, as far as the map found out; null until it tried. */
  readonly works = signal<boolean | null>(null);
  readonly isAsked = computed(() => this.isHdrScreen() && this.isOn() && this.works() !== false);
  /** There is something to turn on or off. */
  readonly isOffered = computed(() => this.isHdrScreen() && (this.works() ?? this.isOffAtFirst));

  constructor() {
    const follow = ({ matches }: MediaQueryListEvent) => this.isHdrScreen.set(matches);
    this.screen?.addEventListener('change', follow);
    inject(DestroyRef).onDestroy(() => this.screen?.removeEventListener('change', follow));
  }

  /** Turns them on or off, for later visits with this browser as well. */
  turn(isOn: boolean): void {
    this.wanted.set(isOn);
    try {
      if (isOn) this.window?.localStorage.removeItem(STORED_AS);
      else this.window?.localStorage.setItem(STORED_AS, OFF);
    } catch {
      // A browser that keeps nothing has them on again the next time.
    }
  }

  private wasTurnedOff(): boolean {
    try {
      return this.window?.localStorage.getItem(STORED_AS) === OFF;
    } catch {
      return false;
    }
  }
}
