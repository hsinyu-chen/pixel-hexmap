import { COLONY_PLACES } from './library/colony-places.js';
import { CYBERPUNK_PLACES } from './library/cyberpunk-places.js';
import { EASTERN_PLACES } from './library/eastern-places.js';
import { GOTHIC_PLACES } from './library/gothic-places.js';
import { INFERNAL_PLACES } from './library/infernal-places.js';
import { MODERN_PLACES } from './library/modern-places.js';
import { OASIS_PLACES } from './library/oasis-places.js';
import type { Places } from './library/place-parts.js';
import { SHARED_PLACES } from './library/shared-places.js';
import { SPACE_PLACES } from './library/space-places.js';
import { STEAMPUNK_PLACES } from './library/steampunk-places.js';
import { WASTELAND_PLACES } from './library/wasteland-places.js';
import { WESTERN_PLACES } from './library/western-places.js';
import { XIANXIA_PLACES } from './library/xianxia-places.js';
import type { PlaceKind } from './place-kinds.js';
import { hash, noise } from './tile-noise.js';
import { BLACK, emptyPixels, lightness, mixed, type Rgb } from './tile-pixels.js';
import { TILE_SIDE } from './tile-recipe.js';
import type { TileSetId } from './tile-sets.js';
import { SHADOW_ALPHA, drawSprite, type Sprite } from './tile-sprite.js';
import { SHADOW } from './tile-summits.js';

/** What each style draws places with; a kind it leaves out has the shared picture, which is how `medieval` draws all of them. */
const PLACES: Readonly<Record<TileSetId, Places>> = {
  medieval: {},
  eastern: EASTERN_PLACES,
  xianxia: XIANXIA_PLACES,
  oasis: OASIS_PLACES,
  steampunk: STEAMPUNK_PLACES,
  western: WESTERN_PLACES,
  modern: MODERN_PLACES,
  cyberpunk: CYBERPUNK_PLACES,
  space: SPACE_PLACES,
  colony: COLONY_PLACES,
  wasteland: WASTELAND_PLACES,
  gothic: GOTHIC_PLACES,
  infernal: INFERNAL_PLACES,
};

/** The small picture of a place on a map of `style`: at most 32 pixels wide and 36 high where a cell is 24, in the middle over its lower edge. */
export function drawPlace(kind: PlaceKind, style: TileSetId): Sprite {
  return drawSprite(PLACES[style][kind] ?? SHARED_PLACES[kind], BLACK, TILE_SIDE);
}

/** The least alpha of what is drawn: a shadow and the light around a glow have less. */
const SOLID_ALPHA = 200;

interface Point { readonly x: number; readonly y: number }

/** The solid pixels of `sprite`, and what there is to know of them. */
function solidOf({ pixels: { width, height, data } }: Sprite) {
  const isInside = ({ x, y }: Point) => x >= 0 && y >= 0 && x < width && y < height;
  const isSolid = (at: Point) => isInside(at) && data[(at.y * width + at.x) * 4 + 3] >= SOLID_ALPHA;
  const colorAt = ({ x, y }: Point): Rgb => {
    const [r, g, b] = data.subarray((y * width + x) * 4);
    return [r, g, b];
  };
  const all = Array.from({ length: width * height }, (_, at): Point => ({ x: at % width, y: Math.floor(at / width) }));
  return { all, solid: all.filter(isSolid), isSolid, colorAt };
}

/** The pixels beside one along the rows and columns. */
const besides = ({ x, y }: Point): Point[] => [{ x: x - 1, y }, { x: x + 1, y }, { x, y: y - 1 }, { x, y: y + 1 }];

/** `points` in groups of those that lie side by side. */
function connected(points: readonly Point[]): Point[][] {
  const keyOf = ({ x, y }: Point) => `${x},${y}`;
  const left = new Map(points.map(point => [keyOf(point), point]));
  return points.flatMap(first => {
    if (!left.delete(keyOf(first))) return [];
    const group = [first];
    for (const point of group) for (const near of besides(point)) if (left.delete(keyOf(near))) group.push(near);
    return [group];
  });
}

/** An empty picture as large as `sprite`, and what paints a pixel of it. */
function canvasLike({ pixels: { width, height } }: Sprite) {
  const pixels = emptyPixels(width, height);
  const put = ({ x, y }: Point, color: Rgb, alpha = 255) => pixels.data.set([...color, alpha], (y * width + x) * 4);
  const isEmpty = ({ x, y }: Point) => pixels.data[(y * width + x) * 4 + 3] === 0;
  return { pixels, put, isEmpty };
}

const UNKNOWN = { light: [74, 81, 112], dark: [30, 33, 52], rim: [205, 214, 236] } as const satisfies Record<string, Rgb>;

/** `sprite` as somebody knows it who only heard of it: two dark tones, the lighter one where the picture is light, inside a pale rim. */
export function silhouetteOf(sprite: Sprite): Sprite {
  const { all, solid, isSolid, colorAt } = solidOf(sprite);
  const { pixels, put } = canvasLike(sprite);
  const mean = solid.reduce((total, at) => total + lightness(colorAt(at)), 0) / solid.length;
  for (const at of solid) put(at, lightness(colorAt(at)) > mean ? UNKNOWN.light : UNKNOWN.dark);
  const isRim = (at: Point) => besides(at).some(isSolid);
  for (const gap of connected(all.filter(at => !isSolid(at)))) {
    const edge = gap.filter(isRim);
    // A gap that would be more rim than opening is a pale blot, as between the struts of a lattice: it stays open.
    if (edge.length * 2 < gap.length) for (const at of edge) put(at, UNKNOWN.rim);
  }
  return { ...sprite, pixels };
}

