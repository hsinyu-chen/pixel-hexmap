import { COLONY_PLACES } from './library/colony-places.js';
import { CYBERPUNK_PLACES } from './library/cyberpunk-places.js';
import { EASTERN_PLACES } from './library/eastern-places.js';
import { GOTHIC_PLACES } from './library/gothic-places.js';
import { INFERNAL_PLACES } from './library/infernal-places.js';
import { IRONFAITH_PLACES } from './library/ironfaith-places.js';
import { MODERN_PLACES } from './library/modern-places.js';
import { OASIS_PLACES } from './library/oasis-places.js';
import type { Places } from './library/place-parts.js';
import { SHARED_PLACES } from './library/shared-places.js';
import { SPACE_PLACES } from './library/space-places.js';
import { STEAMPUNK_PLACES } from './library/steampunk-places.js';
import { WASTELAND_PLACES } from './library/wasteland-places.js';
import { WESTERN_PLACES } from './library/western-places.js';
import { XIANXIA_PLACES } from './library/xianxia-places.js';
import { PLACE_KINDS, isPlaceKind, type PlaceKind } from './place-kinds.js';
import { hash, noise } from './tile-noise.js';
import { BLACK, emptyPixels, lightness, mixed, padded, type Pixels, type Rgb } from './tile-pixels.js';
import { TILE_SIDE } from './tile-recipe.js';
import { UNKNOWN_TILE_SET, isTileSetId, type TileSetId } from './tile-sets.js';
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
  ironfaith: IRONFAITH_PLACES,
};

/** The small picture of a place on a map of `style`: at most 32 pixels wide and 36 high where a cell is 24, in the middle over its lower edge. */
export function drawPlace(kind: PlaceKind, style: TileSetId): Sprite {
  if (!isPlaceKind(kind)) throw new Error(`"${String(kind)}": No kind of place has this name; there are ${PLACE_KINDS.join(', ')}.`);
  if (!isTileSetId(style)) throw new Error(`"${String(style)}": ${UNKNOWN_TILE_SET}`);
  return drawSprite(PLACES[style][kind] ?? SHARED_PLACES[kind], BLACK, TILE_SIDE);
}

/** The least alpha of what is drawn: a shadow and the light around a glow have less. */
const SOLID_ALPHA = 200;

interface Point { readonly x: number; readonly y: number }

const keyOf = ({ x, y }: Point) => `${x},${y}`;

/** Every pixel of a picture row by row, and of `room` more on every side. */
function gridOf(width: number, height: number, room = 0): Point[] {
  const across = width + 2 * room;
  return Array.from({ length: across * (height + 2 * room) }, (_, at) => ({ x: at % across - room, y: Math.floor(at / across) - room }));
}

/** The solid pixels of `sprite`, and what there is to know of them. */
function solidOf({ pixels: { width, height, data } }: Sprite) {
  const isInside = ({ x, y }: Point) => x >= 0 && y >= 0 && x < width && y < height;
  const isSolid = (at: Point) => isInside(at) && data[(at.y * width + at.x) * 4 + 3] >= SOLID_ALPHA;
  const colorAt = ({ x, y }: Point): Rgb => {
    const [r, g, b] = data.subarray((y * width + x) * 4);
    return [r, g, b];
  };
  return { solid: gridOf(width, height).filter(isSolid), isInside, isSolid, colorAt };
}

/** The pixels beside one along the rows and columns. */
const besides = ({ x, y }: Point): Point[] => [{ x: x - 1, y }, { x: x + 1, y }, { x, y: y - 1 }, { x, y: y + 1 }];

/** One with all that touch it, at a corner too. */
const around = ({ x, y }: Point): Point[] => [-1, 0, 1].flatMap(down => [-1, 0, 1].map(across => ({ x: x + across, y: y + down })));

/** `points` in groups of those that hold together by the pixels `near` each. */
function connected(points: readonly Point[], near: (at: Point) => readonly Point[]): Point[][] {
  const left = new Map(points.map(point => [keyOf(point), point]));
  return points.flatMap(first => {
    if (!left.delete(keyOf(first))) return [];
    const group = [first];
    for (const point of group) for (const other of near(point)) if (left.delete(keyOf(other))) group.push(other);
    return [group];
  });
}

