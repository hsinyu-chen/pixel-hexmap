import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChunkPainter, DAY, LIT, packed, picturesOf, waterOf, type Answer, type ChunkPart, type Question } from './chunk-painter.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import { litScene, scenesOf, type PixelBox } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { FILTERS, type MapFilter } from './map-filter.js';
import type { StyleId } from './styles.js';
import { firstDifference } from './testing/picture-compare.js';
import { regionPainter } from './tile-filter.js';
import { Land } from './tile-land.js';
import { hash, noise } from './tile-noise.js';
import { mapPainter, waterPainter } from './tile-paint.js';
import { Relief } from './tile-relief.js';
import { roughPainter, roughRegionPainter } from './tile-rough.js';
import { CHUNK_SIDE, ViewLevels, type ChunkSpot } from './view-levels.js';

const SIZE = 420;
const LEVELS = ViewLevels.ofMap({ cols: SIZE, rows: SIZE });
const ROUGH = LEVELS.all.findIndex(({ isRough }) => isRough);
/** How a cell of a map looks, by the index of the look, from how high it lies: a number that goes from 0 to 1 slowly. */
type LookAt = (col: number, row: number, high: number) => number;

/** A map of `looks`, with some of the cells of those from `marks` on kept clear, and some never seen. */
function mapOf(style: StyleId, looks: readonly TerrainLook[], lookAt: LookAt, marks = 0): HexMap {
  const cells = Array.from({ length: SIZE * SIZE }, (_, cell) => {
    const [col, row] = [cell % SIZE, Math.floor(cell / SIZE)];
    if (hash(Math.floor(col / 5), Math.floor(row / 5), 7) < 0.02) return UNSEEN;
    return lookAt(col, row, noise(col / 17, row / 17, 5) * 0.75 + noise(col / 5, row / 5, 6) * 0.25);
  });
  return { cols: SIZE, rows: SIZE, style, looks, cells, keepClear: cells.flatMap((look, cell) => (look >= marks && hash(cell, 1, 8) < 0.01 ? [cell] : [])) };
}

const LARGE = { size: 'large', density: 'sparse' } as const;
const WIDE: TerrainLook = { ground: { base: '#777777', layers: [] }, height: 6, liquid: false, props: [{ name: 'ridge', amount: 1, grows: true, width: 24, height: 12, shapes: [{ kind: 'peak', x: 0, y: 0, w: 24, h: 12, color: '#888888' }] }] };
const ranges: LookAt = (_col, _row, high) => (high > 0.42 ? 0 : high > 0.34 ? 1 : 2);

/** A river, roads that cross it, walls with gates and fences through land of all kinds, each often enough to be on every screen. */
const settled: LookAt = (col, row, high) => {
  if (row % 23 === 11) return col % 11 === 3 ? 9 : 8;
  if (row % 23 === 3) return 7;
  if (row % 23 === 17 && col % 9 > 2) return 10;
  if (col % 37 === 18 + (row >> 2) % 3) return 6;
  return high > 0.66 ? 0 : high > 0.52 ? 1 : high > 0.46 ? 2 : high > 0.42 ? 3 : high > 0.34 ? 4 : 5;
};

const MAPS: Readonly<Record<string, HexMap>> = {
  'mountains and hills': mapOf('medieval', ['mountain', 'hills', 'grass'], ranges, 2),
  'the mountains of an oasis': mapOf('oasis', ['mountain', 'hills', 'lake'], ranges, 2),
  'large mountains far apart': mapOf('medieval', [{ kind: 'mountain', ...LARGE }, { kind: 'hills', ...LARGE }, 'grass'], ranges, 2),
  'wide mountains of its own': mapOf('medieval', [WIDE, 'forest', 'sea'], ranges, 1),
  'cities with walls, ways and rivers': mapOf('medieval', ['city', { kind: 'forest', above: 'clouds' }, 'grass', { kind: 'snow', spill: 'far' }, 'farmland', 'lake', 'river', 'road', 'wall', 'gate', { kind: 'wall', material: 'wood' }], settled),
  'towns that stand on the land around': mapOf('medieval', ['structure', { kind: 'town', layout: 'each' }, 'grass', 'desert', 'town'], (col, row, high) => (high > 0.4 ? 0 : high > 0.36 ? 1 : hash(col, row, 9) < 0.004 ? 4 : high > 0.25 ? 2 : 3)),
  'a city of lights by the sea': mapOf('cyberpunk', ['city', 'road', 'sea', 'forest'], (col, row, high) => (col % 13 === 5 ? 1 : high > 0.5 ? 0 : high > 0.35 ? 2 : 3)),
};

const VEIL: MapFilter = { ...FILTERS.remembered, cells: Array.from({ length: SIZE * SIZE }, (_, cell) => cell).filter(cell => (cell % SIZE >> 2) + (Math.floor(cell / SIZE) >> 2) & 1) };

