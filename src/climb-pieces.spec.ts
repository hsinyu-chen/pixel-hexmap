import { afterEach, describe, expect, it, vi } from 'vitest';
import { rockOf, type ClimbPiece } from './climb-canvas.js';
import { ClimbPieces, PIECES_REACH, PIECES_ROOM } from './climb-pieces.js';
import { COVERED, stripOf } from './climb-strip.js';
import { cellIn, centerIn, colIn, rowIn } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { Line } from './climb-ways.js';
import { scenesOf, type HexScene } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { letterMap } from './testing/letter-map.js';
import { DARK_LAND, MOUNTAIN_LOOKS, climbsOf, partAround, wildMountains, wildWays } from './testing/mountain-ways.js';
import { pixelWords, wholePicture } from './testing/picture-compare.js';
import { boxOfCells, widened } from './tile-box.js';
import type { Rise } from './tile-cut.js';
import { Land } from './tile-land.js';
import { hash } from './tile-noise.js';

vi.mock('./climb-strip.js', async original => {
  const all = await original<typeof import('./climb-strip.js')>();
  return { ...all, stripOf: vi.fn(all.stripOf) };
});
afterEach(() => { vi.clearAllMocks(); });

const ANYWHERE = { left: -Infinity, top: -Infinity, right: Infinity, bottom: Infinity };
const LETTERS = Object.keys(MOUNTAIN_LOOKS);
const sceneOf = (rows: readonly string[], side = 24): HexScene => scenesOf(letterMap(rows, MOUNTAIN_LOOKS))(side);
const paintOf = (scene: HexScene) => {
  const { cells, ways, mountains } = climbsOf(scene);
  return { paint: new ClimbPieces(cells.risen, ways, DARK_LAND), ways, mountains };
};
const cellsOf = (scene: HexScene) => Array.from(scene.terrain, (_, cell) => cell);
const pictureOf = ({ pixels: { width, height, data }, left, top, order }: ClimbPiece) => ({ width, height, left, top, order, words: [...pixelWords({ data })] });
/** The pixels of the map that a piece has something at, as their column and row. */
const pixelsOf = ({ pixels: { width, data }, left, top }: ClimbPiece) => Array.from({ length: data.length / 4 }, (_, at) => at).filter(at => data[at * 4 + 3] > 0).map(at => [left + at % width, top + Math.floor(at / width)] as const);

/** The colour of each of those, by its column, its row and its place in the order. */
const colorsOf = (piece: ClimbPiece) => {
  const words = pixelWords(piece.pixels);
  return pixelsOf(piece).map(([x, y]) => [`${x} ${y} ${piece.order}`, words[(y - piece.top) * piece.pixels.width + x - piece.left]] as const);
};
/** How far the pictures of what climbs in a cell go at most, in cells. */
const reachOf = (scene: HexScene, cell: number) => {
  const [col, row] = [colIn(scene, cell), rowIn(scene, cell)];
  return widened(boxOfCells({ west: col, north: row, east: col, south: row }), PIECES_REACH);
};

