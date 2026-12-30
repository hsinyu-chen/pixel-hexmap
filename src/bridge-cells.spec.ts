import { describe, expect, it } from 'vitest';
import { bridgeCellsOf, type Beside, type BridgeCell } from './bridge-cells.js';
import { colIn, numberIn, pastSide, rowIn, type MapPart } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { GROUND_ROOM } from './hex-scene.js';
import type { At } from './testing/letter-map.js';
import { BRIDGE_ROOM } from './tile-land.js';
import { hash } from './tile-noise.js';

const BESIDES: readonly Beside[] = ['water', 'bridge', 'land', 'way', 'wall', 'bridge'];
const LANDS = BESIDES.map((_, i) => i);
const BRIDGE = 1;
/** How many cells of the map are known around a block of one that comes a part at a time. */
const KNOWN = BRIDGE_ROOM + GROUND_ROOM;
const BLOCK = 8;

const nameOf = ([col, row]: At) => `${col},${row}`;

/** By the place of each cell in `part` its entry without its number, for bridges in the cells of `ways`. */
function listIn(part: MapPart, ways: readonly At[]): ReadonlyMap<string, Omit<BridgeCell, 'cell'>> {
  const terrain = new Int16Array(part.cols * part.rows);
  for (const [col, row] of ways) {
    const at = numberIn(part, col, row);
    if (at >= 0) terrain[at] = BRIDGE;
  }
  return new Map(bridgeCellsOf(part, terrain, LANDS, BESIDES).map(({ cell, ...entry }) => [nameOf([colIn(part, cell), rowIn(part, cell)]), entry]));
}

/** The part of the map with all of `ways` and water around them. */
function partAround(ways: readonly At[]): MapPart {
  const [cols, rows] = [0, 1].map(i => ways.map(at => at[i]));
  const [west, north] = [Math.min(...cols) - 2, Math.min(...rows) - 2];
  return { west, north, cols: Math.max(...cols) - west + 3, rows: Math.max(...rows) - north + 3 };
}

/** The cells of `ways` that a block has another entry for than the whole map, where the map is cut into blocks and only `known` cells around each are looked at. */
function otherInBlocks(ways: readonly At[], known: number): readonly string[] {
  const whole = listIn(partAround(ways), ways);
  const blockOf = ([col, row]: At) => [Math.floor(col / BLOCK), Math.floor(row / BLOCK)] as const;
  return [...new Set(ways.map(way => blockOf(way).join()))].flatMap(name => {
    const [i, j] = name.split(',').map(Number);
    const list = listIn({ west: i * BLOCK - known, north: j * BLOCK - known, cols: BLOCK + 2 * known, rows: BLOCK + 2 * known }, ways);
    return ways.filter(way => blockOf(way).join() === name).map(nameOf).filter(at => JSON.stringify(list.get(at)) !== JSON.stringify(whole.get(at)));
  });
}

/** `length` cells from `start` on, each past the side of the one before that `sideAt` says. */
function wayFrom(start: At, length: number, sideAt: (i: number) => number): readonly At[] {
  const cells = [start];
  while (cells.length < length) cells.push(pastSide(...cells[cells.length - 1], sideAt(cells.length - 1)));
  return cells;
}

/** A way that turns by a sixth in `turning` of its cells. */
function bentWay(seed: number, turning: number): readonly At[] {
  let side = Math.floor(hash(seed, 2, 9) * 6);
  return wayFrom([Math.floor(hash(seed, 3, 9) * 50), Math.floor(hash(seed, 4, 9) * 50)], 8 + Math.floor(hash(seed, 1, 9) * 53), i => {
    if (hash(seed, i + 10, 9) < turning) side = (side + (hash(seed, i + 10, 8) < 0.5 ? 1 : 5)) % 6;
    return side;
  });
}

/** How long the stretch is that each cell of the bridges in `cells` lies in, but for the holds. */
function lengthsIn(cells: readonly At[]): readonly number[] {
  return [...listIn(partAround(cells), cells).values()].filter(({ isHold }) => !isHold).map(({ ways }) => ways.reduce((sum, way) => sum + way.cells + (way.to === 'hold' ? 0 : 0.5), 0));
}

/** The lengths in cells of the stretches of the bridge along `way`, which does not come near itself, from one end to the other. */
function stretchesOf(way: readonly At[]): readonly number[] {
  const list = listIn(partAround(way), way);
  const places = [-0.5, ...way.flatMap((at, i) => (list.get(nameOf(at))!.isHold ? [i] : [])), way.length - 0.5];
  return places.slice(1).map((place, i) => place - places[i]);
}

