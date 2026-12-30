import { PieceCanvas } from './tile-wall.js';
import type { Light } from './tile-lights.js';
import type { Rgb } from './tile-pixels.js';

/** What the pixels of a picture of a bridge show: by pixel, on which row of the ground that stands, counted from the top of the picture, and 1 for the bridge itself, which one walks over, 0 for what stands on it. */
export interface Stands {
  readonly rows: Int16Array;
  readonly decks: Uint8Array;
}

/** Below this share what lies over something, as a shade, leaves that what one sees there. */
const FAINT = 0.5;

/** A {@link PieceCanvas} that knows what all that was put on it is of. */
export class BridgeCanvas extends PieceCanvas {
  private readonly rows: Int16Array;
  private readonly decks: Uint8Array;
  private row = 0;
  private deck = 0;

  constructor(left: number, width: number, height: number) {
    super(left, width, height);
    [this.rows, this.decks] = [new Int16Array(width * height), new Uint8Array(width * height)];
  }

  /** From here on all that is put stands on the row `y` of the ground, or is the bridge itself over that. */
  on(y: number, isDeck: boolean): void {
    this.row = y - this.top;
    this.deck = Number(isDeck);
  }

  override put(x: number, y: number, color: Rgb, share = 1, light?: Light | null): void {
    const isOver = share < FAINT && this.has(x, y);
    super.put(x, y, color, share, light);
    if (isOver) return;
    const at = this.indexOf(x, y);
    this.rows[at] = this.row;
    this.decks[at] = this.deck;
  }

  /** What {@link cut} gives, with what it shows. */
  cutStanding(): (NonNullable<ReturnType<PieceCanvas['cut']>> & Stands) | null {
    const cut = this.cut();
    if (!cut) return null;
    const { left, top, pixels: { width, height } } = cut;
    const [rows, decks] = [new Int16Array(width * height), new Uint8Array(width * height)];
    for (let y = 0; y < height; y++) {
      const from = this.indexOf(left, top + y);
      for (let x = 0; x < width; x++) rows[y * width + x] = this.rows[from + x] + this.top - top;
      decks.set(this.decks.subarray(from, from + width), y * width);
    }
    return { ...cut, rows, decks };
  }
}
