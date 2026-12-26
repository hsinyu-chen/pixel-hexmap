import { Injectable } from '@angular/core';
import type { HexCanvas, MapSnapshot } from 'pixel-hexmap/draw';

/** The most pixels kept, of 4 bytes each: every style of the picker and about fifteen maps of the usual size, or a few of those with their lights. */
export const MOST_KEPT = 8_000_000;

/** Pictures of maps that were painted once, by their `pictureKey`, for as long as the page is open; the one longest unused goes first. */
@Injectable({ providedIn: 'root' })
export class KeptPictures {
  private readonly pictures = new Map<string, MapSnapshot>();
  private pixels = 0;

  find(key: string): MapSnapshot | undefined {
    const picture = this.pictures.get(key);
    if (!picture) return undefined;
    // A map goes by the order things were put in.
    this.pictures.delete(key);
    this.pictures.set(key, picture);
    return picture;
  }

  /** Keeps a snapshot of the map that `painter` has on its canvas now; nothing while not all of that is there. */
  keep(key: string, painter: Pick<HexCanvas, 'snapshot'>): void {
    if (this.find(key)) return;
    const picture = painter.snapshot();
    if (!picture) return;
    this.pictures.set(key, picture);
    this.pixels += picture.pixelCount;
    for (const [oldest, unused] of this.pictures) {
      if (this.pixels <= MOST_KEPT) return;
      this.pixels -= unused.pixelCount;
      this.pictures.delete(oldest);
      unused.dispose();
    }
  }
}
