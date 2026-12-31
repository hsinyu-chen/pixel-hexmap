import type { BridgeCell } from './bridge-cells.js';
import type { BridgePiece } from './bridge-paint.js';
import { SIDES, centerIn, type MapPoint } from './hex-layout.js';
import { BOAT_ROWS, JETTY_ROWS } from './library/ferry-parts.js';
import type { Land } from './tile-land.js';
import { LIT, type FerryLook } from './tile-look.js';
import { BLACK, colorOf, mixed, rgbOf, type Rgb } from './tile-pixels.js';
import { drawScaled, fittedTo, withGlow, type Sprite } from './tile-sprite.js';
import { CELL_SIDE } from './tile-terms.js';
import { clamp, remembered } from './tile-values.js';

/** What lengths there are here are in pixels at {@link CELL_SIDE} a cell. */

/** Which way a jetty goes out from the shore. */
type Way = 'south' | 'north' | 'east' | 'west';

/** A jetty: where on the shore it begins and how far over the water it goes, both in pixels of the map. */
interface Jetty {
  readonly way: Way;
  readonly x: number;
  readonly y: number;
  readonly long: number;
}

/** Where a boat lies: the middle of its foot in pixels of the map. */
interface Mooring {
  readonly x: number;
  readonly foot: number;
}

const OUT: Readonly<Record<Way, readonly [x: number, y: number]>> = { south: [0, 1], north: [0, -1], east: [1, 0], west: [-1, 0] };
/** How far a jetty goes out by how much of the water before it, which is looked at so far; how much of that is left between it and one as long on the other shore; how far on land it begins at least, and how long it is in all; and half its width with its posts. */
const JETTY = { least: 2, most: 11, share: 0.28, seen: 2 * CELL_SIDE, between: 12, landing: 3, all: 9, half: 4 } as const;
/** How far on land a jetty begins that goes `long` out over the water. */
const landingOf = (long: number) => Math.max(JETTY.landing, JETTY.all - long);
/** From how many pixels a cell on a boat is drawn with all it has, for one as large as things are close by, and from how many at all: on a map any smaller it would hide the river. */
const LEAST = { whole: 18, any: 4 } as const;
/** How large the small picture of a boat is, as a share of the other. */
const SMALL = 0.7;
/** How much of a boat lies in the water, from its foot up; how far past the end of a jetty down the map the middle of that is, and what share of a boat is past the end of one across the map. */
const HULL = 4;
const PAST_END = { down: 1, across: 0.25 } as const;
/** How far off the side of a jetty a boat lies, and how much further off that and further out it is tried. */
const OFF = 1.5;
const TRIED = { off: [0, 2, 4, 6, 8], out: [0, 2, -2, 4, -4, 6, -6, 8, -8, 10, -10] } as const;
/** How much water there is to be around a boat up to the shore, and below it up to a jetty. */
const [CLEAR, APART] = [5, 4];
/** How much more of the ground about its hull, and of that above it, has to be water for each pixel that a boat lies further off, and for the side that it lies at less often; and how much more of that for the share of it that is before a jetty. */
const WORTH = { pixel: 0.015, side: 0.3, hides: 3 } as const;

/** The pictures of a ferry at its size on a map. */
export interface FerryPictures {
  /** Null where it would be too small to tell. */
  readonly boat: Sprite | null;
  readonly jetty: (way: Way, long: number) => Sprite;
}

/** Those of a ferry that looks like `look` on the map of `land`. */
export function picturesOf({ form, body, trim, roof, sail, lamp, glass, jetty }: FerryLook, { scene: { side, view: { grows, widens } } }: Land): FerryPictures {
  const woodOf = (color: Rgb) => ({ o: mixed(color, BLACK, 0.67), L: mixed(color, LIT, 0.4), f: color, s: mixed(color, BLACK, 0.26) });
  const paletteOf = (colors: Readonly<Record<string, Rgb>>) => Object.fromEntries(Object.entries(colors).map(([key, color]) => [key, colorOf(color)]));
  const own = paletteOf({
    ...woodOf(body), t: trim, T: mixed(trim, BLACK, 0.3), R: mixed(roof, LIT, 0.25), r: roof, d: mixed(roof, BLACK, 0.28),
    c: sail, C: mixed(sail, BLACK, 0.18), k: glass ?? (lamp ? mixed(lamp, BLACK, 0.12) : mixed(body, BLACK, 0.55)), y: lamp ?? trim,
  });
  const planks = paletteOf({ ...woodOf(jetty), p: mixed(jetty, BLACK, 0.45) });
  const shines = lamp ? { k: colorOf(lamp), y: colorOf(lamp) } : undefined;
  const drawn = (rows: readonly string[], palette: Readonly<Record<string, string>>, scale: number, fit = side) =>
    withGlow(fittedTo(drawScaled({ width: rows[0].length, height: rows.length, shapes: [{ kind: 'pixels', x: 0, y: 0, rows, palette, shines }] }, body, rgbOf, scale), fit), side);
  const { whole, small } = BOAT_ROWS[form];
  return {
    boat: side < LEAST.any ? null : side * grows < LEAST.whole ? drawn(small, own, 1, CELL_SIDE) : drawn(whole, own, grows),
    jetty: (way, long) => drawn(jettyRows(way, long), planks, widens),
  };
}

