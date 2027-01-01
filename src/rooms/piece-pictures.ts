import { CLIMBING } from './pictures-to-climb.js';
import { KEEPING, type Drawing } from './pictures-to-keep.js';
import { SEEN } from './pictures-to-see.js';
import { SITTING } from './pictures-to-sit.js';
import { WORKING } from './pictures-to-work.js';
import type { PieceName } from './pieces.js';

/** How each piece is drawn. */
export const PICTURES: Readonly<Record<PieceName, Drawing>> = { ...CLIMBING, ...KEEPING, ...SITTING, ...WORKING, ...SEEN };