/** An empty picture as large as `sprite` with `room` more on every side, and what paints a pixel of it, counted from the corner of `sprite`. */
function canvasLike({ pixels: { width, height } }: Sprite, room = 0) {
  const pixels = emptyPixels(width + 2 * room, height + 2 * room);
  const indexOf = ({ x, y }: Point) => ((y + room) * pixels.width + x + room) * 4;
  const put = (at: Point, color: Rgb, alpha = 255) => pixels.data.set([...color, alpha], indexOf(at));
  const isEmpty = (at: Point) => pixels.data[indexOf(at) + 3] === 0;
  return { pixels, put, isEmpty };
}

/**
 * The first `count` rings of pixels around what is solid in `sprite`, from the inside out; `count` is a whole number.
 * Coordinates count from the top left of the picture, so they can be negative or past its size.
 * A gap inside the picture has rings only where more of it stays open than all of them take together, so the first of three can differ from a single one:
 * for an edge that moves, ask once for the most rings and take from those.
 */
export function ringsAround(sprite: Sprite, count: number): Point[][] {
  const { pixels: { width, height } } = sprite;
  const { isSolid } = solidOf(sprite);
  const gaps = connected(gridOf(width, height, count).filter(at => !isSolid(at)), besides).map(gap => {
    let [rest, isBefore] = [gap, isSolid];
    const rings = Array.from({ length: count }, () => {
      const ring = rest.filter(at => besides(at).some(isBefore));
      const taken = new Set(ring.map(keyOf));
      rest = rest.filter(at => !taken.has(keyOf(at)));
      isBefore = at => taken.has(keyOf(at));
      return ring;
    });
    return { rings, isOpen: rest.length > gap.length - rest.length };
  });
  // The first gap holds the corner of the grid, so it is what lies around the picture.
  const ringed = gaps.filter(({ isOpen }, at) => at === 0 || isOpen);
  return Array.from({ length: count }, (_, ring) => ringed.flatMap(({ rings }) => rings[ring]));
}

/** `sprite` with an edge around it, a ring of pixels in each of `colors` from the inside out, and its picture as much larger on every side. The rings cover the shadow at the foot, the soft light around what glows and the light of what shines. */
export function outlined(sprite: Sprite, ...colors: readonly Rgb[]): Sprite {
  const room = colors.length;
  const pixels = padded(sprite.pixels, room);
  const light = sprite.light && padded(sprite.light, room);
  /** Paints a pixel of `picture`, counted from the corner of `sprite`. */
  const put = (picture: Pixels | undefined, { x, y }: Point, [r, g, b]: Rgb, alpha: number) => {
    if (!picture) return;
    const off = (picture.width - sprite.pixels.width) / 2;
    picture.data.set([r, g, b, alpha], ((y + off) * picture.width + x + off) * 4);
  };
  for (const [i, ring] of ringsAround(sprite, room).entries()) {
    for (const at of ring) {
      put(pixels, at, colors[i], 255);
      put(light, at, BLACK, 0);
    }
  }
  return { pixels, rim: sprite.rim + room, ...(light && { light }) };
}

const UNKNOWN = { light: [74, 81, 112], dark: [30, 33, 52], rim: [205, 214, 236] } as const satisfies Record<string, Rgb>;
/** The pixels of the smallest square that is room enough for a rim on both sides and an opening between. */
const ROOM = gridOf(3, 3);

/** `sprite` as somebody knows it who only heard of it, without its lights: two dark tones, the lighter one where the picture is light, inside a pale rim. */
export function silhouetteOf(sprite: Sprite): Sprite {
  const { solid, isInside, isSolid, colorAt } = solidOf(sprite);
  const { pixels, put } = canvasLike(sprite);
  const mean = solid.reduce((total, at) => total + lightness(colorAt(at)), 0) / solid.length;
  for (const at of solid) put(at, lightness(colorAt(at)) > mean ? UNKNOWN.light : UNKNOWN.dark);
  // A slit that only the rim would fill stays open.
  const isRoomy = ({ x, y }: Point) => ROOM.some(from => ROOM.every(to => !isSolid({ x: x + to.x - from.x, y: y + to.y - from.y })));
  const [rim] = ringsAround(sprite, 1);
  for (const at of rim) if (isInside(at) && isRoomy(at)) put(at, UNKNOWN.rim);
  return { pixels, rim: sprite.rim };
}

