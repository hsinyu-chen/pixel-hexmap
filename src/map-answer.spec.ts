import { describe, expect, it } from 'vitest';
import { centerOf, neighborsOf, type GridSize } from './hex-layout.js';
import { hexScene } from './hex-scene.js';
import { mapFromAnswer, type PlannedMap } from './map-answer.js';
import { TERRAIN_KINDS } from './styles.js';
import { CASTLE_ANSWER, RIVER_ANSWER, WALL_ANSWER } from './testing/map-answers.js';
import { hash } from './tile-noise.js';

const SIZE = { cols: 32, rows: 20 };

function mapOf(answer: unknown, size: GridSize = SIZE): PlannedMap['map'] {
  const read = mapFromAnswer(answer, size);
  if (!read) throw new Error('no map');
  return read.map;
}

const cellsOf = ({ cells, looks }: PlannedMap['map'], ...kinds: readonly string[]) => cells.flatMap((look, cell) => (kinds.includes(looks[look] as string) ? [cell] : []));

/** Whether a way over cells of `kinds` leads from one beside or among `from` to one beside or among `to`. */
function joins(map: PlannedMap['map'], kinds: readonly string[], from: readonly number[], to: readonly number[]): boolean {
  const open = new Set(cellsOf(map, ...kinds));
  const near = (cell: number, goals: readonly number[]) => goals.includes(cell) || neighborsOf(map, cell).some(beside => goals.includes(beside));
  const reached = [...open].filter(cell => near(cell, from));
  for (const cell of reached) open.delete(cell);
  for (const cell of reached) for (const beside of neighborsOf(map, cell)) if (open.delete(beside)) reached.push(beside);
  return reached.some(cell => near(cell, to));
}

const area = { what: 'a wood', terrain: 'forest', shape: 'area', points: [{ x: 4, y: 4 }, { x: 12, y: 10 }] };
const answer = { plan: 'A wood in a meadow.', style: 'eastern', base: 'grass', things: [area] };

