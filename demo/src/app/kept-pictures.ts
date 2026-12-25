import { DOCUMENT, Injectable, inject } from '@angular/core';

/** The most pixels kept, of 4 bytes each: every style of the picker and about fifteen maps of the usual size. */
export const MOST_KEPT = 8_000_000;

/** Pictures of maps that were painted once, by their `pictureKey`, for as long as the page is open; the one longest unused goes first. */
@Injectable({ providedIn: 'root' })
export class KeptPictures {
  private readonly document = inject(DOCUMENT);
  private readonly pictures = new Map<string, HTMLCanvasElement>();
  private pixels = 0;

  find(key: string): HTMLCanvasElement | undefined {
    const picture = this.pictures.get(key);
    if (!picture) return undefined;
    // A map goes by the order things were put in.
    this.pictures.delete(key);
    this.pictures.set(key, picture);
    return picture;
  }

  /** Keeps a copy of what `canvas` shows now. */
  keep(key: string, canvas: HTMLCanvasElement): void {
    if (this.find(key)) return;
    const picture = this.document.createElement('canvas');
    [picture.width, picture.height] = [canvas.width, canvas.height];
    picture.getContext('2d')?.drawImage(canvas, 0, 0);
    this.pictures.set(key, picture);
    this.pixels += picture.width * picture.height;
    for (const [oldest, unused] of this.pictures) {
      if (this.pixels <= MOST_KEPT) return;
      this.pixels -= unused.width * unused.height;
      this.pictures.delete(oldest);
      // Safari holds on to the pixels of a canvas that nothing refers to until it has none.
      unused.width = 0;
    }
  }
}
