import { describe, expect, it } from 'vitest';
import { neighborsOf } from '../hex-layout.js';
import { hexScene } from '../hex-scene.js';
import { hash } from '../tile-noise.js';
import { CLIMATES, DEFAULT_BIOMES, LANDS, randomMap, type Biome, type RandomMap, type RandomMapSettings } from './index.js';

const SEEDS = Array.from({ length: 12 }, (_, seed) => seed);
/** All that differs from one kind of map to another, each with a few seeds. */
const VARIED: readonly RandomMapSettings[] = LANDS.flatMap(land => Object.values(CLIMATES).flatMap((climate, i) => [
  { ...climate, land, seed: i }, { ...climate, land, seed: i, cols: 31, rows: 34, towns: 9, rivers: 9 },
]));

const lookAt = ({ map }: RandomMap, cell: number) => map.looks[map.cells[cell]];
const cellsOf = ({ map }: RandomMap, ...looks: readonly string[]) => map.cells.flatMap((look, cell) => (looks.includes(map.looks[look] as string) ? [cell] : []));
const isAtEdge = ({ map: { cols, rows } }: RandomMap, cell: number) => cell % cols === 0 || cell % cols === cols - 1 || cell < cols || cell >= cols * (rows - 1);
/** Whether each cell of `way` lies beside the one before. */
const hasNoGap = ({ map }: RandomMap, way: readonly number[]) => way.every((cell, i) => i === 0 || neighborsOf(map, way[i - 1]).includes(cell));

/** The cells of the pieces of land of `made`, lakes and all. */
function islandsOf(made: RandomMap): number[][] {
  const sea = new Set(cellsOf(made, 'sea'));
  const found = new Set<number>();
  return made.map.cells.flatMap((_, start) => {
    if (sea.has(start) || found.has(start)) return [];
    const island = [start];
    found.add(start);
    for (const cell of island) {
      for (const beside of neighborsOf(made.map, cell)) {
        if (sea.has(beside) || found.has(beside)) continue;
        found.add(beside);
        island.push(beside);
      }
    }
    return [island];
  });
}