/** The picture of a jetty that goes `long` out over the water, from its {@link landingOf} on. */
function jettyRows(way: Way, long: number): readonly string[] {
  const { down, across } = JETTY_ROWS;
  const all = landingOf(long) + long;
  if (way === 'east' || way === 'west') {
    const rows = across.planks.map((row, i) => row.repeat(Math.ceil(all / row.length)).slice(0, all - across.end[i].length) + across.end[i]);
    return way === 'east' ? rows : rows.map(row => [...row].reverse().join(''));
  }
  const planks = Array.from({ length: all - down[way].length }, (_, i) => down.planks[i % down.planks.length]);
  return way === 'south' ? [...planks, ...down.south] : [...down.north, ...planks];
}

/** A ferry as it is drawn: what that goes by but for the ground around it, and its pictures, the jetties first. */
export function ferryIn(land: Land, { cell, ways }: BridgeCell, pictures: FerryPictures, most: number): { readonly key: string; readonly pieces: () => readonly BridgePiece[] } {
  const { part, scene: { side, view: { widens }, marked } } = land;
  const middle = centerIn(part, cell);
  const jetties = ways.map(({ side: to }) => jettyAt(land, middle, to));
  const mooring = pictures.boat && !marked.has(cell) ? mooringOf(land, middle, jetties, pictures.boat, most) : null;
  const scale = side / CELL_SIDE * widens;
  return {
    key: JSON.stringify([jetties, mooring]),
    pieces: () => {
      const piers = jetties.map(({ way, x, y, long }) => {
        const [dx, dy] = OUT[way];
        const picture = pictures.jetty(way, long);
        const { pixels: { width, height }, rim } = picture;
        const back = Math.round(landingOf(long) * scale + rim);
        const [left, top] = [dx === 0 ? x - (width >> 1) : dx > 0 ? x - back : x + back - width + 1, dy === 0 ? y - (height >> 1) : dy > 0 ? y - back : y + back - height + 1];
        return pieceOf(picture, left, top, side, row => row);
      });
      if (!mooring) return piers;
      const picture = pictures.boat!;
      const { pixels: { width, height }, rim } = picture;
      const under = height - Math.round(rim) - 1;
      return [...piers, pieceOf(picture, mooring.x - (width >> 1), mooring.foot - under, side, () => under)];
    },
  };
}

/** The jetty on the shore past a side of a cell: straight down the map or across it from where a way comes to that. */
function jettyAt(land: Land, { x, y }: MapPoint, to: number): Jetty {
  const { side, view: { widens } } = land.scene;
  const [toX, toY] = SIDES[to];
  const way = toY < 0 ? 'south' : toY > 0 ? 'north' : toX < 0 ? 'east' : 'west';
  const [dx, dy] = OUT[way];
  const scale = side / CELL_SIDE * widens;
  const [startX, startY] = [Math.floor((x + toX / 2) * side), Math.floor((y + toY / 2) * side)];
  const isWater = (far: number) => land.showsWater(startX + dx * far, startY + dy * far);
  let shore = 0;
  if (isWater(0)) while (shore > -side && isWater(shore - 1)) shore--;
  else while (shore < side && !isWater(shore)) shore++;
  let open = 0;
  while (open < JETTY.seen * scale && isWater(shore + open)) open++;
  const water = open / scale;
  return { way, x: startX + dx * shore, y: startY + dy * shore, long: Math.round(clamp(Math.min(water * JETTY.share, (water - JETTY.between) / 2), JETTY.least, JETTY.most)) };
}