function answerOf(painter: ChunkPainter, question: Question): Answer {
  const steps = painter.answer(question);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** What `painter` paints of a chunk. */
function chunkOf(painter: ChunkPainter, spot: ChunkSpot, parts: readonly string[]): ReadonlyMap<string, ChunkPart> {
  const answer = answerOf(painter, { kind: 'paint', spot, parts });
  if (answer.kind !== 'chunk') throw new Error('It paints no chunk.');
  return answer.parts;
}

/** What is painted of the `whole` map there. */
function goalOf(whole: Land, box: PixelBox, map: typeof DAY | typeof LIT, isWet: boolean): ReadonlyMap<string, ChunkPart> {
  const none: ChunkPart = { picture: null, lights: null, shining: null, unseen: null, wave1: null, wave2: null, wave3: null };
  const [wave1 = null, wave2 = null, wave3 = null] = (isWet ? waterPainter(whole)(box) : null) ?? [];
  const goal = new Map<string, ChunkPart>([[map, { ...none, ...mapPainter(whole)(box) }], ['veil', { ...none, picture: regionPainter(whole, VEIL)(box) }]]);
  if (isWet) goal.set(waterOf(map), { ...none, wave1, wave2, wave3 });
  return goal;
}

function differences(some: ReadonlyMap<string, ChunkPart>, others: ReadonlyMap<string, ChunkPart>): string[] {
  return [...others].flatMap(([name, part]) => Object.entries(part).flatMap(([key, goal]) => {
    const own = some.get(name)?.[key as keyof ChunkPart] ?? null;
    const at = own && goal ? firstDifference(own, goal) : own === goal ? null : 'only in one';
    return at === null ? [] : [`${name} ${key}: ${at}`];
  }));
}

describe('ChunkPainter', () => {
  describe.each(Object.keys(MAPS))('paints chunks of %s', name => {
    let painter: ChunkPainter;
    let scenes: ReturnType<typeof scenesOf>;

    beforeAll(() => {
      painter = new ChunkPainter();
      painter.hear({ kind: 'map', version: 1, map: packed(MAPS[name]) });
      painter.hear({ kind: 'regions', regions: [{ name: 'veil', filter: VEIL }] });
      scenes = scenesOf(MAPS[name]);
    });

    it.each([0, 1, 2, 3, 4])('of level %i as they are on the whole map, on either side of where one land ends, and at its edges', level => {
      const { side, view } = LEVELS.all[level];
      const isLit = level % 2 === 0;
      const map = isLit ? LIT : DAY;
      const isWet = LEVELS.hasWaves(level);
      const scene = scenes(side, view);
      const whole = new Land(isLit ? litScene(scene) : scene);
      const { width, height } = LEVELS.sizeOf(level);
      const last = { x: Math.ceil(width / CHUNK_SIDE) - 1, y: Math.ceil(height / CHUNK_SIDE) - 1 };
      const half = Math.floor(last.x / 2);
      const across = [half, half + 1, half + 2, half + 3].find(x => LEVELS.blockOf({ level, x, y: 0 }) !== LEVELS.blockOf({ level, x: x + 1, y: 0 }))!;
      const spots = [{ x: across, y: across }, { x: across + 1, y: across }, { x: across, y: across + 1 }, { x: 0, y: 0 }, { x: last.x, y: across }, { x: across, y: last.y }].map(at => ({ level, ...at }));
      let count = 0;
      for (const spot of spots) {
        const box = LEVELS.boxOfChunk(spot);
        const goal = goalOf(whole, box, map, isWet);
        count += [...goal.values()].flatMap(picturesOf).length;
        expect(differences(chunkOf(painter, spot, [map, 'veil', ...(isWet ? [waterOf(map)] : [])]), goal)).toEqual([]);
      }
      expect(count).toBeGreaterThan(2 * spots.length);
    });

    it('of the rough level as they are on the whole map, by day and by night', () => {
      const { side, view } = LEVELS.all[ROUGH];
      const under = new Uint8Array(SIZE * SIZE);
      for (const cell of VEIL.cells!) under[cell] = 1;
      const none: ChunkPart = { picture: null, lights: null, shining: null, unseen: null, wave1: null, wave2: null, wave3: null };
      for (const [map, scene] of [[DAY, scenes(side, view)], [LIT, litScene(scenes(side, view))]] as const) {
        for (const [x, y] of [[0, 0], [1, 1], [3, 2]]) {
          const spot = { level: ROUGH, x, y };
          const box = LEVELS.boxOfChunk(spot);
          const goal = new Map<string, ChunkPart>([[map, { ...none, ...roughPainter(scene)(box) }], ['veil', { ...none, picture: roughRegionPainter(scene, VEIL, under)(box) }]]);
          expect([...goal.values()].flatMap(picturesOf).length).toBeGreaterThan(1);
          expect(differences(chunkOf(painter, spot, [map, 'veil']), goal)).toEqual([]);
        }
      }
    });
  });

  describe('keeps', () => {
    const [cols, rows] = [200, 60];
    const cells = Array.from({ length: cols * rows }, (_, cell) => (cell % 11 < 3 ? 1 : 0));
    const plain: HexMap = { cols, rows, looks: ['grass', 'mountain', 'town'], cells };
    const withTown = (col: number): HexMap => ({ ...plain, cells: cells.map((look, cell) => (cell === 5 * cols + col ? 2 : look)) });
    let painter: ChunkPainter;
    let version: number;

    /** How many lands are made to paint the chunk in a column of the first row of `map`, the one that tells how far off it looks left out. */
    const madeFor = (map: HexMap | null, x: number, part: string = DAY): number => {
      if (map) painter.hear({ kind: 'map', version: ++version, map: packed(map) });
      const made = vi.spyOn(Relief, 'of');
      chunkOf(painter, { level: 0, x, y: 0 }, [part]);
      const count = made.mock.calls.filter(([{ cols: across }]) => across > 1).length;
      made.mockRestore();
      return count;
    };

    beforeEach(() => {
      painter = new ChunkPainter();
      version = 0;
    });

    it('the land of the chunks beside each other that were painted last', () => {
      expect([0, 1, 3].map(x => madeFor(x === 0 ? plain : null, x))).toEqual([1, 0, 0]);
      expect([4, 5, 1].map(x => madeFor(null, x))).toEqual([1, 0, 1]);
      const answer = answerOf(painter, { kind: 'paint', spot: { level: 0, x: 0, y: 0 }, parts: [DAY] });
      expect(answer.kind === 'chunk' && answer.blocks).toEqual([LEVELS.blockOf({ level: 0, x: 0, y: 0 })]);
    });

    it('it while the rough level is painted, which needs none', () => {
      painter.hear({ kind: 'regions', regions: [{ name: 'veil', filter: { ...FILTERS.remembered, cells: [0, 1, 2] } }] });
      expect(madeFor(plain, 0)).toBe(1);
      const rough = answerOf(painter, { kind: 'paint', spot: { level: ROUGH, x: 0, y: 0 }, parts: [DAY, 'veil'] });
      expect(rough.kind === 'chunk' && rough.blocks).toEqual([LEVELS.blockOf({ level: 0, x: 0, y: 0 })]);
      expect(madeFor(null, 0)).toBe(0);
    });

    it('it for the next map where all that it goes by is the same, whatever changed elsewhere', () => {
      expect(madeFor(plain, 0)).toBe(1);
      expect(madeFor(withTown(180), 0)).toBe(0);
      expect(madeFor(withTown(30), 0)).toBe(1);
      expect(madeFor({ ...withTown(30), keepClear: [cols + 1] }, 0)).toBe(1);
      expect(madeFor({ ...withTown(30), keepClear: [cols + 1], gridLines: true }, 0)).toBe(1);
      expect(madeFor({ ...withTown(30), keepClear: [cols + 1, cols + 190], gridLines: true }, 0)).toBe(0);
    });

    it('none for a map of another width, on which the cells of a filter are others', () => {
      const [wide, narrow] = [cols, cols - 10].map((across): HexMap => ({ ...plain, cols: across, cells: Array(across * rows).fill(0) }));
      const filter: MapFilter = { ...FILTERS.remembered, cells: cells.flatMap((look, cell) => (look === 1 && cell < narrow.cells.length ? [cell] : [])) };
      const veilOn = (own: ChunkPainter) => chunkOf(own, { level: 0, x: 0, y: 0 }, ['veil']);
      const tell = (own: ChunkPainter, map: HexMap) => own.hear({ kind: 'map', version: ++version, map: packed(map) });
      const other = new ChunkPainter();
      for (const own of [painter, other]) own.hear({ kind: 'regions', regions: [{ name: 'veil', filter }] });
      tell(painter, wide);
      veilOn(painter);
      for (const own of [painter, other]) tell(own, narrow);
      expect(differences(veilOn(painter), veilOn(other))).toEqual([]);
    });

    it('it for a map that came in between and was never painted', () => {
      expect(madeFor(plain, 0)).toBe(1);
      painter.hear({ kind: 'map', version: ++version, map: packed(withTown(20)) });
      expect(madeFor(withTown(180), 0)).toBe(0);
      painter.hear({ kind: 'map', version: ++version, map: packed(plain) });
      expect(madeFor(withTown(20), 0)).toBe(1);
    });
  });
});
