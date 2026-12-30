import { describe, expect, it } from 'vitest';
import type { BridgePiece } from './bridge-paint.js';
import { FAR_VIEWS } from './far-view.js';
import { colIn, extentOf, numberIn, pastSide, rowIn, type CellRect, type MapPart } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { GROUND_ROOM, insideOf, scenesOf, scenesOfPart, terrainsOf, wholeBox, type HexScene } from './hex-scene.js';
import { FILTERS } from './map-filter.js';
import { partOf, roomOf } from './scene-part.js';
import { STYLE_IDS, type StyleId } from './styles.js';
import { BRIDGE_LOOKS, bridgeAlong, mapWithBridges, straightDown, straightOn, turning } from './testing/bridge-maps.js';
import { letterMap } from './testing/letter-map.js';
import { firstDifference, pixelWords, wholePicture } from './testing/picture-compare.js';
import { Land } from './tile-land.js';
import { landPainter, mapPainter, paintMap, waterPainter } from './tile-paint.js';

const SIZES = ['small', 'normal', 'large'] as const;
const bridgeOf = (size: (typeof SIZES)[number]) => ({ kind: 'bridge', size }) as const;
const LEVELS = FAR_VIEWS.map((view, level) => ({ ...view, level }));
const WAYS = { 'across the map': (count: number) => straightOn(count, 0), 'down to the east': (count: number) => straightOn(count, 1), 'down to the west': (count: number) => straightOn(count, 2), 'straight down': straightDown, 'at random': (count: number) => turning(count, 0, count) };
const stretchesOf = (land: Land) => land.bridges!.stretchesIn(extentOf(land.scene));

/** The part of `map` in `rect` as somebody has it who reads a map a part at a time. */
function readPart(map: HexMap, rect: CellRect, at: (typeof LEVELS)[number]): HexScene {
  const all = scenesOf(map)(at.side, at.view);
  const [west, north] = [Math.max(0, rect.west - GROUND_ROOM), Math.max(0, rect.north - GROUND_ROOM)];
  const part: MapPart = { west, north, cols: Math.min(map.cols - 1, rect.east + GROUND_ROOM) - west + 1, rows: Math.min(map.rows - 1, rect.south + GROUND_ROOM) - north + 1 };
  const cells = Int16Array.from({ length: part.cols * part.rows }, (_, cell) => map.cells[numberIn(all, colIn(part, cell), rowIn(part, cell))]);
  return partOf(scenesOfPart(part, cells, terrainsOf(map))(at.side, at.view), rect);
}

/** The blocks of `map` that are not painted from the parts around them as they are in all of the picture, with what shines there. */
function otherBlocks(map: HexMap, at: (typeof LEVELS)[number]): readonly string[] {
  const block = 9;
  const whole = scenesOf(map)(at.side, at.view);
  const paintAll = mapPainter(new Land(whole));
  const room = roomOf(whole);
  const others: string[] = [];
  for (let north = 0; north < map.rows; north += block) for (let west = 0; west < map.cols; west += block) {
    const box = insideOf({ left: west * at.side, top: north * at.side, right: (west + block) * at.side, bottom: (north + block) * at.side }, whole);
    if (box.left >= box.right || box.top >= box.bottom) continue;
    const rect = { west: west - room, north: north - room, east: west + block + room, south: north + block + room };
    const expected = paintAll(box);
    for (const [name, scene] of [['cut', partOf(whole, rect)], ['read', readPart(map, rect, at)]] as const) {
      const own = mapPainter(new Land(scene))(box);
      const lights = [own.lights, expected.lights].map(some => (some?.data.some(value => value > 0) ? some : null));
      const isLitAlike = lights[0] && lights[1] ? firstDifference(lights[0], lights[1]) === null : lights[0] === lights[1];
      if (firstDifference(own.picture, expected.picture) !== null || !isLitAlike) others.push(`${name} ${west},${north}`);
    }
  }
  return others;
}

/** A map of the sea with a large bridge that goes around in a ring, and a road as its third look. */
function ringOf(radius: number, style: StyleId): HexMap & { readonly cells: readonly number[] } {
  const [cols, rows] = [15, 14];
  const cells = Array<number>(cols * rows).fill(0);
  let at: readonly [number, number] = [7, 6];
  for (let i = 0; i < radius; i++) at = pastSide(...at, 4);
  for (let side = 0; side < 6; side++) for (let i = 0; i < radius; i++) {
    cells[at[1] * cols + at[0]] = 1;
    at = pastSide(...at, side);
  }
  return { cols, rows, cells, looks: ['sea', bridgeOf('large'), 'road'], style };
}