/** The entries of the bridges on a map of letters: `.` water, `b` and `B` bridges of two kinds, `g` land, `r` a way, `#` a wall and `?` never seen. */
function entriesOf(...rows: readonly string[]): Readonly<Record<string, string>> {
  const part = { west: 0, north: 0, cols: rows[0].length, rows: rows.length };
  const terrain = Int16Array.from([...rows.join('')], letter => (letter === '?' ? UNSEEN : '.bgr#B'.indexOf(letter)));
  return Object.fromEntries(bridgeCellsOf(part, terrain, LANDS, BESIDES).map(({ cell, ways }) => [`${colIn(part, cell)},${rowIn(part, cell)}`, ways.map(({ side, cells, to }) => `${side}:${cells} ${to}`).join(', ')]));
}

describe('the holds of a bridge', () => {
  const STRAIGHT = [0, 1, 2].flatMap(side => Array.from({ length: 29 }, (_, i) => i + 12).flatMap(length => Array.from({ length: 7 }, (_, off) => ({ side, length, off }))));

  it('are every seventh cell of a straight one in any direction, six off both ends at least, with one more by an end at times, and none on one of up to twelve cells', () => {
    for (const { side, length, off } of STRAIGHT) {
      const stretches = stretchesOf(wayFrom([60 + off, 60], length, () => side));
      const label = `${length} cells by side ${side} from ${off}`;
      if (length === 12) expect(stretches, label).toEqual([12]);
      const between = stretches.slice(1, -1);
      expect(between.every((cells, i) => cells === 7 || (cells === 6 && (i === 0 || i === between.length - 1))), label).toBe(true);
      if (length > 12) expect([stretches[0], stretches[stretches.length - 1]].every(cells => cells >= 6.5 && cells < 13.5), label).toBe(true);
      expect(stretches.length > 1, label).toBe(length > 12 && stretches[0] < length);
    }
  });

  /** Straight down by turns to either side, by the row and the side it begins with. */
  const DOWN = [0, 1].flatMap(row => [0, 1].flatMap(first => Array.from({ length: 29 }, (_, i) => wayFrom([40, 40 + row], i + 12, step => ((step + first) % 2 === 0 ? 1 : 2)))));

  it('leave no more than 13 cells between them straight down, whatever rows it ends in', () => {
    const most = DOWN.map(way => Math.max(...stretchesOf(way)));
    expect(Math.max(...most)).toBeLessThanOrEqual(13);
    expect(new Set(DOWN.map(way => `${way[0][1] % 2}${way[way.length - 1][1] % 2}`)).size).toBe(4);
  });

  it('leave no more than 13 cells between them where it turns now and then', () => {
    const all = [0.05, 0.2, 0.35].flatMap(turning => Array.from({ length: 400 }, (_, seed) => lengthsIn(bentWay(seed, turning))).flat());
    expect(all.reduce((most, cells) => Math.max(most, cells), 0)).toBeLessThanOrEqual(13);
  });

  it('are the same in a block of the map with what is known around it as on all of it', () => {
    const ways = [...STRAIGHT.filter(({ length }) => length % 7 === 5).map(({ side, length, off }) => wayFrom([60 + off, 60], length, () => side)), ...DOWN, ...[0.05, 0.2, 0.35, 0.6].flatMap(turning => Array.from({ length: 60 }, (_, seed) => bentWay(seed, turning)))];
    expect(ways.flatMap(way => otherInBlocks(way, KNOWN))).toEqual([]);
    expect(ways.flatMap(way => otherInBlocks(way, 14))).not.toEqual([]);
  }, 120_000);

  it('part one that closes in a ring', () => {
    const ring = wayFrom([40, 40], 48, i => Math.floor(i / 8));
    const list = listIn(partAround(ring), ring);
    const holds = [...list.values()].filter(({ isHold }) => isHold).length;
    expect(holds).toBeGreaterThan(3);
    expect([...list.values()].flatMap(({ ways }) => ways).every(({ to, cells }) => to === 'hold' && cells > 0 && cells <= 13)).toBe(true);
    expect(otherInBlocks(ring, KNOWN)).toEqual([]);
  });
});