describe('the pictures of what climbs', () => {
  it('are nowhere hidden by a mountain where they are ways that meet, where one ends and on a bridge', () => {
    const hidden: string[] = [];
    let [seen, bridges] = [0, 0];
    for (const [seed, side] of [[41, 24], [42, 12]]) {
      const [red, green] = ['#d02020', '#20d020'].map(color => new Land(scenesOf(wildWays(seed, color))(side)));
      const [some, others] = [red, green].map(wholePicture);
      const [a, b] = [some, others].map(pixelWords);
      const { ways } = climbsOf(red.scene);
      for (const { of, isKept, isBridge, stops } of cellsOf(red.scene).flatMap(cell => ways.linesIn(cell))) {
        if (!isKept || red.scene.looks[of].liquid) continue;
        for (const { x, y, buried } of stops) {
          if (cellIn(red.scene, { x, y }) < 0 || buried > 0) continue;
          // A stone of the slope can lie on a single pixel.
          const at = (aside: number) => Math.floor(y * side) * some.width + Math.floor(x * side) + aside;
          if ([-1, 0, 1].every(aside => a[at(aside)] === b[at(aside)])) hidden.push(`${x},${y} of ${seed}`);
          seen++;
        }
        if (isBridge) bridges++;
      }
    }
    expect(hidden).toEqual([]);
    expect([seen > 1000, bridges > 5]).toEqual([true, true]);
  });

  it('come after the mountain that carries the way and before those that stand in front of it, with the rock that it lies in before both', () => {
    const scene = sceneOf(Array.from({ length: 7 }, (_, row) => (row === 3 ? 'r' : 'm').repeat(24)));
    const { paint, mountains } = paintOf(scene);
    let [carriers, spurs] = [0, 0];
    for (let cell = 3 * 24 + 2; cell < 4 * 24 - 2; cell++) {
      const [bed, way, ...more] = paint.piecesIn(cell, ANYWHERE).map(({ order }) => order);
      expect(more).toEqual([]);
      for (const { cut, order } of mountains.hostsOf(cell)) {
        expect(cut ? bed < order && order < way : way < order).toBe(true);
        if (cut) carriers++;
        else spurs++;
      }
    }
    expect(Math.min(carriers, spurs)).toBeGreaterThan(4);
  });

  it('have a face of rock over the upper edge and earth over the lower one, but on a bridge nothing past its edges', () => {
    /** How far above and below a way what is drawn with it goes. */
    const pastWay = (rows: readonly string[], cell: number) => {
      const scene = sceneOf(rows);
      const { paint, ways } = paintOf(scene);
      const line = ways.linesIn(cell).at(-1)!;
      const { box, mask } = stripOf(line, 'up', 24);
      const covered = pixelsOf({ pixels: { width: box.right - box.left, height: box.bottom - box.top, data: Uint8ClampedArray.from({ length: mask.length * 4 }, (_, i) => mask[i >> 2] & COVERED) }, left: box.left, top: box.top, order: 0 });
      return pixelsOf(paint.piecesIn(cell, ANYWHERE).at(-1)!).reduce(({ above, below }, [x, y]) => {
        const rowsThere = covered.filter(([column]) => column === x).map(([, row]) => row);
        return rowsThere.length === 0 ? { above, below } : { above: Math.max(above, Math.min(...rowsThere) - y), below: Math.max(below, y - Math.max(...rowsThere)) };
      }, { above: 0, below: 0 });
    };
    const { above, below } = pastWay(['mmmmmmmm', 'mmmmmmmm', 'rrrrrrrr', 'mmmmmmmm', 'mmmmmmmm'], 2 * 8 + 4);
    expect([above > 5, above < 18, below > 0, below < 5]).toEqual([true, true, true, true]);
    const crossed = ['mmwmm', 'mmwmm', 'rrrrr', 'mmwmm', 'mmwmm'];
    expect(paintOf(sceneOf(crossed)).ways.linesIn(12).at(-1)!.isBridge).toBe(true);
    expect(pastWay(crossed, 12)).toEqual({ above: 0, below: 0 });
  });

  it('have none of the rock and the earth along a way on a water beside it, one that climbs or one that lies flat', () => {
    const cols = 9;
    /** How many pixels of what is drawn with the ways of the third row are past them, and on what `isWet` says is a water. */
    const pastWays = (rows: readonly string[], isFlatWater: (px: number, py: number) => boolean) => {
      const scene = sceneOf(rows);
      const { cells, ways } = climbsOf(scene);
      const paint = new ClimbPieces(cells.risen, ways, { ...DARK_LAND, terrainAt: (px, py) => (isFlatWater(px, py) ? LETTERS.indexOf('l') : UNSEEN), showsWater: isFlatWater });
      const coveredBy = (row: number) => new Set(Array.from({ length: cols }, (_, col) => ways.linesIn(row * cols + col)).flat().flatMap(line => {
        const { box, mask } = stripOf(line, scene.looks[line.of].liquid ? null : 'up', 24);
        return [...mask].flatMap((noted, at) => (noted & COVERED ? [`${box.left + at % (box.right - box.left)} ${box.top + Math.floor(at / (box.right - box.left))}`] : []));
      }));
      const [way, water] = [coveredBy(2), coveredBy(1)];
      const past = Array.from({ length: cols }, (_, col) => paint.piecesIn(2 * cols + col, ANYWHERE)).flat().flatMap(pixelsOf).filter(([x, y]) => !way.has(`${x} ${y}`));
      return [past.length, past.filter(([x, y]) => isFlatWater(x, y) || water.has(`${x} ${y}`)).length];
    };
    const [river, lake] = [['mmmmmmmmm', 'wwwwwwwww', 'rrrrrrrrr', 'mmmmmmmmm', 'mmmmmmmmm'], ['mmmmmmmmm', 'mmmllmmmm', 'rrrrrrrrr', 'mmmmmmmmm', 'mmmmmmmmm']];
    expect(pastWays(river, () => false)).toEqual([expect.any(Number), 0]);
    const isIn = (px: number, py: number) => px > 3 * 24 && px < 6 * 24 && py < 2.3 * 24;
    expect(pastWays(lake, isIn)).toEqual([expect.any(Number), 0]);
    expect(pastWays(lake, isIn)[0]).toBeGreaterThan(500);
  });

  it.each([24, 12])('have the markings of a road on from flat land into the mountains, but none where it forks, at %i pixels a cell', side => {
    const cols = 12;
    const road: TerrainLook = { ground: { base: '#a01010', layers: [] }, height: 3, liquid: false, strip: { width: 4, line: '#10f010' }, markings: 'drawn', climb: 'natural', props: [] };
    const bare = { ground: { base: '#707070', layers: [] }, height: 2, liquid: false, props: [] } as const;
    const land = new Land(scenesOf(letterMap(['mmmmmmmmmmmm', 'mmmmmmmmmmmm', 'mmmmmmmmrmmm', 'ggggrrrrrrrr', 'mmmmmmmmmmmm', 'mmmmmmmmmmmm'].map(row => row.replace(/^gggg/, 'rrrr').replace(/^mmmm/, 'gggg')), { m: 'mountain', g: bare, r: road }))(side));
    const { width, data } = wholePicture(land);
    const marked = Array.from({ length: cols }, (_, col) => {
      const middle = centerIn(land.scene, 3 * cols + col).x * side;
      return Array.from({ length: data.length / 4 }, (_, at) => at).filter(at => Math.abs(at % width + 0.5 - middle) < side / 2 && data[at * 4 + 1] > 1.5 * data[at * 4] && data[at * 4 + 1] > 1.5 * data[at * 4 + 2]).length;
    });
    const [flat, steep] = [[1, 2], [5, 6, 10]].map(some => some.map(col => marked[col]));
    expect(land.climbs?.climbs(3 * cols + 6)).toBe(true);
    expect(Math.min(...flat)).toBeGreaterThan(0);
    // A mountain in front can stand over some of them.
    expect(Math.max(...steep)).toBeGreaterThan(Math.min(...flat) * 0.7);
    expect(Math.min(...steep)).toBeGreaterThan(0);
    expect(marked[8] + marked[7] / 4).toBeLessThan(Math.min(...flat));
  });

  it.each([24, 12])('have as much of a road with markings as of one without where it comes to a gate, to a way of another kind and to the edge of the map, at %i pixels a cell', side => {
    const roadOf = (climb: 'natural' | 'level', base: string, line?: string): TerrainLook => ({ ground: { base, layers: [] }, height: 3, liquid: false, strip: { width: 8, ...(line ? { line } : {}) }, markings: line ? 'drawn' : 'none', edge: 'straight', climb, props: [] });
    const maps = {
      gate: ['mmmmmmmm', 'mmmmrmmm', 'mmmmrmmm', 'xxxGxxxx', 'gggrgggg', 'gggrgggg'],
      track: ['mmmmfmmm', 'mmmmfmmm', 'ttttttmm', 'mmmmtfff', 'mmmmtmmm', 'mmmmtmmm'],
      edge: ['mmmmmmmm', 'mmmrmmmm', 'mmmrmmmm', 'mmmrmrmm'],
    };
    for (const [name, rows] of Object.entries(maps)) {
      const wordsOf = (...colors: readonly [base: string, line?: string]) => {
        const looks = { ...MOUNTAIN_LOOKS, r: roadOf('natural', ...colors), f: roadOf('level', ...colors) };
        return pixelWords(wholePicture(new Land(scenesOf(letterMap(rows, looks))(side))));
      };
      const [bare, otherBare] = [wordsOf('#a01010'), wordsOf('#a01014')];
      const [marked, otherRoad, otherLine] = [wordsOf('#a01010', '#1010f0'), wordsOf('#a01014', '#1010f0'), wordsOf('#a01010', '#10f0f0')];
      const pixels = Array.from(bare.keys());
      const road = pixels.filter(at => bare[at] !== otherBare[at]);
      expect(road.length, name).toBeGreaterThan(100);
      expect(pixels.filter(at => marked[at] !== otherLine[at]).length, name).toBeGreaterThan(10);
      expect(road.filter(at => marked[at] === otherRoad[at] && marked[at] === otherLine[at]).length, name).toBe(0);
    }
  });

  it('have no markings on a bridge of planks, as on flat land', () => {
    const rows = ['mmwmm', 'mmwmm', 'rrrrr', 'mmwmm', 'mmwmm'];
    const markedOn = (planks?: string) => {
      const road: TerrainLook = { ground: { base: '#a01010', layers: [] }, height: 3, liquid: false, strip: { width: 4, line: '#10f010', ...(planks ? { planks } : {}) }, markings: 'drawn', climb: 'natural', props: [] };
      const { ways } = climbsOf(scenesOf(letterMap(rows, { ...MOUNTAIN_LOOKS, r: road }))(24));
      return [11, 12].map(cell => ways.linesIn(cell).at(-1)!).map(({ isBridge, isMarked }) => [isBridge, isMarked]);
    };
    expect(markedOn()).toEqual([[false, true], [true, true]]);
    expect(markedOn('#907050')).toEqual([[false, true], [true, false]]);
  });

  it('lie in rock that rises to the side that the mountain that carries a way down the map is cut on', () => {
    let [same, all] = [0, 0];
    for (let seed = 31; seed < 37; seed++) {
      const rows = Array.from({ length: 40 }, (_, row) => Array.from({ length: 36 }, (_, col) => (col % 9 === 4 + (hash(Math.floor(row / 3), Math.floor(col / 9), seed) < 0.5 ? 1 : 0) ? 'r' : 'm')).join(''));
      const scene = sceneOf(rows);
      const { paint, ways, mountains } = paintOf(scene);
      const carriers = cellsOf(scene).filter(cell => ways.linesIn(cell).every(({ isLevel }) => !isLevel)).flatMap(cell => mountains.hostsOf(cell)).flatMap(({ cut, order, x }) => (cut ? [{ cut, order, x }] : []));
      for (const cell of cellsOf(scene)) {
        const [line, another] = ways.linesIn(cell);
        if (!line || another || line.isLevel) continue;
        for (const [run, rise] of JSON.parse(paint.keyOf(cell)) as [Line & { order: number }, Rise][]) {
          const own = carriers.filter(({ x, order }) => Math.abs(order + 0.01 - run.order) < 1e-6 && Math.abs(x - run.stops[0].x) < 2.5);
          if (own.length !== 1) continue;
          all++;
          if (own[0].cut.key[0] === rise) same++;
        }
      }
    }
    // Where one lies almost level at its turn the mountain and the way can be told by two of its stops there, a little apart.
    expect([all > 500, same / all > 0.99]).toEqual([true, true]);
  });

  it('go no further past the cell that has them than all else counts with', () => {
    let some = 0;
    for (const seed of [45, 46, 47, 48]) {
      const scene = scenesOf(wildMountains(seed, 34, 28))(seed % 2 ? 24 : 12);
      const { paint } = paintOf(scene);
      for (const cell of cellsOf(scene)) {
        const { left, top, right, bottom } = reachOf(scene, cell);
        for (const piece of paint.piecesIn(cell, ANYWHERE)) {
          const [x, y] = [piece.left / scene.side, piece.top / scene.side];
          expect([x >= left, y >= top, x + piece.pixels.width / scene.side <= right, y + piece.pixels.height / scene.side <= bottom]).toEqual([true, true, true, true]);
          some++;
        }
      }
    }
    expect(some).toBeGreaterThan(300);
  });

  it('differ no further past the cells that something else runs through than all else counts with, the widest too', () => {
    const wide: TerrainLook = { ground: { base: '#806040', layers: [] }, height: 3, liquid: false, strip: { width: 9 }, climb: 'natural', props: [] };
    const [road, mountain] = ['r', 'm'].map(letter => LETTERS.indexOf(letter));
    let some = 0;
    for (let seed = 71; seed < 79; seed++) {
      const map = wildWays(seed, '#806040', 18, 16);
      const looks = map.looks.map((look, i) => (i === road ? wide : look));
      const changed = 6 * 18 + 5 + seed % 7;
      const [before, after] = [map.cells, Array.from(map.cells, (of, cell) => (cell !== changed ? of : of === road ? mountain : road))].map(cells => paintOf(scenesOf({ ...map, looks, cells })(seed % 2 ? 24 : 12)));
      const scene = scenesOf(map)(seed % 2 ? 24 : 12);
      const reached = cellsOf(scene).filter(cell => before.paint.keyOf(cell) !== after.paint.keyOf(cell)).map(cell => reachOf(scene, cell));
      for (const cell of cellsOf(scene)) {
        const [a, b] = [before, after].map(({ paint }) => new Map(paint.piecesIn(cell, ANYWHERE).flatMap(colorsOf)));
        for (const key of new Set([...a.keys(), ...b.keys()])) {
          if (a.get(key) === b.get(key)) continue;
          const [x, y] = key.split(' ').map(part => (Number(part) + 0.5) / scene.side);
          expect(reached.some(({ left, top, right, bottom }) => x > left && x < right && y > top && y < bottom), `${key} of ${seed}`).toBe(true);
          some++;
        }
      }
    }
    expect(some).toBeGreaterThan(300);
  });

  it('are of one water from cell to cell, without rock where another cell or a way over it goes on with it', () => {
    const scene = sceneOf(['mmmmmwmmmm', 'mmmmmwmmmm', 'wwwwwwwwww', 'mmmmwmmmmm', 'rrrrrrrrrr', 'mmmmwmmmmm', 'mmmmwmmmmm']);
    const { paint, ways } = paintOf(scene);
    const isWet = ({ of }: { readonly of: number }) => scene.looks[of].liquid;
    const wet = new Set(cellsOf(scene).flatMap(cell => ways.linesIn(cell)).filter(isWet).flatMap(line => {
      const { box, mask } = stripOf(line, null, 24);
      return Array.from(mask, (noted, at) => (noted & COVERED ? `${box.left + at % (box.right - box.left)} ${box.top + Math.floor(at / (box.right - box.left))}` : '')).filter(at => at);
    }));
    const rock = rockOf(scene.looks[0]);
    const words = [rock.line, rock.dim].map(color => pixelWords({ data: Uint8ClampedArray.of(...color, 255) })[0]);
    let around = 0;
    for (const cell of cellsOf(scene).filter(at => ways.linesIn(at).some(isWet))) {
      const [water] = paint.piecesIn(cell, ANYWHERE);
      expect(water.order).toBe(centerIn(scene, cell).y - 0.5);
      for (const [key, word] of colorsOf(water)) {
        if (!words.includes(word)) continue;
        expect(wet.has(key.split(' ').slice(0, 2).join(' ')), key).toBe(false);
        around++;
      }
    }
    expect(around).toBeGreaterThan(400);
  });

  it('are drawn with what each line covers found but once, for all the cells around it too', () => {
    const scene = sceneOf(['mmmmmmmmmmmm', 'mmmmrmmmmmmm', 'mmmmrmmmmmmm', 'rrrrrrrrrrrr', 'mmmmmmrmmmmm', 'mmmmmrmmmmmm', 'mmmmmrmmmmmm', 'mmmmmmmmmmmm', 'wwwwwwwwwwww', 'mmmmmwmmmmmm']);
    const { paint, ways } = paintOf(scene);
    const lines = cellsOf(scene).flatMap(cell => ways.linesIn(cell));
    // One that goes on from mountain to mountain in its cell is drawn in parts, and counts as a whole for the others.
    const parts = lines.map(({ stops }) => new Set(stops.map(({ order }) => order)).size).map(count => (count > 1 ? count + 1 : 1));
    for (const cell of cellsOf(scene)) paint.piecesIn(cell, ANYWHERE);
    for (const cell of cellsOf(scene)) paint.piecesIn(cell, ANYWHERE);
    expect(lines.length).toBeGreaterThan(28);
    expect(vi.mocked(stripOf)).toHaveBeenCalledTimes(parts.reduce((sum, count) => sum + count));
  });

  it('are drawn only where they can show', () => {
    const scene = sceneOf(['mmmmmmmm', 'mmmmmmmm', 'rrrrrrrr', 'mmmmmmmm']);
    const { paint } = paintOf(scene);
    const box = { left: 0, top: 0, right: 48, bottom: 96 };
    const shown = cellsOf(scene).filter(cell => paint.piecesIn(cell, box).length > 0).map(cell => cell % 8);
    expect([Math.min(...shown), Math.max(...shown) < 5]).toEqual([0, true]);
    // What the last of them covers is found with that of the two cells past it.
    expect(vi.mocked(stripOf).mock.calls.length).toBeLessThan(8);
  });

  it('are the same on a part of a map as on all of it, with as many cells around as they go by', () => {
    let some = 0;
    for (const seed of [51, 52, 53]) {
      const whole = scenesOf(wildMountains(seed, 52, 50))(seed % 2 ? 24 : 12);
      const { paint } = paintOf(whole);
      for (const cell of cellsOf(whole).filter(at => hash(at, 6, seed) < 0.2 && paint.piecesIn(at, ANYWHERE).length > 0)) {
        const [part, here] = partAround(whole, cell, PIECES_ROOM);
        expect(paintOf(part).paint.piecesIn(here, ANYWHERE).map(pictureOf), `${cell} of ${seed}`).toEqual(paint.piecesIn(cell, ANYWHERE).map(pictureOf));
        some++;
      }
    }
    expect(some).toBeGreaterThan(40);
  });
});