describe('a map with bridges', () => {
  it.each(LEVELS)('is the same from parts of it at $side pixels a cell, however long a bridge is, whichever way it goes and wherever on the map it is', at => {
    Object.values(WAYS).forEach((way, i) => {
      const map = bridgeAlong(way(17 + (3 * i + at.level) % 13), bridgeOf(SIZES[(i + at.level + 2) % 3]), { style: STYLE_IDS[(3 * i + at.level) % STYLE_IDS.length], shift: (2 * i + at.level) % 7 });
      expect(otherBlocks(map, at), `way ${i}`).toEqual([]);
    });
  }, 60_000);

  it('is the same from parts of it where the longest bridge without a hold ends far from what is painted', () => {
    for (const way of [straightOn(15, 0), straightOn(15, 1), straightDown(15)]) for (const shift of [2, 3]) expect(otherBlocks(bridgeAlong(way, bridgeOf('large'), { shift }), LEVELS[0])).toEqual([]);
  }, 60_000);

  it.each(LEVELS)('is the same from parts of it at $side pixels a cell with bridges beside each other, in patches, at the edge and by the dark', at => {
    const map = mapWithBridges(11 + at.level, 34, 30);
    const cells = Array.from(map.cells, (look, cell) => (cell % 34 < 9 && cell % 5 === 0 ? -1 : look));
    expect(otherBlocks({ ...map, cells }, at)).toEqual([]);
  }, 60_000);

  it.each([['of 6 cells', 1], ['of 12 cells', 2], ['of 18 cells', 3]])('is the same from parts of it with a bridge in a ring %s', (_, radius) => {
    for (const style of ['medieval', 'cyberpunk'] as const) {
      const map = ringOf(radius, style);
      const land = new Land(scenesOf(map)(24));
      expect(land.scene.bridges).toHaveLength(6 * radius);
      expect(stretchesOf(land)).toHaveLength(land.scene.bridges.filter(({ isHold }) => isHold).length);
      expect(otherBlocks(map, LEVELS[0])).toEqual([]);
    }
  }, 60_000);

  it('is the same from parts of it with a bridge both of whose ends are at the same cell of land', () => {
    const whole = ringOf(2, 'medieval');
    for (const gap of whole.cells.flatMap((look, cell) => (look === 1 ? [cell] : []))) {
      const map = { ...whole, cells: whole.cells.map((look, cell) => (cell === gap ? 2 : look)) };
      const land = new Land(scenesOf(map)(24));
      expect(stretchesOf(land), `gap ${gap}`).toHaveLength(1 + land.scene.bridges.filter(({ isHold }) => isHold).length);
      expect(otherBlocks(map, LEVELS[0]), `gap ${gap}`).toEqual([]);
    }
  }, 60_000);

  it.each(LEVELS)('has all that is drawn of a stretch in the box of that at $side pixels a cell', ({ side, view }) => {
    for (const style of STYLE_IDS) for (const size of SIZES) for (const way of [straightOn(8, 0), straightOn(8, 1), straightDown(8)]) {
      const land = new Land(scenesOf(bridgeAlong(way, bridgeOf(size), { style }))(side, view));
      for (const { box, pieces } of stretchesOf(land)) for (const { left, top, pixels, light } of pieces()) {
        const room = light ? (light.width - pixels.width) / 2 : 0;
        const drawn = [left - room - box.left * side, top - room - box.top * side, box.right * side - left - pixels.width - room, box.bottom * side - top - pixels.height - room];
        expect(Math.min(...drawn), `${style} ${size}`).toBeGreaterThanOrEqual(0);
      }
    }
  }, 60_000);
});