const WHITE: Rgb = [255, 255, 255];
const SOOT: Rgb = [34, 28, 30];
const ASH: Rgb = [150, 142, 134];
/** How much of its height a column loses along the top, at least and at most: the most is lost where the picture is high and full, since what stands alone at the top tells the kind and a low part would fall in two. */
const BROKEN = { least: 0.03, most: 0.34 } as const;
/** A piece that nothing holds is gone when it is higher over the foot than `above` of the height and no larger than `size` of the picture: smoke, or the tip of a spire. */
const HANGING = { above: 0.3, size: 0.1 } as const;
/** Rubble, in the tones `l`, `m` and `d` from light to dark and an outline `o`: for either side of the foot, and what may lie between. */
const HEAPS = [
  ['...oo....', '..ollo...', '.oolmdoo.', 'olmoodmlo', 'olmdoommo', '.ooooooo.'],
  ['......oo..', '..oo.olmo.', '.ollooommo', 'olmmdolmdo', 'ommddoomdo', '.oooooooo.'],
] as const;
const STONE = ['.oo..', 'olmo.', 'omddo', '.ooo.'] as const;
/** At less than this height only single stones lie beside it: a heap would hide it. */
const LOW = 20;

/** `sprite` in ruins, its lights out: broken along the top, scorched, with rubble at its foot where it has the room; one with nothing solid in it as it is. */
export function ruinOf(sprite: Sprite): Sprite {
  const { solid, colorAt } = solidOf(sprite);
  if (solid.length === 0) return sprite;
  const { pixels, put, isEmpty } = canvasLike(sprite);
  const [xs, ys] = [solid.map(({ x }) => x), solid.map(({ y }) => y)];
  const [left, right, top, foot] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const high = Math.max(1, foot - top);
  const salt = solid.length;

  const tops = new Map<number, number>();
  for (const { x, y } of solid) tops.set(x, Math.min(tops.get(x) ?? y, y));
  const widths = Array.from({ length: foot + 1 }, (_, y) => ys.filter(other => other === y).length);
  const widest = Math.max(...widths);
  const breaks = new Map([...tops].map(([x, highest]) => {
    const most = (foot - highest) * BROKEN.most;
    const rows = widths.slice(highest, highest + Math.ceil(most) + 1);
    const fullness = rows.reduce((total, width) => total + width, 0) / rows.length / widest;
    const bite = Math.max(0, noise(x / 4, 0, salt) * 1.8 - 0.8) * fullness ** 2 * ((foot - highest) / high);
    return [x, highest + Math.round((foot - highest) * BROKEN.least + most * bite + hash(x >> 1, 1, salt) * 2 * fullness)];
  }));
  const isGone = ({ x, y }: Point) => y < (breaks.get(x) ?? 0);
  const hangs = (part: readonly Point[]) => part.length < solid.length * HANGING.size && Math.max(...part.map(({ y }) => y)) < foot - high * HANGING.above;
  for (const at of connected(solid.filter(at => !isGone(at)), around).filter(part => !hangs(part)).flat()) {
    const color = colorAt(at);
    const grey = lightness(color);
    const isTop = isGone({ x: at.x, y: at.y - 1 });
    const down = (at.y - (breaks.get(at.x) ?? 0)) / high;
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
  const room = to - from + 1;
  const fits = (rubble: readonly string[]) => rubble[0].length <= room && rubble.length <= foot - top + 1;
  const [one, other] = foot - top < LOW || !HEAPS.every(fits) ? [STONE, STONE] : hash(0, 2, salt) < 0.5 ? HEAPS : [HEAPS[1], HEAPS[0]];
  const isRoomy = room > one[0].length + STONE[0].length + other[0].length;
  if (fits(STONE)) {
    lay(one, from);
    if (isRoomy) lay(STONE, from + one[0].length + 1 + Math.floor(hash(1, 2, salt) * 4));
    const last = isRoomy ? other : STONE;
    lay(last, to + 1 - last[0].length);
  }
  if (foot + 1 < pixels.height) for (let x = left; x <= right; x++) if (!isEmpty({ x, y: foot })) put({ x, y: foot + 1 }, SHADOW, SHADOW_ALPHA);
  return { pixels, rim: sprite.rim };
}
