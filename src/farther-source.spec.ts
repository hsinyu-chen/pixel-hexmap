import { describe, expect, it } from 'vitest';
import type { CellSource } from './cell-source.js';
import { fartherSource } from './farther-source.js';
import { neighborsOf, type MapPart } from './hex-layout.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import { closerCells } from './random/closer-cells.js';
import { closerWorld } from './random/closer-world.js';
import { randomMap } from './random/random-map.js';
import { worldMap } from './random/world-map.js';
import { cutFrom, kindIn, piecesOf } from './testing/closer-parts.js';

const wholeOf = ({ cols, rows }: CellSource): MapPart => ({ west: 0, north: 0, cols, rows });
/** A map as a source, with the parts that it was asked for. */
const sourceOf = (map: HexMap) => {
  const asked: MapPart[] = [];
  const source: CellSource = { cols: map.cols, rows: map.rows, looks: map.looks, cellsIn: part => { asked.push(part); return cutFrom(map.cells, { west: 0, north: 0, cols: map.cols, rows: map.rows }, part); } };
  return { asked, source };
};
const mapOf = async (source: CellSource): Promise<HexMap> => ({ cols: source.cols, rows: source.rows, looks: source.looks, cells: await source.cellsIn(wholeOf(source)) });
const kindsOf = (map: HexMap) => Array.from(map.cells, (_, cell) => kindIn(map, cell));
const HOUSES = ['town', 'city', 'villas', 'structure', 'manor', 'industry'];

