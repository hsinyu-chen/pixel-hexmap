import { MOUND } from './tile-mound.js';
import { PEAK } from './tile-peak.js';
import type { RiseShape, TileShape } from './tile-recipe.js';
import type { RiseRule } from './tile-summits.js';

export const RISES: Readonly<Record<RiseShape['kind'], RiseRule>> = { peak: PEAK, mound: MOUND };

export function isRise(shape: TileShape): shape is RiseShape {
  return Object.hasOwn(RISES, shape.kind);
}
