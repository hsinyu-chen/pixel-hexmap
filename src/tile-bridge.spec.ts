import { describe, expect, it } from 'vitest';
import type { BridgePiece } from './bridge-paint.js';
import { FAR_VIEWS } from './far-view.js';
import { besideIn, centerIn, colIn, extentOf, numberIn, pastSide, rowIn, wholeOf, type CellRect, type MapPart } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { GROUND_ROOM, insideOf, scenesOf, scenesOfPart, terrainsOf, wholeBox, type HexScene } from './hex-scene.js';
import { FILTERS } from './map-filter.js';
import type { TerrainLook } from './looks.js';
import { partOf, roomOf } from './scene-part.js';
import { STYLE_IDS, type StyleId } from './styles.js';
import { BRIDGE_LOOKS, bridgeAlong, bridgeInMountains, inMountains, mapWithBridges, straightDown, straightOn, turning } from './testing/bridge-maps.js';
import { letterMap } from './testing/letter-map.js';
import { MOUNTAIN_LOOKS } from './testing/mountain-ways.js';
import { differingPieces, firstDifference, pixelWords, wholePicture } from './testing/picture-compare.js';
import { Land, type Standing } from './tile-land.js';
import { landPainter, mapPainter, paintMap, piecesOf, waterPainter } from './tile-paint.js';
import { readTileRecipe } from './tile-recipe.js';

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

  describe('with a cell to keep clear', () => {
    /** The pictures of a large bridge across the map, one over the other in a picture of the map, with some of its cells kept clear. */
    const drawnOf = (style: StyleId, cells: number, clear: (bridge: readonly number[]) => readonly number[]) => {
      const map = bridgeAlong(straightOn(cells, 0), bridgeOf('large'), { style });
      const bridge = Array.from(map.cells).flatMap((look, cell) => (look === 3 ? [cell] : []));
      const land = landOf({ ...map, keepClear: clear(bridge) });
      const { right, bottom } = wholeBox(land.scene);
      const words = new Map<number, string>();
      for (const { left, top, pixels: { width, data } } of stretchesOf(land).flatMap(stretch => stretch.pieces())) {
        for (let at = 0; at < data.length; at += 4) if (data[at + 3] > 0) words.set((top + Math.floor(at / 4 / width)) * right + left + at / 4 % width, data.slice(at, at + 4).join());
      }
      const middles = bridge.map(cell => centerIn(land.scene, cell).x * 24);
      return { words, right, bottom, middles };
    };
    /** How far from the middle of a cell of the bridge the pixels are in columns that another picture has otherwise. */
    const differingFrom = (middle: number, a: ReturnType<typeof drawnOf>, b: ReturnType<typeof drawnOf>) => (
      [...new Set([...a.words.keys(), ...b.words.keys()])].filter(at => a.words.get(at) !== b.words.get(at)).map(at => Math.abs(at % a.right - middle))
    );

    it.each([['a gate house', 'eastern', 6], ['a dome', 'oasis', 6], ['towers on the piers', 'medieval', 6], ['statues on the piers', 'gothic', 6], ['flags on a truss', 'ironfaith', 6], ['a gate house at a hold', 'eastern', 17]] as const)('leaves out %s there, and nothing further off', (_, style, count) => {
      const plain = drawnOf(style, count, () => []);
      const differing = plain.middles.flatMap((middle, i) => [differingFrom(middle, plain, drawnOf(style, count, bridge => [bridge[i]]))]);
      expect(differing.filter(some => some.length > 60).length).toBeGreaterThan(0);
      expect(Math.max(...differing.flat())).toBeLessThan(24);
    });

    it.each(STYLE_IDS)('keeps what stands at its ends, and all that holds it: %s', style => {
      const [plain, clear] = [drawnOf(style, 6, () => []), drawnOf(style, 6, bridge => [bridge[0], bridge[bridge.length - 1]])];
      expect(differingFrom(0, plain, clear)).toEqual([]);
    });

    it('stands as before in the next cells, and tells that it has changed', () => {
      const map = bridgeAlong(straightOn(6, 0), bridgeOf('large'));
      const { cell } = landOf(map).scene.bridges[2];
      const keys = [map, { ...map, keepClear: [cell] }, { ...map, keepClear: [0] }].map(each => stretchesOf(landOf(each))[0].key);
      expect([keys[1] === keys[0], keys[2] === keys[0]]).toEqual([false, true]);
    });
  });

  /** Every pixel of the bridge that nothing shows through, by where it is on the map, `width` pixels wide. */
  const pixelsOf = (land: Land, width: number) => {
    const words = new Map<number, string>();
    for (const piece of stretchesOf(land).flatMap(stretch => stretch.pieces()).sort((a, b) => a.order - b.order)) {
      const { left, top, pixels } = piece;
      for (let at = 0; at < pixels.data.length; at += 4) {
        const place = (top + Math.floor(at / 4 / pixels.width)) * width + left + at / 4 % pixels.width;
        if (pixels.data[at + 3] === 255) words.set(place, pixels.data.slice(at, at + 3).join());
        else if (pixels.data[at + 3] > 0) words.delete(place);
      }
    }
    return words;
  };
  /** Which of those show something else in the picture of the map. */
  const hiddenOf = (land: Land) => {
    const { width, data } = wholePicture(land);
    const words = pixelsOf(land, width);
    expect(words.size).toBeGreaterThan(50);
    return [...words].filter(([at, word]) => data.slice(at * 4, at * 4 + 3).join() !== word).map(([at]) => `${at % width},${Math.floor(at / width)}`);
  };

  describe('in the mountains', () => {
    const onlyMountains = (map: HexMap): HexMap => ({ ...map, looks: ['mountain', ...map.looks.slice(1)] });
    const cases = Object.entries({ 'across the map': straightOn, 'down to the east': straightOn, 'straight down': straightDown }).flatMap(([name, way], first) => [4, 7].map(count => ({ name, count, way: way(count, first) })));

    it.each(cases)('is hidden by no mountain and by none of the ways that climb to it: $name, $count', ({ way }) => {
      for (const [i, style] of STYLE_IDS.entries()) for (const climb of [inMountains, onlyMountains]) {
        const { side, view } = LEVELS[i % 2];
        const land = new Land(scenesOf(climb(bridgeAlong(way, bridgeOf(SIZES[i % 3]), { style })))(side, view));
        // Clouds lie over all that there is.
        if (!land.sky) expect(hiddenOf(land), style).toEqual([]);
      }
    });

    it.each(STYLE_IDS)('is hidden by none of the mountains that the ways to it run along either: %s', style => {
      for (const { side, view } of LEVELS.slice(0, 2)) for (const wide of [1, 3]) for (const isAcross of [true, false]) for (const off of [-1, 0, 1]) {
        const land = new Land(scenesOf(bridgeInMountains('r', wide, isAcross, bridgeOf('large'), { off, style }))(side, view));
        if (!land.sky) expect(hiddenOf(land), `${side} ${wide} ${isAcross} ${off}`).toEqual([]);
      }
    });

    it('has the way that climbs to it in full sight at its foot', () => {
      for (const { way } of cases) {
        const { relief, scene, climbs } = landOf(inMountains(bridgeAlong(way, 'bridge')));
        const grown = [...scene.terrain.keys()].flatMap(cell => relief!.standingOn(cell));
        const shores = scene.bridges.flatMap(({ cell, ways }) => ways.filter(({ cells, to }) => cells === 0 && to === 'shore').map(({ side }) => ({ from: centerIn(scene, cell), to: centerIn(scene, besideIn(scene, cell)[side]) })));
        expect([shores.length, grown.length > 50]).toEqual([2, true]);
        for (const { from, to } of shores) for (const share of [0.55, 0.65, 0.75]) {
          const [x, y] = [from.x + (to.x - from.x) * share, from.y + (to.y - from.y) * share];
          expect(climbs!.isWayAt({ x, y })).toBe(true);
          const before = grown.filter(({ x: atX, foot, height, prop }) => foot > y && height > (foot - y) * 24 && Math.abs(atX - x) * 24 < (height - (foot - y) * 24) * prop.width / prop.height / 2);
          expect(before).toEqual([]);
        }
      }
    });

    it.each(LEVELS)('is the same from parts of it at $side pixels a cell', at => {
      const { way } = cases[at.level];
      expect(otherBlocks(inMountains(bridgeAlong(way, bridgeOf('large'), { style: STYLE_IDS[at.level] })), at)).toEqual([]);
    }, 60_000);
  });

  describe.each(['city', 'forest'] as const)('with its ends in a %s', shore => {
    const shoresOf = (style: StyleId) => [straightOn(5, 0), straightOn(5, 1), straightDown(5)].map(way => landOf(bridgeAlong(way, bridgeOf('large'), { style, shore })));

    it.each(STYLE_IDS)('is hidden by nothing there: %s', style => {
      for (const land of shoresOf(style)) expect(hiddenOf(land)).toEqual([]);
    });

    it.runIf(shore === 'city').each(STYLE_IDS)('stands on no house and before none: %s', style => {
      for (const land of shoresOf(style)) {
        const { width } = wholePicture(land);
        const words = pixelsOf(land, width);
        const houses = [...land.scene.terrain.keys()].flatMap(cell => land.city!.housesOf(cell)).map(house => land.city!.pieceOf(house));
        const under = houses.filter(({ left, top, pixels }) => pixels.data.some((alpha, at) => at % 4 === 3 && alpha === 255 && words.has((top + Math.floor(at / 4 / pixels.width)) * width + left + (at >> 2) % pixels.width)));
        expect(houses.length).toBeGreaterThan(20);
        expect(under.map(({ left, top }) => `${left},${top}`)).toEqual([]);
      }
    });

    it('is the same from parts of it', () => {
      for (const [i, way] of [straightOn(6, 0), straightOn(6, 1), straightDown(6)].entries()) {
        expect(otherBlocks(bridgeAlong(way, bridgeOf('large'), { shore, style: STYLE_IDS[i * 4] }), LEVELS[i % 2]), `way ${i}`).toEqual([]);
      }
    }, 60_000);
  });

  describe('beside a town or a forest of a few cells', () => {
    const EACH_WAY = { 'across the map': (count: number) => straightOn(count, 0), 'down to the east': (count: number) => straightOn(count, 1), 'straight down': straightDown };
    const SHORES: Readonly<Record<string, TerrainLook>> = { town: 'town', 'a town of few houses': { kind: 'town', density: 'sparse' }, forest: 'forest', 'a forest of few large trees': { kind: 'forest', density: 'sparse', size: 'large' }, 'a forest with straight edges': { kind: 'forest', density: 'sparse', size: 'large', edge: 'straight' } };
    const withLook = (map: HexMap, look: TerrainLook, piece: readonly number[]): HexMap => ({ ...map, looks: [...map.looks, look], cells: Array.from(map.cells, (own, cell) => (piece.includes(cell) ? 4 : own)) });
    const alikeBeside = (map: HexMap, cell: number) => besideIn(wholeOf(map), cell).filter(at => map.cells[at] === map.cells[cell]);
    /** Every piece of up to `most` cells of the land of `map` that has one within two steps of an end of the bridge. */
    const piecesNear = (map: HexMap, most: number): readonly (readonly number[])[] => {
      const around = (cell: number) => besideIn(wholeOf(map), cell);
      const ends = [...Array.from(map.cells).keys()].filter(cell => map.cells[cell] === 3 && around(cell).some(at => map.cells[at] === 2));
      const near = ends.flatMap(around).flatMap(cell => [cell, ...around(cell)]).filter(cell => map.cells[cell] === 0);
      const found: (readonly number[])[] = [...new Set(near)].map(cell => [cell]);
      const known = new Set(found.map(String));
      for (const piece of found) for (const cell of piece.length < most ? piece.flatMap(one => alikeBeside(map, one)) : []) {
        const larger = [...new Set([...piece, cell])].sort((a, b) => a - b);
        if (larger.length === piece.length || known.has(String(larger))) continue;
        known.add(String(larger));
        found.push(larger);
      }
      return found;
    };
    const standingIn = (land: Land, piece: readonly number[]) => piece.map(cell => land.propsOf(cell).length);
    const isInTheWay = (land: Land, { prop: { width, height }, x, foot }: Standing) => land.bridges!.isIn({ left: x - width / 2, top: foot - height, right: x + width / 2, bottom: foot });

    it.each(Object.entries(SHORES))('leaves something of it, however its cells lie: %s', (_, look) => {
      Object.values(EACH_WAY).forEach((way, first) => {
        const maps = SIZES.map(size => bridgeAlong(way(4), bridgeOf(size)));
        for (const [i, piece] of piecesNear(maps[0], 3).entries()) for (const { side, view } of LEVELS.slice(0, 2)) {
          const map = { ...withLook(maps[(i + first) % 3], look, piece), style: STYLE_IDS[i % STYLE_IDS.length] };
          expect(Math.max(...standingIn(new Land(scenesOf(map)(side, view)), piece)), `${first} ${side} ${map.style} ${piece.join()}`).toBeGreaterThan(0);
        }
      });
    }, 60_000);

    it('leaves something of it between a river and a road in the mountains', () => {
      const cases = [[1, 'small', 1], [1, 'large', 0], [1, 'large', 1], [2, 'normal', 1], [3, 'large', 1]] as const;
      for (const [wide, size, level] of cases) for (const isAcross of [true, false]) for (const off of [-3, -1, 0, 1]) {
        const { side, view } = LEVELS[level];
        const map = bridgeInMountains('r', wide, isAcross, bridgeOf(size), { off });
        const letterAt = (cell: number) => Object.keys(MOUNTAIN_LOOKS)[map.cells[cell]];
        const bridge = Array.from(map.cells).flatMap((look, cell) => (look === map.looks.length - 1 ? [cell] : []));
        const near = [...new Set(bridge.flatMap(cell => besideIn(wholeOf(map), cell)))].filter(cell => letterAt(cell) === 'M');
        expect(near.length).toBeGreaterThan(1);
        const pairs = near.map(cell => [cell, besideIn(wholeOf(map), cell).find(at => letterAt(at) === 'M')!]);
        for (const piece of [...near.map(cell => [cell]), ...pairs]) for (const [i, style] of STYLE_IDS.entries()) {
          if (piece.length > 1 && i % 3 > 0) continue;
          const land = new Land(scenesOf({ ...map, style, looks: [...map.looks, 'town'], cells: Array.from(map.cells, (own, at) => (piece.includes(at) ? map.looks.length : own)) })(side, view));
          expect(Math.max(...standingIn(land, piece)), `${wide} ${size} ${side} ${isAcross} ${off} ${style} ${piece.join()}`).toBeGreaterThan(0);
        }
      }
    }, 60_000);

    it('puts nothing over a cell beside it that is to be kept clear, only to leave something', () => {
      const map = bridgeInMountains('r', 1, true, bridgeOf('large'), { style: 'modern' });
      const cell = 11 * map.cols + 8;
      const leftWith = (keepClear: readonly number[]) => {
        const land = new Land(scenesOf({ ...map, keepClear, looks: [...map.looks, 'town'], cells: Array.from(map.cells, (own, at) => (at === cell ? map.looks.length : own)) })(12, LEVELS[1].view));
        return land.propsOf(cell).length;
      };
      expect([leftWith([]), leftWith([besideIn(wholeOf(map), cell)[4]])]).toEqual([1, 0]);
    });

    /** One hall to a cell, so large that beside a bridge there is room for none. */
    const HALLS: TerrainLook = { ...readTileRecipe({ ground: { base: '#806040' }, props: [{ amount: 1, shapes: [{ kind: 'rect', w: 24, h: 24, color: '#c04040' }] }] }).recipe!, size: 'large', layout: 'each' };
    const withHalls = (map: HexMap, piece: readonly number[]) => new Land(scenesOf(withLook(map, HALLS, piece))(12, LEVELS[1].view));

    it('leaves one thing where there is room for none, in the first of up to three cells', () => {
      let inTheWay = 0;
      for (const way of Object.values(EACH_WAY)) for (const [map, piece] of [bridgeAlong(way(4), bridgeOf('large'))].flatMap(of => piecesNear(of, 3).map(some => [of, some] as const))) {
        const land = withHalls(map, piece);
        const standing = piece.map(cell => land.propsOf(cell));
        expect(standing.flat().length, piece.join()).toBeGreaterThan(0);
        if (!standing.flat().some(one => isInTheWay(land, one))) continue;
        inTheWay++;
        expect(standing.map(({ length }) => length), piece.join()).toEqual(piece.map((_, i) => (i === 0 ? 1 : 0)));
      }
      expect(inTheWay).toBeGreaterThan(20);
    });

    it('leaves something of a strip of it of any length along the bridge, where there is room for none', () => {
      const map = bridgeAlong(straightOn(12, 0), bridgeOf('large'));
      const bridge = Array.from(map.cells).flatMap((look, cell) => (look === 3 ? [cell] : []));
      for (let count = 4; count <= bridge.length; count++) {
        const strip = bridge.slice(0, count).map(cell => cell + map.cols);
        const land = withHalls(map, strip);
        const standing = strip.flatMap(cell => land.propsOf(cell));
        expect([standing.length > 0, standing.every(one => isInTheWay(land, one))], `${count}`).toEqual([true, true]);
      }
    });

    it('puts nothing in its way where the land goes on with enough on it', () => {
      const looks: readonly TerrainLook[] = ['grass', 'desert', SHORES['a town of few houses'], SHORES['a forest of few large trees']];
      for (const look of looks) for (const [i, style] of STYLE_IDS.entries()) for (const way of Object.values(EACH_WAY)) {
        const land = new Land(scenesOf(bridgeAlong(way(4), bridgeOf(SIZES[i % 3]), { style, shore: look }))(12, LEVELS[1].view));
        const standing = [...land.scene.terrain.keys()].flatMap(cell => land.propsOf(cell));
        expect(standing.length).toBeGreaterThan(5);
        expect(standing.filter(one => isInTheWay(land, one)), style).toEqual([]);
      }
    }, 60_000);

    it.each(LEVELS)('is the same in pieces and from parts of it at $side pixels a cell', at => {
      Object.values(EACH_WAY).forEach((way, i) => {
        const map = bridgeAlong(way(5), bridgeOf(SIZES[2 - i]), { style: 'eastern' });
        const pieces = piecesNear(map, 2).filter(piece => piece.length === 2);
        for (const shift of [0, 5, 11]) {
          const own = withLook(map, SHORES['a forest of few large trees'], pieces[(i * 3 + shift) % pieces.length]);
          expect(otherBlocks(own, at), `${i} ${shift}`).toEqual([]);
          const land = new Land(scenesOf(own)(at.side, at.view));
          expect(differingPieces(landPainter(land), piecesOf(wholeBox(land.scene), () => 16 * 16), wholePicture(land)), `${i} ${shift}`).toEqual([]);
        }
      });
    }, 60_000);
  });

  it('is not looked at where nothing of it can show', () => {
    const land = landOf(bridgeAlong(straightOn(8, 0), 'bridge'));
    expect(land.bridges!.piecesIn({ left: 0, top: 0, right: 24, bottom: 12 })).toEqual([]);
    expect(landOf(letterMap(['gg'], BRIDGE_LOOKS)).bridges).toBeNull();
  });
});
