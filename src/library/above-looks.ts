import type { AboveKind, AboveWord, TileAbove } from '../tile-recipe.js';
import { DEFAULT_TILE_SET, type TileSetId, type TileStyle } from '../tile-sets.js';

const above = (kind: AboveKind, amount: number, ...colors: string[]): TileAbove => ({ kind, amount, colors });

export const RIBBONS = above('ribbons', 9, '#ffffff', '#e6f6f6', '#d0e8ec', '#f0fafa');
/** Around single buildings: as many as over a range would fill the map. */
export const FEW_RIBBONS: TileAbove = { ...RIBBONS, amount: 4 };
export const GREY_MIST = above('ribbons', 4, '#b9c2c0', '#a3aeae', '#8d9a9c', '#a9b4b2');
export const EMBERS = above('lights', 7, '#ff8a3c', '#ffc05c');
/** Over works alone. */
export const FURNACE_SMOKE = above('smoke', 3, '#c9c6bf', '#4f4d4d');
export const DRONES = above('drones', 6, '#e1f0ff', '#282e42', '#ff3c5a');

type Words = Readonly<Record<Exclude<AboveWord, 'none'>, TileAbove>>;

const USUAL: Words = {
  clouds: above('puffs', 5, '#ffffff', '#e8f1f8', '#c3d5e6'),
  rain: above('rain', 9, '#cde4fa'),
  snow: above('snow', 9, '#ffffff', '#6e82a0'),
  smoke: above('smoke', 9, '#c8c0b6', '#5c5450'),
  birds: above('birds', 6, '#fafcff', '#282e42'),
  lights: above('lights', 9, '#ffe26e'),
};

/** What a style draws another way than the others do. */
const OF_STYLES: Readonly<Partial<Record<TileSetId, Partial<Words>>>> = {
  xianxia: { clouds: RIBBONS },
  eastern: { clouds: RIBBONS },
  steampunk: { clouds: above('puffs', 5, '#cbb89a', '#a08c74', '#6f5f52') },
  gothic: { clouds: GREY_MIST },
  infernal: { clouds: above('puffs', 5, '#6e3b40', '#472530', '#2a1620', '#ff7a3a'), smoke: above('smoke', 9, '#8a6a6c', '#2a1a22'), lights: EMBERS },
  ironfaith: { clouds: above('puffs', 5, '#b3ada2', '#8a847b', '#5f5b56'), smoke: { ...FURNACE_SMOKE, amount: 9 } },
  cyberpunk: {
    clouds: above('streaks', 5, '#7a6ab0', '#4a3f7a', '#2a5a72', '#ff4f9a'),
    rain: above('rain', 9, '#5ae1f0', '#5ae1f0', '#ff5abe'),
    smoke: above('smoke', 9, '#785aa0', '#4a3a68'),
    birds: DRONES,
    lights: above('lights', 9, '#50f0dc'),
  },
};

/** What `word` is on a map in the style `set`, in one of its own as in {@link DEFAULT_TILE_SET}; undefined for none. The same object each time. */
export function aboveIn(word: AboveWord, set: TileStyle['set'] = DEFAULT_TILE_SET): TileAbove | undefined {
  if (word === 'none') return undefined;
  return (typeof set === 'string' && OF_STYLES[set]?.[word]) || USUAL[word];
}