/**
 * Where the boat of a ferry lies, of which this alone decides: beside the first of its `jetties` along the shore, where there is most open water around it, but no further off for a little of that, and
 * rather to the north of one across the map, where nothing stands before it, to the east of one from the north and to the west of one from the south, so that two on a narrow river lie apart;
 * without a jetty in the `middle` of the cell. No part of it is more than `most` cells to a side of that, or down the map.
 */
function mooringOf(land: Land, middle: MapPoint, jetties: readonly Jetty[], { pixels, rim }: Sprite, most: number): Mooring {
  const { side, view: { grows, widens } } = land.scene;
  const scale = side / CELL_SIDE;
  const size = Math.max(grows * scale, SMALL);
  if (jetties.length === 0) return { x: Math.floor(middle.x * side), foot: Math.round(middle.y * side + HULL / 2 * size) };
  const boxes = jetties.map(({ way, x, y, long }) => {
    const [half, far, back] = [JETTY.half, long, landingOf(long)].map(length => length * scale * widens);
    const [dx, dy] = OUT[way];
    const [ends, sides] = [[-back, far].map(at => at * (dx + dy)), [-half, half]];
    const [alongX, alongY] = dx === 0 ? [sides, ends] : [ends, sides];
    return { left: x + Math.min(...alongX), right: x + Math.max(...alongX), top: y + Math.min(...alongY), bottom: y + Math.max(...alongY) };
  });
  // A river that climbs goes on a little way over the flat water it comes to, and would hide a boat there.
  const wet = remembered((y: number) => remembered((x: number) => land.showsWater(x, y) && !land.climbs?.covers({ x: (x + 0.5) / side, y: (y + 0.5) / side })));
  const isWater = (x: number, y: number) => wet(y)(x);
  const isJetty = (x: number, y: number) => boxes.some(({ left, right, top, bottom }) => x >= left && x < right && y >= top && y < bottom);
  const [{ way, x, y, long }] = jetties;
  const [dx, dy] = OUT[way];
  const [wide, high] = [pixels.width, pixels.height].map(length => length - 2 * rim);
  const deep = Math.min(HULL * size, high);
  const room = Math.max(0, most * side - (pixels.width + 1) / 2);
  const clear = Math.round(CLEAR * size);
  const shareOf = (left: number, right: number, top: number, bottom: number, is: (x: number, y: number) => boolean) => {
    let [some, all] = [0, 0];
    for (let row = Math.ceil(top) + 1; row <= bottom; row++) for (let col = Math.ceil(left); col < right; col++, all++) if (is(col, row)) some++;
    return some / all;
  };
  const freeAt = ({ x, foot }: Mooring) => {
    const [left, right] = [x - wide / 2, x + wide / 2];
    return shareOf(left - clear, right + clear, foot - deep, foot + clear, isWater) + shareOf(left, right, foot - high - clear, foot - deep, isWater) - WORTH.hides * shareOf(left, right, foot - high - clear, foot + APART * size, isJetty);
  };
  const places = TRIED.off.flatMap(further => TRIED.out.flatMap(outer => [1, -1].map(to => {
    const [off, out] = [(JETTY.half * widens + OFF) * scale + further * size, long * widens * scale + outer * size];
    const [atX, foot] = dx === 0
      ? [x + to * (off + wide / 2), y + dy * (out + PAST_END.down * size) + deep / 2]
      : [x + dx * (out + (PAST_END.across - 0.5) * wide), to > 0 ? y + off + high : y - off];
    const place: Mooring = { x: Math.round(clamp(atX, middle.x * side - room, middle.x * side + room)), foot: Math.round(Math.min(foot, (middle.y + most) * side - rim - 1)) };
    return { place, worth: freeAt(place) - (further + Math.abs(outer)) * WORTH.pixel - (to === (way === 'south' ? 1 : -1) ? 0 : WORTH.side) };
  })));
  return places.reduce((best, one) => (one.worth > best.worth ? one : best)).place;
}

/** A picture with its upper left pixel at `left`, `top`; a row of it stands on the one of the ground that `on` says, both counted from its top. */
function pieceOf(picture: Sprite, left: number, top: number, side: number, on: (row: number) => number): BridgePiece {
  const { pixels: { width, height }, rim } = picture;
  const rows = Int16Array.from({ length: width * height }, (_, i) => on(Math.floor(i / width)));
  return { ...picture, left, top, rows, decks: new Uint8Array(width * height), order: (top + height - Math.round(rim)) / side };
}