describe('fartherSource', () => {
  it('has the same cells on every part, and asks for parts of 256 cells that are all on the map', async () => {
    const { map } = randomMap({ cols: 640, rows: 330, seed: 3, land: 'continent' });
    const { asked, source } = sourceOf(map);
    for (const by of [3, 5]) {
      const far = fartherSource(source, by);
      expect([far.cols, far.rows]).toEqual([Math.ceil(640 / by), Math.ceil(330 / by)]);
      const all = await far.cellsIn(wholeOf(far));
      for (let north = 0; north < far.rows; north += 37) {
        for (let west = 0; west < far.cols; west += 41) {
          const part = { west, north, cols: Math.min(41, far.cols - west), rows: Math.min(37, far.rows - north) };
          asked.length = 0;
          expect([...await far.cellsIn(part)]).toEqual(cutFrom(all, wholeOf(far), part));
          expect(asked).toEqual(far.partsUnder(part));
          expect(asked.filter(one => one.west % 256 !== 0 || one.north % 256 !== 0 || one.cols !== Math.min(256, 640 - one.west) || one.rows !== Math.min(256, 330 - one.north))).toEqual([]);
        }
      }
    }
  });

  it('asks for four parts at once, and for no more once one has failed', async () => {
    let [open, most, count] = [0, 0, 0];
    const cellsIn = async ({ cols, rows }: MapPart) => {
      count++;
      most = Math.max(most, ++open);
      await new Promise(resolve => { setTimeout(resolve, 1); });
      open--;
      return new Uint8Array(cols * rows);
    };
    const source = { cols: 1000, rows: 1000, looks: ['grass' as const], cellsIn };
    await fartherSource(source, 5).cellsIn({ west: 0, north: 0, cols: 200, rows: 200 });
    expect([most, count]).toEqual([4, 16]);
    count = 0;
    const failing = fartherSource({ ...source, cellsIn: async part => { if (part.west === 256) throw new Error('No such part.'); return cellsIn(part); } }, 5);
    await expect(failing.cellsIn({ west: 0, north: 0, cols: 200, rows: 200 })).rejects.toThrow('No such part.');
    await new Promise(resolve => { setTimeout(resolve, 20); });
    expect(count).toBeLessThan(4);
  });

  it('keeps rivers and roads whole and one cell wide, and the settlements in sight', async () => {
    const at = (x: number, y: number) => ({ x, y });
    const { map } = worldMap({ cellSize: 5, seed: 1, world: {
      sea: ['east'], ways: 'paved', width: 130, height: 100,
      places: [{ name: 'A', at: at(0, 0), kind: 'city', walled: true }, { name: 'B', at: at(-35, 25), kind: 'village' }, { name: 'C', at: at(-30, -25), kind: 'castle' }, { name: 'D', at: at(25, -30), kind: 'town' }],
      rivers: [{ name: 'R', through: [at(-40, 5), at(0, 2)], into: 'sea' }],
    } });
    const world = closerWorld({ map, cellSize: 5, seed: 1 });
    const near = await mapOf({ ...world, cellsIn: part => closerCells(world.job(part)).cells });
    const five = await mapOf(fartherSource(sourceOf(near).source, 5));
    const fifteen = await mapOf(fartherSource(sourceOf(five).source, 3));
    const [road, houses] = [kindsOf(near).indexOf('road'), piecesOf(near, HOUSES)];
    expect(new Set(houses.values()).size).toBeGreaterThan(3);
    for (const [far, by] of [[five, 5], [fifteen, 15]] as const) {
      const farOf = (cell: number) => Math.floor(Math.floor(cell / near.cols) / by) * far.cols + Math.floor(cell % near.cols / by);
      const kinds = kindsOf(far);
      for (const over of [['road', 'track', 'gate', ...HOUSES], ['river', 'sea', 'road', 'track', 'gate', ...HOUSES], ['wall', 'river', 'sea', 'road', 'track', 'gate', ...HOUSES]]) {
        const [pieces, before] = [piecesOf(far, over), piecesOf(near, over)];
        // All that hangs together with one road from close up.
        const together = [...before].filter(([, start]) => start === before.get(road)).map(([cell]) => pieces.get(farOf(cell)));
        expect(new Set(together.filter(piece => piece !== undefined)).size).toBe(1);
      }
      const isShown = (cell: number) => HOUSES.includes(kinds[cell] ?? '');
      const unseen = [...new Set(houses.values())].filter(start => {
        const cells = [...houses].filter(([, piece]) => piece === start).map(([cell]) => farOf(cell));
        // A few houses in a city that have gardens and fields around them can be seen as what is beside them.
        return !cells.some(isShown) && !(cells.length < 7 && cells.some(cell => neighborsOf(far, cell).some(isShown)));
      });
      expect(unseen).toEqual([]);
      const rivers = [...kinds.keys()].filter(cell => kinds[cell] === 'river');
      expect(rivers.length).toBeGreaterThan(8);
      expect(rivers.filter(cell => neighborsOf(far, cell).filter(beside => kinds[beside] === 'river').length > 3).length).toBeLessThan(rivers.length / 10);
    }
  });

  it('has a way go on over a bridge', async () => {
    const [cols, rows, by] = [45, 27, 3];
    const looks = ['grass', 'river', 'road', 'bridge'] as const;
    const cells = Array.from({ length: cols * rows }, (_, cell) => {
      const [isRiver, isWay] = [cell % cols >= 17 && cell % cols < 25, Math.floor(cell / cols) === 13];
      return isWay ? (isRiver ? 3 : 2) : isRiver ? 1 : 0;
    });
    const far = await mapOf(fartherSource(sourceOf({ cols, rows, looks, cells }).source, by));
    expect(kindsOf(far).slice(4 * far.cols, 5 * far.cols).filter(kind => kind !== 'road' && kind !== 'bridge')).toEqual([]);
  });

  it('has a ferry wherever there is one, though roads and houses are beside it, and the river go on there', async () => {
    const [cols, rows] = [45, 45];
    const looks = ['grass', 'river', 'road', 'ferry', 'town', 'sea'] as const;
    const cells = Array.from({ length: cols * rows }, (_, cell) => {
      const [col, row] = [cell % cols, Math.floor(cell / cols)];
      if (row > 36) return row === 37 && col === 31 ? 3 : 5;
      if (col === 22) return row === 19 || row === 22 ? 3 : 1;
      if (row === 22 && (col === 23 || col === 24)) return 4;
      return row === 19 || col === 31 ? 2 : 0;
    });
    const near = { cols, rows, looks, cells };
    for (const by of [3, 5, 9]) {
      const far = await mapOf(fartherSource(sourceOf(near).source, by));
      const kinds = kindsOf(far);
      const farOf = (col: number, row: number) => Math.floor(row / by) * far.cols + Math.floor(col / by);
      expect([[22, 19], [22, 22], [31, 37]].map(([col, row]) => kinds[farOf(col, row)]), `by ${by}`).toEqual(['ferry', 'ferry', 'ferry']);
      const water = piecesOf(far, ['river', 'ferry', 'sea']);
      expect(water.get(farOf(22, 0)), `by ${by}`).toBe(water.get(farOf(22, 44)));
      // A small one is a jetty in a harbour: there is only its water.
      const harbour = await mapOf(fartherSource(sourceOf({ ...near, looks: looks.map(look => (look === 'ferry' ? { kind: 'ferry', size: 'small' } : look)) }).source, by));
      expect(kindsOf(harbour)).not.toContain('ferry');
    }
  });

  it('has the land where a small wall and a small gate are, and a wall and a gate of their usual size wherever they are', async () => {
    const [cols, rows] = [21, 21];
    const ring = (cell: number) => Math.max(Math.abs(cell % cols - 10), Math.abs(Math.floor(cell / cols) - 10));
    const cells = Array.from({ length: cols * rows }, (_, cell) => (ring(cell) !== 6 ? 0 : cell % cols === 10 ? 2 : 1));
    const farWith = async (size?: 'small') => new Set(kindsOf(await mapOf(fartherSource(sourceOf({ cols, rows, looks: ['grass', { kind: 'wall', size }, { kind: 'gate', size }], cells }).source, 3))));
    expect(await farWith()).toEqual(new Set(['grass', 'wall', 'gate']));
    expect(await farWith('small')).toEqual(new Set(['grass']));
  });

  it('has the land and the houses where a small track is, and one of the usual size as a road', async () => {
    const [cols, rows] = [15, 15];
    const cells = Array.from({ length: cols * rows }, (_, cell) => (Math.floor(cell / cols) === 7 ? 2 : Number(cell % cols > 6)));
    const farWith = async (size?: 'small') => new Set(kindsOf(await mapOf(fartherSource(sourceOf({ cols, rows, looks: ['grass', 'city', { kind: 'track', size }], cells }).source, 3))));
    expect(await farWith()).toEqual(new Set(['grass', 'city', 'track']));
    expect(await farWith('small')).toEqual(new Set(['grass', 'city']));
  });

  it('has a river go on where a jetty is all of it that is in a cell', async () => {
    const [cols, rows] = [15, 15];
    const river = [[0, 2], [1, 2], [2, 2], [3, 2], [3, 3], [3, 4], [3, 5], [3, 6], [3, 7], [3, 8], [3, 9], [3, 10], [3, 11], [3, 12], [3, 13], [3, 14]].map(([col, row]) => row * cols + col);
    const cells = Array.from({ length: cols * rows }, (_, cell) => (cell === 2 * cols + 3 ? 2 : river.includes(cell) ? 1 : 0));
    const far = await mapOf(fartherSource(sourceOf({ cols, rows, looks: ['grass', 'river', { kind: 'ferry', size: 'small' }], cells }).source, 3));
    expect(new Set(kindsOf(far))).toEqual(new Set(['grass', 'river']));
    expect(new Set(piecesOf(far, ['river']).values()).size).toBe(1);
  });

  it('has what most of a cell is, and has it unseen where that is most', async () => {
    const [G, F] = [0, 1];
    const { source } = sourceOf({ cols: 6, rows: 3, looks: ['grass', 'forest', 'town'], cells: [G, G, F, UNSEEN, UNSEEN, UNSEEN, G, F, F, UNSEEN, UNSEEN, 2, F, G, F, G, G, G] });
    expect([...await fartherSource(source, 3).cellsIn({ west: 0, north: 0, cols: 2, rows: 1 })]).toEqual([F, UNSEEN]);
  });

  it('says what cannot be', async () => {
    const { source } = sourceOf({ cols: 30, rows: 30, looks: ['grass'], cells: Array<number>(900).fill(0) });
    for (const by of [1, 4, 2.5, NaN]) expect(() => fartherSource(source, by)).toThrow(`\`by\` is ${by}; it takes an odd number from 3.`);
    const far = fartherSource(source, 5);
    await expect(far.cellsIn({ west: 0, north: 0, cols: 7, rows: 1 })).rejects.toThrow('The part goes to column 7 and row 1; the map has 6 and 6.');
    await expect(far.cellsIn({ west: 9e6, north: 9e6, cols: 1, rows: 1 })).rejects.toThrow('The part goes to column 9000001');
    await expect(fartherSource({ ...source, cellsIn: () => [0, 0] }, 5).cellsIn({ west: 0, north: 0, cols: 1, rows: 1 })).rejects.toThrow('`cells` has 2 entries; the map has 900 cells.');
    await expect(fartherSource({ ...source, cellsIn: () => Array<number>(900).fill(1) }, 5).cellsIn({ west: 0, north: 0, cols: 1, rows: 1 })).rejects.toThrow('`cells[0]` is 1');
  });
});