const WHITE: Rgb = [255, 255, 255];
const SOOT: Rgb = [34, 28, 30];
const ASH: Rgb = [150, 142, 134];
/** How much of its height a column loses along the top, at least and at most: the most is lost where the picture is high and full, since what stands alone at the top tells the kind and a low part would fall in two. */
const BROKEN = { least: 0.03, most: 0.34 } as const;
/** A piece that nothing holds is gone when it is higher over the foot than `above` of the height and no larger than `size` of the picture: smoke, or the tip of a spire. */
const HANGING = { above: 0.4, size: 0.1 } as const;
/** Rubble, in the tones `l`, `m` and `d` from light to dark and an outline `o`: for either side of the foot, and what may lie between. */
const HEAPS = [
  ['...oo....', '..ollo...', '.oolmdoo.', 'olmoodmlo', 'olmdoommo', '.ooooooo.'],
  ['......oo..', '..oo.olmo.', '.ollooommo', 'olmmdolmdo', 'ommddoomdo', '.oooooooo.'],
] as const;
const STONE = ['.oo..', 'olmo.', 'omddo', '.ooo.'] as const;
/** At less than this height only single stones lie beside it: a heap would hide it. */
const LOW = 20;

/** `sprite` in ruins: broken along the top, scorched, with rubble at its foot. */
export function ruinOf(sprite: Sprite): Sprite {
  const { solid, colorAt } = solidOf(sprite);
  const { pixels, put, isEmpty } = canvasLike(sprite);
  const [xs, ys] = [solid.map(({ x }) => x), solid.map(({ y }) => y)];
  const [left, right, top, foot] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const salt = solid.length;

  const tops = new Map<number, number>();
  for (const { x, y } of solid) tops.set(x, Math.min(tops.get(x) ?? y, y));
  const widths = Array.from({ length: foot + 1 }, (_, y) => ys.filter(other => other === y).length);
  const widest = Math.max(...widths);
  const breaks = new Map([...tops].map(([x, highest]) => {
    const most = (foot - highest) * BROKEN.most;
    const rows = widths.slice(highest, highest + Math.ceil(most) + 1);
    const fullness = rows.reduce((total, width) => total + width, 0) / rows.length / widest;
    const bite = Math.max(0, noise(x / 4, 0, salt) * 1.8 - 0.8) * fullness ** 2 * ((foot - highest) / (foot - top));
    return [x, highest + Math.round((foot - highest) * BROKEN.least + most * bite + hash(x >> 1, 1, salt) * 2 * fullness)];
  }));
  const isGone = ({ x, y }: Point) => y < (breaks.get(x) ?? 0);
  const hangs = (part: readonly Point[]) => part.length < solid.length * HANGING.size && Math.max(...part.map(({ y }) => y)) < foot - (foot - top) * HANGING.above;
  for (const at of connected(solid.filter(at => !isGone(at))).filter(part => !hangs(part)).flat()) {
    const color = colorAt(at);
    const grey = lightness(color);
    const isTop = isGone({ x: at.x, y: at.y - 1 });
    const down = (at.y - (breaks.get(at.x) ?? 0)) / (foot - top);
    const soot = 0.14 + 0.5 * Math.max(0, 1 - down * 3) + (noise(at.x / 5, at.y / 5, salt + 1) > 0.62 ? 0.26 : 0);
    put(at, mixed(mixed(color, [grey, grey, grey], 0.35), isTop ? BLACK : SOOT, isTop ? 0.75 : soot));
  }

  const mean = solid.reduce<Rgb>((so, at, i) => mixed(so, colorAt(at), 1 / (i + 1)), BLACK);
  const stone = mixed(mean, ASH, 0.75);
  const tones: Readonly<Record<string, Rgb>> = { o: mixed(stone, BLACK, 0.78), l: mixed(stone, WHITE, 0.3), m: stone, d: mixed(stone, BLACK, 0.3) };
  const lay = (rows: readonly string[], from: number) => rows.forEach((row, j) => [...row].forEach((tone, i) => {
    if (tone !== '.') put({ x: from + i, y: foot - rows.length + 1 + j }, tones[tone]);
  }));
  const footing = solid.filter(({ y }) => y > foot - STONE.length).map(({ x }) => x);
  const [from, to] = [Math.max(left, Math.min(...footing) - 3), Math.min(right, Math.max(...footing) + 3)];
  const [one, other] = foot - top < LOW ? [STONE, STONE] : hash(0, 2, salt) < 0.5 ? HEAPS : [HEAPS[1], HEAPS[0]];
  const isRoomy = to - from + 1 > one[0].length + STONE[0].length + other[0].length;
  lay(one, from);
  if (isRoomy) lay(STONE, from + one[0].length + 1 + Math.floor(hash(1, 2, salt) * 4));
  const last = isRoomy ? other : STONE;
  lay(last, to + 1 - last[0].length);
  for (let x = left; x <= right; x++) if (!isEmpty({ x, y: foot })) put({ x, y: foot + 1 }, SHADOW, SHADOW_ALPHA);
  return { ...sprite, pixels };
}