describe('the ways of a bridge', () => {
  it('count the cells to either end, from every one of it', () => {
    expect(entriesOf('.....', 'gbbbg', '.....')).toEqual({ '1,1': '0:2 shore, 3:0 shore', '2,1': '0:1 shore, 3:1 shore', '3,1': '0:0 shore, 3:2 shore' });
  });

  it('count to the next hold and no further', () => {
    const way = wayFrom([40, 40], 24, () => 0);
    const list = way.map(at => listIn(partAround(way), way).get(nameOf(at))!);
    const holds = list.flatMap(({ isHold }, i) => (isHold ? [i] : []));
    expect(holds.length).toBeGreaterThan(1);
    list.forEach(({ ways: [east, west] }, i) => {
      const [next, last] = [holds.find(hold => hold > i), holds.filter(hold => hold < i).pop()];
      expect([east.cells, east.to, west.cells, west.to]).toEqual([(next ?? 23) - i, next === undefined ? 'water' : 'hold', i - (last ?? 0), last === undefined ? 'water' : 'hold']);
    });
  });

  it('tell the shore, water and what nobody sees or is off the map apart at its ends', () => {
    expect(entriesOf('......', '.bbbg.', '......')['1,1']).toBe('0:2 shore, 3:0 water');
    expect(entriesOf('??????', '?bbbg.', '??????')['1,1']).toBe('0:2 shore, 3:0 open');
    expect(entriesOf('bbg')['0,0']).toBe('0:1 shore, 3:0 open');
  });

  it('end where a way goes on rather than where other land is, and turn a little for either', () => {
    expect(entriesOf('....r', 'gbbbg', '.....')['3,1']).toBe('3:2 shore, 5:0 shore');
    expect(entriesOf('....#', 'gbbb.', '.....')['3,1']).toBe('3:2 shore, 5:0 shore');
    expect(entriesOf('...g.', 'gbbb.', '.....')['3,1']).toBe('0:0 water, 3:2 shore');
  });

  it('go between two shores in a single cell, not back to the same', () => {
    expect(entriesOf('.g..', '.b..', 'gg..')['1,1']).toMatch(/^[12]:0 shore, [45]:0 shore$/);
    expect(entriesOf('....', 'gbg.', '....')['1,1']).toBe('0:0 shore, 3:0 shore');
    expect(entriesOf('...', '.b.', '...')['1,1']).toBe('0:0 water, 3:0 water');
    expect(entriesOf('.g..', 'gb..', '.g..')['1,1']).toBe('0:0 water, 3:0 shore');
  });

  it('keep two bridges beside each other apart, in every direction', () => {
    for (const side of [0, 1, 2]) {
      const [one, other] = [[40, 40], pastSide(40, 40, side + 1)].map(start => wayFrom(start as At, 9, () => side));
      const list = listIn(partAround([...one, ...other]), [...one, ...other]);
      for (const way of [one, other]) way.forEach((at, i) => expect(list.get(nameOf(at))!.ways.map(({ side: by, cells }) => [by, cells]), `${i} by side ${side}`).toEqual([[side, 8 - i], [side + 3, i]]));
    }
  });

  it('keep two kinds of bridge apart where they touch', () => {
    expect(entriesOf('......', 'gbbBBg', '......')).toEqual({ '1,1': '0:1 water, 3:0 shore', '2,1': '0:0 water, 3:1 shore', '3,1': '0:1 shore, 3:0 water', '4,1': '0:0 shore, 3:1 water' });
  });

  it('go straight on where it forks, and the third arm ends there', () => {
    const [through, arm] = [wayFrom([40, 40], 9, () => 0), wayFrom(pastSide(44, 40, 1), 4, () => 1)];
    const list = listIn(partAround([...through, ...arm]), [...through, ...arm]);
    through.forEach((at, i) => expect(list.get(nameOf(at))!.ways.map(({ cells }) => cells)).toEqual([8 - i, i]));
    expect(list.get(nameOf(arm[0]))!.ways.map(({ side, cells }) => [side, cells])).toEqual([[1, 3], [4, 0]]);
  });

  it('are the same in a block as on all of the map where a large area is all bridge', () => {
    const area = Array.from({ length: 50 * 40 }, (_, i): At => [30 + i % 50, 30 + Math.floor(i / 50)]);
    const patchy = area.filter(([col, row]) => hash(col, row, 5) < 0.8);
    expect(listIn(partAround(area), area).size).toBe(area.length);
    expect([...otherInBlocks(area, KNOWN), ...otherInBlocks(patchy, KNOWN)]).toEqual([]);
  });

  it('go by where a cell is on the map and not where it is in the part of it', () => {
    const way = wayFrom([40, 40], 30, () => 0);
    const part = partAround(way);
    const holdsIn = (more: number) => [...listIn({ west: part.west - more, north: part.north - more, cols: part.cols + 2 * more, rows: part.rows + 2 * more }, way)].filter(([, { isHold }]) => isHold).map(([at]) => at);
    expect([holdsIn(1), holdsIn(2)]).toEqual([holdsIn(0), holdsIn(0)]);
  });
});
