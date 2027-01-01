import type { StyleId } from '../styles.js';
import type { Family } from './furnishings.js';

/** What the rooms of each style are furnished with. */
export const ROOM_FAMILIES: Readonly<Record<StyleId, Family>> = {
  medieval: 'old', eastern: 'low', xianxia: 'low', oasis: 'low', steampunk: 'steam', western: 'old', modern: 'modern', cyberpunk: 'modern', space: 'space', colony: 'space', wasteland: 'modern', gothic: 'old', infernal: 'old', ironfaith: 'steam',
};