describe('randomMap', () => {
  it('is the same for the same settings, today as when this was written', () => {
    const made = VARIED.map(randomMap);
    expect(VARIED.map(randomMap)).toEqual(made);
    const numbers = made.flatMap(({ map, towns, rivers, roads }) => [...map.cells, ...towns, ...rivers.flat(), ...roads.flat()]);
    expect(numbers.reduce((sum, number) => hash(number, 1, sum) * 4294967296, 0).toString(16)).toBe('93f6ec58');
  });

  it('is another for another seed, and takes text and numbers alike', () => {
    expect(randomMap({ seed: '5' })).toEqual(randomMap({ seed: 5 }));
    expect(randomMap()).toEqual(randomMap({ seed: 0, cols: 40, rows: 25, land: 'island', biomes: DEFAULT_BIOMES }));
    const seeds = [0, 1, -1, 0.5, 1e300, '', 'a', 'b', 'ab', 'ba', '島', '😀'];
    expect(new Set(seeds.map(seed => randomMap({ seed }).map.cells.join())).size).toBe(seeds.length);
  });

  it.each([['island', 0.5], ['archipelago', 0.36], ['continent', 0.72], ['inland', 1]] as const)('has as much land as belongs to %s', (land, share) => {
    for (const seed of SEEDS) {
      const made = randomMap({ land, seed, rivers: 0 });
      // Sea shut in by land is a lake, and so are hollows, at most a twentieth of the land.
      const [sea, lakes] = [cellsOf(made, 'sea').length / 1000, cellsOf(made, 'lake').length / 1000];
      expect(1 - sea).toBeGreaterThanOrEqual(share - 0.001);
      expect(1 - sea - lakes).toBeLessThanOrEqual(share + 0.001);
      expect(1 - sea - lakes).toBeGreaterThan(share * 0.95);
    }
  });

  it('keeps an island off the edge of the map', () => {
    for (const seed of SEEDS) {
      const made = randomMap({ seed, rows: 12 });
      expect(made.map.cells.filter((_, cell) => isAtEdge(made, cell) && lookAt(made, cell) !== 'sea')).toEqual([]);
    }
  });

  it('has at least two islands of six cells in an archipelago of 40 cells or more, however long it is', () => {
    const sizes = [[40, 25], [31, 34], [8, 5], [5, 8], [7, 6], [6, 7], [10, 4], [4, 10], [14, 3], [3, 14], [20, 2], [2, 20], [40, 1], [1, 40], [9, 9], [60, 5]];
    for (const [cols, rows] of sizes) {
      for (const seed of SEEDS) {
        const islands = islandsOf(randomMap({ cols, rows, seed, land: 'archipelago' }));
        expect(islands.filter(island => island.length >= 6).length, `${cols} × ${rows}, seed ${seed}`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('has rivers that run from cell to cell, never in a circle, into the sea, a lake or off the map', () => {
    let count = 0;
    for (const settings of VARIED) {
      const made = randomMap(settings);
      const water = new Set(cellsOf(made, 'river', 'lake', 'road'));
      const [sea, lakes] = [new Set(cellsOf(made, 'sea')), new Set(cellsOf(made, 'lake'))];
      for (const river of made.rivers) {
        count++;
        const mouth = river[river.length - 1];
        expect(river.length).toBeGreaterThanOrEqual(3);
        expect(new Set(river).size).toBe(river.length);
        expect(hasNoGap(made, river)).toBe(true);
        expect(river.filter(cell => !water.has(cell))).toEqual([]);
        expect(isAtEdge(made, mouth) || neighborsOf(made.map, mouth).some(cell => sea.has(cell) || lakes.has(cell))).toBe(true);
      }
      expect(new Set(made.rivers.map(([spring]) => spring)).size).toBe(made.rivers.length);
      expect(cellsOf(made, 'river').filter(cell => !made.rivers.some(river => river.includes(cell)))).toEqual([]);
    }
    expect(count).toBeGreaterThan(150);
  });

  it('has roads from one town to another over land, which join all towns that land joins', () => {
    let count = 0;
    for (const settings of VARIED) {
      const made = randomMap(settings);
      const water = new Set(cellsOf(made, 'sea', 'lake'));
      for (const road of made.roads) {
        count++;
        expect(made.towns.filter(town => town === road[0] || town === road[road.length - 1])).toHaveLength(2);
        expect(hasNoGap(made, road)).toBe(true);
        expect(road.filter(cell => water.has(cell))).toEqual([]);
        expect(road.slice(1, -1).filter(cell => lookAt(made, cell) !== 'road')).toEqual([]);
      }
      // As many roads as a tree of the towns of each piece of land that only sea and lakes cut.
      const isOpen = (cell: number) => !water.has(cell);
      const pieces = new Map<number, number>();
      for (const start of made.towns) {
        if (pieces.has(start)) continue;
        const piece = [start];
        pieces.set(start, start);
        for (const cell of piece) for (const beside of neighborsOf(made.map, cell)) {
          if (!isOpen(beside) || pieces.has(beside)) continue;
          pieces.set(beside, start);
          piece.push(beside);
        }
      }
      expect(made.roads).toHaveLength(made.towns.length - new Set(made.towns.map(town => pieces.get(town))).size);
    }
    expect(count).toBeGreaterThan(150);
  });

  it('has a house beside every town, where fields would take all there is around it too', () => {
    for (const seed of ['k20', 'k22', 'k38']) {
      const made = randomMap({ cols: 100, rows: 100, land: 'continent', towns: 12, seed });
      const houses = new Set(cellsOf(made, 'town'));
      for (const town of made.towns) expect(neighborsOf(made.map, town).some(cell => houses.has(cell)), `town ${town} of ${seed}`).toBe(true);
    }
  });

  it('takes any size', () => {
    for (const land of LANDS) {
      for (const [cols, rows] of [[1, 1], [1, 2], [2, 1], [1, 9], [9, 1], [2, 2], [3, 3], [4, 4], [5, 5], [8, 6], [5, 40], [40, 5], [60, 40]]) {
        const { map, towns } = randomMap({ cols, rows, land });
        expect(map.cells).toHaveLength(cols * rows);
        expect(towns.length).toBeGreaterThan(0);
        expect(() => hexScene(map)).not.toThrow();
      }
    }
  });

  it('has as many towns and rivers as asked for where they fit', () => {
    const bare = randomMap({ towns: 0, rivers: 0 });
    expect([bare.towns, bare.rivers, bare.roads]).toEqual([[], [], []]);
    expect(cellsOf(bare, 'river', 'road', 'town', 'structure', 'farmland')).toEqual([]);

    const some = randomMap({ towns: 5, rivers: 4, land: 'inland' });
    expect([some.towns.length, some.rivers.length]).toEqual([5, 4]);
    expect(cellsOf(some, 'structure')).toEqual([...some.towns].sort((a, b) => a - b));

    const full = randomMap({ towns: 5000, rivers: 5000 });
    expect(full.towns.length).toBeGreaterThan(20);
    expect(full.towns.length).toBeLessThan(200);
    expect(full.rivers.length).toBeGreaterThan(5);
  });

  it('gives each cell of land the first of the biomes that suits it, by its place among them', () => {
    const vineyard = { height: 4, liquid: false, ground: { base: '#9a8a55', layers: [] }, props: [] };
    const biomes: readonly Biome[] = [
      { look: 'beach', coast: true },
      { look: vineyard, height: [0.5, 1] },
      { look: { kind: 'forest', density: 'dense' }, moisture: [0.5, 1] },
      { look: 'forest' },
    ];
    for (const seed of SEEDS) {
      const { map } = randomMap({ seed, biomes, towns: 0, rivers: 0 });
      expect(map.looks.slice(0, biomes.length)).toEqual(biomes.map(({ look }) => look));
      const sea = map.looks.indexOf('sea');
      const count = [0, 0, 0, 0];
      map.cells.forEach((of, cell) => {
        if (of >= biomes.length) return;
        count[of]++;
        expect(of === 0).toBe(neighborsOf(map, cell).some(beside => map.cells[beside] === sea));
      });
      expect(Math.min(...count), count.join()).toBeGreaterThan(20);
      expect(() => hexScene(map)).not.toThrow();
    }
  });

  it.each([0, 0.1, 0.3, 0.5, 0.8, 1])('has half of the land under a setting of %f', middle => {
    for (const [setting, key] of [['temperature', 'temperature'], ['moisture', 'moisture'], ['mountains', 'height']] as const) {
      const biomes: readonly Biome[] = [{ look: 'snow', [key]: [0, middle] }, { look: 'grass' }];
      const { map } = randomMap({ land: 'inland', [setting]: middle, biomes, towns: 0, rivers: 0 });
      const land = map.cells.filter(cell => cell < 2);
      const share = land.filter(cell => cell === 0).length / land.length;
      // All of it is at 0 or under 1 at the ends; lakes, which are low, take a little of the rest.
      if (middle === 0 || middle === 1) expect(share).toBe(1);
      else expect(Math.abs(share - 0.5)).toBeLessThan(0.04);
    }
  });

  it.each([['desert', 'desert'], ['tropical', 'forest'], ['swampy', 'swamp']] as const)('has no snow in the %s climate, and more %s than anything else but beaches', (climate, most) => {
    for (const land of LANDS) {
      const counts = new Map<unknown, number>();
      for (const seed of SEEDS) {
        const made = randomMap({ ...CLIMATES[climate], land, seed, towns: 0, rivers: 0 });
        expect(cellsOf(made, 'snow')).toEqual([]);
        for (const { look } of DEFAULT_BIOMES) if (look !== 'beach') counts.set(look, (counts.get(look) ?? 0) + cellsOf(made, look as string).length);
      }
      expect([...counts].reduce((best, count) => (count[1] > best[1] ? count : best))[0], land).toBe(most);
    }
  });

  it.each([0, 1])('gives all land the value %i where a setting is that', value => {
    const range = [value, value] as const;
    const biomes: readonly Biome[] = [{ look: 'forest', temperature: range, moisture: range, height: range }, { look: 'void' }];
    for (const land of LANDS) {
      const { map } = randomMap({ land, temperature: value, moisture: value, mountains: value, biomes });
      expect(map.cells.includes(0)).toBe(true);
      expect(map.cells.includes(1)).toBe(false);
    }
  });

  it('is colder in the north', () => {
    const colds = SEEDS.map(seed => cellsOf(randomMap({ seed, land: 'inland' }), 'snow'));
    expect(colds.flat().filter(cell => cell < 500).length).toBeGreaterThan(colds.flat().length * 0.75);
  });

  it.each<[string, object, string]>([
    ['no columns', { cols: 0 }, '`cols` is 0; it takes a whole number from 1.'],
    ['rows that are no number', { rows: NaN }, '`rows` is NaN; it takes a whole number from 1.'],
    ['half a town', { towns: 1.5 }, '`towns` is 1.5; it takes a whole number from 0.'],
    ['fewer rivers than none', { rivers: -1 }, '`rivers` is -1; it takes a whole number from 0.'],
    ['a seed that is no number', { seed: NaN }, '`seed` is NaN; it takes text or a number.'],
    ['a seed that is neither text nor a number', { seed: null }, '`seed` is null; it takes text or a number.'],
    ['a land that does not exist', { land: 'toString' }, '`land` is "toString"; it takes one of island, archipelago, continent, inland.'],
    ['a temperature that is no number', { temperature: NaN }, '`temperature` is NaN; it takes a number from 0 to 1.'],
    ['a moisture as text', { moisture: '0.5' }, '`moisture` is 0.5; it takes a number from 0 to 1.'],
    ['mountains over 1', { mountains: 1.1 }, '`mountains` is 1.1; it takes a number from 0 to 1.'],
    ['no biomes', { biomes: [] }, '`biomes` is empty; it takes at least one, for all land.'],
    ['a range the wrong way round', { biomes: [{ look: 'snow', height: [1, 0] }, { look: 'grass' }] }, '`biomes[0].height` is [1,0]; it takes two numbers from 0 to 1, the lower one first.'],
    ['a range of one number', { biomes: [{ look: 'snow', moisture: 0.5 }, { look: 'grass' }] }, '`biomes[0].moisture` is 0.5; it takes two numbers from 0 to 1, the lower one first.'],
    ['a last biome that does not suit all', { biomes: [{ look: 'snow', coast: true, height: [0, 1] }] }, 'The last of the `biomes` has `height` and `coast`; it takes only a `look`, for the land that none of the others suits.'],
  ])('says what is wrong with %s', (_what, settings, message) => {
    expect(() => randomMap(settings)).toThrow(message);
  });
});
