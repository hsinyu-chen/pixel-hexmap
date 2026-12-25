import { MOUND_ROOM, Mound, moundHalfSpan, moundTones } from './tile-mound.js';
import { PEAK_ROOM, Peak, peakHalfSpan, peakTones } from './tile-peak.js';
import type { Ink, Rgb } from './tile-pixels.js';
import type { PeakShape, RiseShape, TileShape } from './tile-recipe.js';
import type { DrawnRoom, Rise, Summit } from './tile-summits.js';

/** How a shape that rises is drawn, and how the props of it stand over their land; heights are shares of the tallest. */
export interface RiseRule {
  /** How wide a prop of normal size is at most, in pixels at 24 a cell, which makes a flat one low. */
  readonly widest: number;
  /** How slowly the props thin out and shrink from the middle of the land outward. */
  readonly spread: number;
  /** The height of a large one at the edge, and what a cell of depth adds to it. */
  readonly high: { readonly least: number; readonly perCell: number };
  /** The least height of a small one between them, and the share of these that is kept. */
  readonly low: { readonly least: number; readonly kept: number };
  /** It is drawn only where its own land shows, not over what lies beside or on that. */
  readonly keepsToLand: boolean;
  /** How far its slopes reach at most to either side of the middle of a summit, in pixels at 24 a cell, and how much further it is drawn. */
  readonly halfSpan: (summit: Summit) => number;
  readonly room: DrawnRoom;
  /** Gives what draws the summits of a shape in its colours in `ink`, on ground of the colour `ground`, `scale` times as large. */
  readonly drawer: (colors: Pick<PeakShape, 'color' | 'top'>, ground: Rgb, ink: Ink) => (summit: Summit, scale: number) => Rise;
}

export const RISES: Readonly<Record<RiseShape['kind'], RiseRule>> = {
  peak: {
    widest: 132,
    spread: 0.4,
    high: { least: 16 / 66, perCell: 18 / 66 },
    low: { least: 6 / 66, kept: 1 },
    keepsToLand: false,
    halfSpan: peakHalfSpan,
    room: PEAK_ROOM,
    drawer: (colors, ground, ink) => {
      const tones = peakTones(colors, ground, ink);
      return (summit, scale) => new Peak(summit, tones, scale);
    },
  },
  mound: {
    widest: 96,
    spread: 0.7,
    high: { least: 34 / 66, perCell: 8 / 66 },
    low: { least: 16 / 66, kept: 0.6 },
    keepsToLand: true,
    halfSpan: moundHalfSpan,
    room: MOUND_ROOM,
    drawer: (colors, _, ink) => {
      const tones = moundTones(colors, ink);
      return (summit, scale) => new Mound(summit, tones, scale);
    },
  },
};

export function isRise(shape: TileShape): shape is RiseShape {
  return Object.hasOwn(RISES, shape.kind);
}