describe('a bridge', () => {
  const landOf = (map: HexMap, side = 24) => new Land(scenesOf(map)(side));
  const covers = ({ left, top, pixels: { width, height, data } }: BridgePiece, x: number, y: number) => x >= left && y >= top && x < left + width && y < top + height && data[((y - top) * width + x - left) * 4 + 3] === 255;

  it.each(Object.entries(WAYS))('goes from one road to the other without a gap, whatever its style and its size: %s', (_, way) => {
    for (const [i, style] of STYLE_IDS.entries()) for (const size of SIZES) {
      const land = landOf(bridgeAlong(way(4 + i % 5), bridgeOf(size), { style }));
      const [{ pieces }] = stretchesOf(land);
      const isWay = (x: number, y: number) => land.bands!.isWay(land.terrainAt(x, y)) || pieces().some(piece => covers(piece, x, y));
      const near = land.scene.bridges.filter(({ ways }) => ways.some(({ cells, to }) => cells === 0 && to === 'shore'));
      expect(near.length).toBeGreaterThan(0);
      for (const { cell } of near) {
        const landings = land.bands!.landingsNear(cell);
        expect(landings.length).toBeGreaterThan(0);
        for (const [x, y] of landings) expect(isWay(Math.floor(x * 24), Math.floor(y * 24)), `${style} ${size}`).toBe(true);
      }
    }
  });

  it('stays as it is while the water under it moves', () => {
    const land = landOf(bridgeAlong(straightOn(8, 0), bridgeOf('large')));
    const frames = waterPainter(land)(wholeBox(land.scene))!;
    const { width } = frames[0];
    const pieces = stretchesOf(land).flatMap(stretch => stretch.pieces());
    let [moved, onBridge] = [0, 0];
    for (const frame of frames) pixelWords(frame).forEach((word, at) => {
      if (word === 0) return;
      moved++;
      if (pieces.some(piece => covers(piece, at % width, Math.floor(at / width)))) onBridge++;
    });
    expect([moved > 1000, onBridge]).toEqual([true, 0]);
  });

  it.each(LEVELS)('shines at night at $side pixels a cell when it is a large one with lamps, and not when it is a small one', ({ side, view }) => {
    const lightOf = (size: (typeof SIZES)[number], style: (typeof STYLE_IDS)[number]) => {
      const scene = scenesOf(bridgeAlong(straightOn(8, 0), bridgeOf(size), { style }))(side, view);
      const [lit, dark] = [FILTERS.night, { ...FILTERS.night, lights: 0 }].map(filter => paintMap(scene, [filter]));
      const land = new Land(scene);
      const boxes = stretchesOf(land).flatMap(stretch => stretch.pieces()).filter(({ light }) => light).length;
      return { boxes, sum: lit.data.reduce((sum, value, at) => sum + Math.abs(value - dark.data[at]), 0) };
    };
    for (const style of ['medieval', 'cyberpunk'] as const) {
      const large = lightOf('large', style);
      expect([large.boxes > 0, large.sum > 0]).toEqual([true, true]);
    }
    expect(lightOf('small', 'medieval').boxes).toBe(0);
  });

  it('has a way that comes up to it with even edges there', () => {
    const land = landOf(bridgeAlong(straightOn(6, 0), 'bridge'));
    const { cell } = land.scene.bridges[0];
    const [x, y] = land.bands!.landingsNear(cell)[0];
    const widthAt = (px: number) => Array.from({ length: 24 }, (_, i) => Math.floor(y * 24) - 12 + i).filter(py => land.bands!.isWay(land.terrainAt(px, py))).length;
    expect(new Set([2, 3, 4, 5, 6].map(off => widthAt(Math.floor(x * 24) - off))).size).toBe(1);
  });

  it('has what stands at a hold in front of the decks on both sides of that', () => {
    const land = landOf(bridgeAlong(straightOn(26, 0), bridgeOf('large'), { style: 'cyberpunk' }));
    const orders = stretchesOf(land).flatMap(stretch => stretch.pieces()).map(({ order }) => order * 24);
    const isDeck = (order: number) => Number.isInteger(+order.toFixed(9));
    const standing = orders.filter(order => !isDeck(order));
    expect(standing.length).toBeGreaterThan(0);
    for (const order of standing) expect(order).toBeGreaterThan(Math.round(order));
  });

  it('has its pieces in the same order wherever one looks', () => {
    const land = landOf(mapWithBridges(3, 40, 36));
    const { right, bottom } = wholeBox(land.scene);
    const all = land.bridges!.piecesIn({ left: 0, top: 0, right, bottom });
    for (let left = 0; left < right; left += 100) for (let top = 0; top < bottom; top += 100) {
      const places = land.bridges!.piecesIn({ left, top, right: left + 100, bottom: top + 100 }).map(piece => all.indexOf(piece));
      expect(places).toEqual([...places].sort((a, b) => a - b));
    }
  });

  it('is drawn the same whichever of the parts at a hold is asked for first', () => {
    const map = bridgeAlong(straightOn(26, 0), bridgeOf('large'));
    const [one, other] = [landOf(map), landOf(map)];
    const box = wholeBox(one.scene);
    const half = { ...box, left: Math.floor(box.right / 2) };
    landPainter(other)(half);
    expect(firstDifference(wholePicture(one), wholePicture(other))).toBeNull();
  });

  it('is not looked at where nothing of it can show', () => {
    const land = landOf(bridgeAlong(straightOn(8, 0), 'bridge'));
    expect(land.bridges!.piecesIn({ left: 0, top: 0, right: 24, bottom: 12 })).toEqual([]);
    expect(landOf(letterMap(['gg'], BRIDGE_LOOKS)).bridges).toBeNull();
  });
});
