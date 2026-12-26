import type { TileProp, TileRecipe } from '../tile-recipe.js';
import type { BuiltinTileId, RegionTileId, Style, VillageTileId } from '../tile-sets.js';

/** What a style draws each kind of terrain with where a house has a cell to itself. */
export type Village = Readonly<Record<VillageTileId, TileRecipe> & Partial<Record<BuiltinTileId, TileRecipe>>>;

/** The kinds whose buildings have a cell each where one house does. */
const APART = ['town', 'structure', 'manor', 'industry', 'ruins'] as const satisfies readonly RegionTileId[];
type Apart = typeof APART[number];
/** The least pixels, its width times its height, of a picture that is all a cell has beside houses. */
const LEAST_ALONE = 70;

/** The kinds that have a cell each, with the pictures of `drawn`, else with those of `style` for any other map but the smallest. */
export function eachApart(style: Style & Readonly<Record<Apart, TileRecipe>>, drawn: Partial<Readonly<Record<Apart, readonly TileProp[]>>>): Readonly<Record<Apart, TileRecipe>> {
  const recipeOf = (kind: Apart): TileRecipe => ({ ...style[kind], layout: 'each', props: drawn[kind] ?? style[kind].props.filter(({ width, height }) => width * height >= LEAST_ALONE) });
  return Object.fromEntries(APART.map(kind => [kind, recipeOf(kind)])) as Readonly<Record<Apart, TileRecipe>>;
}

/** Draws a picture of `width` × `height` letters, a dot for none, by the last of `layers` that has one for a pixel. */
function picture(width: number, height: number, ...layers: readonly ((x: number, y: number) => string | null)[]): string[] {
  return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => (
    layers.reduceRight<string | null>((drawn, layer) => drawn ?? layer(x, y), null) ?? '.'
  )).join(''));
}

/** A house as its front shows from a little above, in whole pixels. */
interface House {
  readonly width: number;
  readonly roof: number;
  readonly wall: number;
  readonly chimney?: boolean;
}

/** How far a chimney reaches over its roof. */
const CHIMNEY = 2;

/**
 * A house with a shingled roof, narrower at its ridge, over a wall with a door and two windows. Letters: `o` outline, `h` ridge, `l` and `m`
 * roof in the light and beside it, `d` joints of the roof, `w` and `v` wall in the light and in the shade, `b` beam, `k` door, `g` window,
 * `s` and `t` chimney.
 */
export function gabledHouse({ width, roof, wall, chimney = false }: House): string[] {
  const top = chimney ? CHIMNEY : 0;
  const eaves = top + roof;
  const height = eaves + wall;
  const door = Math.round(width * 0.36);
  return picture(
    width,
    height,
    (x, y) => {
      if (y < eaves || x < 1 || x > width - 2) return null;
      if (x === 1 || x === width - 2 || y === height - 1) return 'o';
      if (y === eaves) return 'b';
      return x > width * 0.68 ? 'v' : 'w';
    },
    (x, y) => {
      if (y <= eaves || x < door || x > door + 3) return null;
      return y === eaves + 1 || x === door || x === door + 3 ? 'o' : 'k';
    },
    (x, y) => {
      if (y !== eaves + 2 && y !== eaves + 3) return null;
      if (x === 4 || x === width - 6) return 'g';
      return x === 3 || x === 5 || x === width - 7 || x === width - 5 ? 'o' : null;
    },
    (x, y) => {
      if (y < top || y >= eaves) return null;
      const inset = Math.round((eaves - 1 - y) * 0.45);
      if (x < inset || x > width - 1 - inset) return null;
      if (x === inset || x === width - 1 - inset || y === top || y === eaves - 1) return 'o';
      if (y === top + 1) return 'h';
      const course = Math.floor((y - top) / 3);
      if ((y - top) % 3 === 1 || (x + course * 2) % 5 === 0) return 'd';
      return x < width * 0.5 ? 'l' : 'm';
    },
    (x, y) => {
      if (!chimney || y > top + 3 || x < width - 7 || x > width - 4) return null;
      return y === 0 || x === width - 7 || x === width - 4 ? 'o' : x === width - 6 ? 's' : 't';
    },
  );
}

/** How far the edge of a crown is in and out of the oval it follows, and how much a leaf differs from those around it. */
const CROWN = { lobes: 0.06, tufts: 0.045, leaves: 0.42 } as const;

/** A tree with a round crown lit from the upper left. Letters: `o` outline, `h`, `l`, `m` and `d` leaves from light to dark, `t` and `u` trunk. */
export function roundTree(width: number, crown: number, trunk: number): string[] {
  const [middleX, middleY] = [(width - 1) / 2, (crown - 1) / 2];
  const isLeaf = (x: number, y: number) => {
    const [across, down] = [(x - middleX) / (width / 2), (y - middleY) / (crown / 2)];
    const angle = Math.atan2(down, across);
    return Math.hypot(across, down) < 0.97 + CROWN.lobes * Math.sin(angle * 7 + 1) + CROWN.tufts * Math.sin(angle * 4);
  };
  const foot = Math.floor(middleX);
  return picture(
    width,
    crown + trunk,
    (x, y) => {
      if (trunk === 0 || y < crown - 2 || x < foot - 1 || x > foot + 2) return null;
      return x === foot - 1 || x === foot + 2 || y === crown + trunk - 1 ? 'o' : x === foot ? 't' : 'u';
    },
    (x, y) => {
      if (!isLeaf(x, y)) return null;
      if (!isLeaf(x - 1, y) || !isLeaf(x + 1, y) || !isLeaf(x, y - 1) || !isLeaf(x, y + 1)) return 'o';
      const speckle = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
      const light = (middleX - x) / width + (middleY - y) / crown + (speckle - Math.floor(speckle) - 0.5) * CROWN.leaves;
      return light > 0.34 ? 'h' : light > 0.06 ? 'l' : light > -0.26 ? 'm' : 'd';
    },
  );
}

/** A conifer of `tiers` skirts of branches, each wider than the one above. Letters: `o` outline, `l`, `m` and `d` needles from light to dark, `h` what lies on them, `t` trunk. */
export function tieredFir(width: number, height: number, tiers: number): string[] {
  const trunk = 2;
  const tier = (height - trunk) / tiers;
  const middle = (width - 1) / 2;
  const halfAt = (y: number) => {
    const step = Math.min(tiers - 1, Math.floor(y / tier));
    const within = (y - step * tier) / tier;
    return Math.max(0.6, middle * ((step + within * 1.25) / (tiers + 0.25)) + 0.6);
  };
  const isNeedle = (x: number, y: number) => y >= 0 && y < height - trunk && Math.abs(x - middle) <= halfAt(y);
  return picture(
    width,
    height,
    (x, y) => (y >= height - trunk && Math.abs(x - middle) < 1.6 ? (Math.abs(x - middle) > 0.9 || y === height - 1 ? 'o' : 't') : null),
    (x, y) => {
      if (!isNeedle(x, y)) return null;
      if (!isNeedle(x - 1, y) || !isNeedle(x + 1, y) || !isNeedle(x, y - 1) || !isNeedle(x, y + 1)) return 'o';
      const within = y / tier - Math.floor(y / tier);
      const side = (x - middle) / width;
      if (within < 0.45 && side < 0.12) return 'h';
      return side < -0.12 ? 'l' : side < 0.16 ? 'm' : 'd';
    },
  );
}