describe('mapFromAnswer', () => {
  it('lets a river run from the mountains through the wall of a port into the sea', () => {
    const map = mapOf(RIVER_ANSWER);
    expect(joins(map, ['river'], cellsOf(map, 'mountain'), cellsOf(map, 'sea'))).toBe(true);
    expect(joins(map, ['river'], cellsOf(map, 'forest'), cellsOf(map, 'town'))).toBe(true);
    expect(cellsOf(map, 'gate')).toHaveLength(1);
    expect(cellsOf(map, 'gate').flatMap(gate => neighborsOf(map, gate)).filter(cell => cellsOf(map, 'wall').includes(cell)).length).toBeGreaterThan(0);
  });

  it('joins one castle and a town by a road', () => {
    const map = mapOf(CASTLE_ANSWER);
    expect(cellsOf(map, 'structure')).toHaveLength(1);
    expect(joins(map, ['road'], cellsOf(map, 'structure'), cellsOf(map, 'town'))).toBe(true);
  });

  it('parts snow and fields by a wall across the map with its gate, from which a road leads', () => {
    const map = mapOf(WALL_ANSWER);
    const [west, east] = [0, 31].map(col => cellsOf(map, 'wall').filter(cell => cell % 32 === col));
    expect(joins(map, ['wall', 'gate'], west, east)).toBe(true);
    const gates = cellsOf(map, 'gate');
    expect(gates).toHaveLength(1);
    expect(joins(map, ['road'], gates, cellsOf(map, 'farmland').filter(cell => cell >= 19 * 32))).toBe(true);
  });

  it('is the same for the same answer, today as when this was written', () => {
    const maps = [RIVER_ANSWER, CASTLE_ANSWER, WALL_ANSWER].flatMap(given => [SIZE, { cols: 60, rows: 40 }].map(size => mapOf(given, size)));
    const kinds = TERRAIN_KINDS.filter(kind => kind !== 'bridge' && kind !== 'ferry' && kind !== 'city' && kind !== 'villas' && kind !== 'manor');
    const letters = maps.flatMap(({ cells, looks }) => cells.map(look => kinds.findIndex(kind => kind === looks[look])));
    expect(letters.reduce((sum, letter) => hash(letter, 1, sum) * 4294967296, 0).toString(16)).toBe('8fcc3c15');
  });

  it('gives the map in the style of the answer, with the kinds that are on it, and the plan', () => {
    const { map, plan } = mapFromAnswer(answer, SIZE)!;
    expect(plan).toBe('A wood in a meadow.');
    expect(map).toMatchObject({ ...SIZE, looks: ['grass', 'forest'], style: 'eastern' });
    expect(map.cells).toHaveLength(640);
  });

  it('tells on which cells each thing shows, but for those another lies over', () => {
    const { map, things } = mapFromAnswer(RIVER_ANSWER, SIZE)!;
    expect(things.map(({ what }) => what)).toEqual(RIVER_ANSWER.things.map(({ what }) => what));
    for (const { terrain, cells } of things) expect([...cells].sort((a, b) => a - b)).toEqual(cellsOf(map, terrain));
    const covered = things.flatMap(({ cells }) => cells);
    expect(new Set(covered).size).toBe(covered.length);
    expect(covered.length + cellsOf(map, 'grass').length).toBe(map.cells.length);
  });

  it('tells two things of one terrain apart, and has no cells for one that is all under another', () => {
    const small = { what: ' a grove ', terrain: 'forest', shape: 'area', points: [{ x: 7, y: 6 }, { x: 9, y: 8 }] };
    const hidden = { terrain: 'ruins', shape: 'spot', points: [{ x: 20, y: 10 }] };
    const { map, things } = mapFromAnswer({ ...answer, things: [area, small, { shape: 'spot' }, hidden, { ...hidden, terrain: 'town' }] }, SIZE)!;
    expect(things.map(({ what, terrain, cells }) => [what, terrain, cells.length > 0])).toEqual([['a wood', 'forest', true], ['a grove', 'forest', true], ['', 'ruins', false], ['', 'town', true]]);
    expect(things[0].cells.concat(things[1].cells).sort((a, b) => a - b)).toEqual(cellsOf(map, 'forest'));
  });

  it('has the kinds of all things by the names a map has for them', () => {
    const { map, things } = mapFromAnswer({ ...answer, things: [{ ...area, terrain: 'tundra' }] }, SIZE)!;
    expect([things[0].terrain, map.looks]).toEqual(['snow', ['grass', 'snow']]);
  });

  it('lists the cells of a thing from its middle outwards', () => {
    const { things: [{ cells }] } = mapFromAnswer(answer, SIZE)!;
    const middle = centerOf(SIZE, 7 * SIZE.cols + 8);
    const off = (cell: number) => Math.hypot(centerOf(SIZE, cell).x - middle.x, centerOf(SIZE, cell).y - middle.y);
    expect(off(cells[0])).toBeLessThan(2);
    expect(off(cells.at(-1)!)).toBeGreaterThan(4);
  });

  it('has no style where the answer names none that was offered, and an empty plan where it has none', () => {
    for (const style of [undefined, 7, 'baroque', 'toString']) expect(mapOf({ ...answer, style }), String(style)).not.toHaveProperty('style');
    for (const plan of [undefined, 7, ' ']) expect(mapFromAnswer({ ...answer, plan }, SIZE)?.plan).toBe('');
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['text', JSON.stringify(answer)],
    ['a list', [answer]],
    ['empty', {}],
    ['without a base', { ...answer, base: undefined }],
    ['on a base there is not', { ...answer, base: 'constructor' }],
    ['on a base that was not offered', { ...answer, base: 'garden' }],
    ['without things', { ...answer, things: undefined }],
    ['with text for its things', { ...answer, things: 'forest' }],
    ['with things that are none', { ...answer, things: [null, 3, 'forest', [], {}] }],
    ['with a terrain there is not', { ...answer, things: [{ ...area, terrain: 'jungle' }] }],
    ['with a shape there is not', { ...answer, things: [{ ...area, shape: 'circle' }] }],
    ['without points', { ...answer, things: [{ ...area, points: [] }] }],
    ['with points that are none', { ...answer, things: [{ ...area, points: [null, [1, 1], { x: '1', y: '1' }, { x: 1 }, { x: NaN, y: 1 }] }] }],
  ])('gives none when the answer is %s', (_case, given) => {
    expect(mapFromAnswer(given, SIZE)).toBeNull();
  });

  it('leaves out what it cannot read and takes the first 24 things of the rest', () => {
    const spots = Array.from({ length: 26 }, (_, i) => ({ terrain: 'ruins', shape: 'spot', points: [{ x: 2 + (i % 7) * 4, y: 2 + Math.floor(i / 7) * 4 }] }));
    const ruins = (things: object[]) => cellsOf(mapOf({ ...answer, things }), 'ruins');
    expect(ruins([...Array.from({ length: 30 }, () => ({ ...area, terrain: 'jungle' })), ...spots])).toEqual(ruins(spots.slice(0, 24)));
    expect(ruins(spots)).toHaveLength(24);
  });

  it('moves points off the map to its edge, and those between cells into one', () => {
    const map = (points: object[]) => mapOf({ ...answer, things: [{ ...area, shape: 'path', points }] });
    expect(map([{ x: -25, y: 1e308 }, { x: 12, y: 8 }])).toEqual(map([{ x: 0, y: 19 }, { x: 12, y: 8 }]));
    expect(map([{ x: 4.4, y: 3.6 }, { x: 12, y: 8 }])).toEqual(map([{ x: 4, y: 4 }, { x: 12, y: 8 }]));
  });

  it('reads more points than were asked for, up to fifty', () => {
    const zigzag = Array.from({ length: 51 }, (_, i) => ({ x: i % 2 ? 6 : 2, y: 10 }));
    const road = (count: number) => cellsOf(mapOf({ ...answer, things: [{ terrain: 'road', shape: 'path', points: [...zigzag.slice(0, count), { x: 28, y: 10 }] }] }), 'road');
    expect(Math.max(...road(33))).toBeGreaterThan(Math.max(...road(50)));
  });

  it('says what is wrong with a size', () => {
    expect(() => mapFromAnswer(answer, { cols: 2.5, rows: 20 })).toThrow('`cols` is 2.5; it takes a whole number from 1.');
    expect(() => mapFromAnswer(null, { cols: 32, rows: 0 })).toThrow('`rows` is 0; it takes a whole number from 1.');
  });

  it('gives a map that can be drawn, or none, whatever is in the answer', () => {
    let rolls = 0;
    const roll = (count: number) => Math.floor(hash(++rolls, 0, 7) * count);
    const one = <T>(of: readonly T[]) => of[roll(of.length)];
    const many = <T>(most: number, make: () => T) => Array.from({ length: roll(most + 1) }, make);
    let maps = 0;
    for (let i = 0; i < 1500; i++) {
      const size = one([SIZE, { cols: 1, rows: 1 }, { cols: 2, rows: 9 }, { cols: 9, rows: 2 }, { cols: 1, rows: 30 }, { cols: 36, rows: 22 }]);
      const place = () => one([roll(size.cols), roll(size.rows), 0, size.cols - 1, size.rows - 1, -7, 1.5, 1e9, null, '3']);
      const read = mapFromAnswer({
        plan: one(['plan', null]),
        style: one(['medieval', 'western', 'baroque', 3]),
        base: one([...TERRAIN_KINDS, 'lava', null]),
        things: many(28, () => one([null, {
          terrain: one([...TERRAIN_KINDS, 'lava', null]), shape: one(['area', 'path', 'ring', 'spot', 'circle']), points: many(10, () => one([null, { x: place(), y: place() }, { x: place(), y: place() }])),
        }])),
      }, size);
      if (!read) continue;
      maps++;
      expect(() => hexScene(read.map)).not.toThrow();
    }
    expect(maps).toBeGreaterThan(500);
  });
});
