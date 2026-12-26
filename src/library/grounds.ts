import type { TileBuildings, TileLayer, TileProp, TileRecipe } from '../tile-recipe.js';
import { mottled } from './tile-parts.js';

type Pattern = Omit<TileLayer, 'color' | 'lit'>;
/** The colour of a pattern, or that and the one it has at night. */
type PatternColor = string | Pick<TileLayer, 'color' | 'lit'>;
type Colors<P extends readonly Pattern[]> = readonly [base: string, dark: string, light: string, ...patterns: { readonly [K in keyof P]: PatternColor }];

const inColor = (color: PatternColor) => (typeof color === 'string' ? { color } : color);

/**
 * A ground that several styles have, each in its own colours: the base, its darker and its lighter patches, and one for each of `patterns`.
 * A number changed here changes all of them; a style that is to differ writes its ground out.
 */
function ground<const P extends readonly Pattern[]>(height: number, patterns: P, same: Partial<TileRecipe> = {}) {
  return ([base, dark, light, ...colors]: Colors<P>, props: readonly TileProp[] = []): TileRecipe => ({
    height,
    liquid: false,
    ...same,
    ground: { base, layers: [...mottled(dark, light), ...patterns.map((pattern, i) => ({ ...pattern, ...inColor(colors[i]) }))] },
    props,
  });
}

export const meadow = ground(5, []);
export const hillside = ground(6, []);
export const forestFloor = ground(7, []);
export const mountainside = ground(8, []);

export const dunes = ground(2, [{ pattern: 'waves', size: 7, amount: 5 }]);
export const fineSand = ground(2, [{ pattern: 'grains', size: 1, amount: 1 }]);
export const driftedSnow = ground(6, [{ pattern: 'waves', size: 8, amount: 3 }]);
export const crackedEarth = ground(4, [{ pattern: 'cracks', size: 8, amount: 1 }]);

export const openSea = ground(0, [{ pattern: 'waves', size: 6, amount: 2 }], { liquid: true });
export const stillWater = ground(0, [{ pattern: 'waves', size: 8, amount: 1 }], { liquid: true });
export const runningWater = ground(1, [{ pattern: 'waves', size: 5, amount: 2 }], { liquid: true });

export const tilledSoil = ground(5, [{ pattern: 'grains', size: 3, amount: 1 }]);
/** Where many feet go. */
export const troddenEarth = ground(4, [{ pattern: 'grains', size: 1, amount: 1 }], { land: 'around' });
/** Flagstones around one large building. */
export const flaggedCourt = ground(4, [{ pattern: 'plates', size: 8, amount: 5 }], { land: 'around' });
/** A city: what shows of its ground between the `buildings`, the base with darker patches and lighter grit. */
export function builtOver([base, dark, light]: Colors<[]>, buildings: TileBuildings, props: readonly TileProp[] = []): TileRecipe {
  const layers: TileLayer[] = [{ pattern: 'blotches', color: dark, size: 5, amount: 3 }, { pattern: 'grains', color: light, size: 1, amount: 3 }];
  return { height: 5, liquid: false, ground: { base, layers }, props, buildings };
}

/** `recipe` with a ground that shines at night as it looks by day. */
export function fiery({ ground, ...recipe }: TileRecipe): TileRecipe {
  return { ...recipe, ground: { ...ground, shines: true } };
}

/** Where people work: stained, with grit in it. */
export const stainedYard = ground(4, [{ pattern: 'blotches', size: 6, amount: 2 }, { pattern: 'grains', size: 3, amount: 1 }]);
export const strewnRubble = ground(5, [{ pattern: 'blotches', size: 7, amount: 2 }, { pattern: 'grains', size: 3, amount: 1 }]);

export const pavedRoad = ground(3, [{ pattern: 'bricks', size: 3, amount: 5 }], { strip: { width: 3 } });
const beatenEarth = ground(3, [{ pattern: 'grains', size: 4, amount: 1 }]);
/** A road of earth, which goes over water on `planks`. */
export const dirtRoad = (colors: Parameters<typeof beatenEarth>[0], planks = '#9f6d3a'): TileRecipe => ({ ...beatenEarth(colors), strip: { width: 3, planks } });

/** The house of a rich household: it stands on the land around it, and `ground` is the garden of one with land of its own or with none around it. */
export function tendedGrounds(ground: TileRecipe['ground'], houses: readonly TileProp[]): TileRecipe {
  return { height: 6, liquid: false, land: 'around', ground, props: houses };
}

/** {@link tendedGrounds} with a lawn mown in stripes, and bushes and flowers on it. */
export function mownLawn([base, dark, stripe, bush, flower]: readonly [base: string, dark: string, stripe: string, bush: string, flower: string], houses: readonly TileProp[]): TileRecipe {
  const layers: TileLayer[] = [
    { pattern: 'grains', color: dark, size: 1, amount: 2 },
    { pattern: 'stripes', color: stripe, size: 10, amount: 4 },
    { pattern: 'dots', color: bush, size: 9, amount: 1 },
    { pattern: 'dots', color: flower, size: 5, amount: 1 },
  ];
  return tendedGrounds({ base, layers }, houses);
}
