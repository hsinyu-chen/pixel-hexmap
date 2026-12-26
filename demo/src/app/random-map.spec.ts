import { hexScene } from 'pixel-hexmap/draw';
import { CLIMATES, DEFAULT_BIOMES, LANDS, randomMap, type ClimateName } from 'pixel-hexmap/random';
import { describe, expect, it } from 'vitest';
import { FIRST_RANDOM, MAP_SIZES, codeOf, freshSeed, randomMapOf, readRandom, resized, type RandomSettings } from './random-map';

const SOME: RandomSettings = { ...FIRST_RANDOM, seed: 'k7f3' };
const CLIMATE_NAMES = Object.keys(CLIMATES) as ClimateName[];
const VARIED: readonly RandomSettings[] = LANDS.flatMap(land => CLIMATE_NAMES.map((climate, i) => ({ ...SOME, land, climate, ...CLIMATES[climate], towns: i * 2, seed: `${land}${i}` })));

describe('randomMapOf', () => {
  it('can be drawn, and is walked from the first town, or from land where there is none', () => {
    for (const settings of [...VARIED, { ...SOME, temperature: 0, moisture: 0, mountains: 0 }, { ...SOME, temperature: 1, moisture: 1, mountains: 1 }]) {
      const map = randomMapOf(settings);
      expect(() => hexScene(map)).not.toThrow();
      expect(map.walked).toHaveLength(1);
      const look = map.looks[map.cells[map.walked![0]]];
      if (settings.towns > 0) expect(look).toBe('structure');
      else expect(DEFAULT_BIOMES.map(biome => biome.look)).toContain(look);
    }
  });
});

describe('codeOf', () => {
  /** The map that `code` makes, as whoever copies it gets it. */
  const run = (code: string) => new Function('randomMap', 'CLIMATES', `${code.replace(/^import [^;]*;/, '')}\nreturn map;`)(randomMap, CLIMATES) as ReturnType<typeof randomMap>['map'];

  it.each([
    ...VARIED,
    { ...SOME, climate: 'own', temperature: 0.35, seed: `it's \\ 島 "\${1}` } as const,
  ])('makes the map there is: $land, $climate, $seed', settings => {
    const { cols, rows, cells, looks } = randomMapOf(settings);
    expect(run(codeOf(settings))).toEqual({ cols, rows, cells, looks });
  });

  it('names the climate, or its numbers where those are of one\'s own', () => {
    expect(codeOf(SOME)).toContain('...CLIMATES.temperate,');
    const own = codeOf({ ...SOME, climate: 'own' });
    expect(own).not.toContain('CLIMATES');
    expect(own).toContain('temperature: 0.55,');
  });
});

it('has as many towns for the room of another size, and the same again on the way back', () => {
  const large = { ...SOME, ...resized(SOME, '300 × 300') };
  expect(large).toEqual({ ...SOME, size: '300 × 300', towns: 30 });
  expect({ ...large, ...resized(large, '36 × 22') }).toEqual(SOME);
  expect(codeOf(large)).toContain('cols: 300, rows: 300,');
});

describe('readRandom', () => {
  it('reads the settings there are, and calls numbers of no climate one of one\'s own', () => {
    for (const settings of VARIED) expect(readRandom(JSON.parse(JSON.stringify(settings)))).toEqual(settings);
    expect(readRandom({ ...SOME, moisture: 0.1 })).toEqual({ ...SOME, climate: 'own', moisture: 0.1 });
  });

  it.each<[string, unknown]>([
    ['nothing', null], ['a size there is not', { ...SOME, size: '9000 × 9000' }], ['a land there is not', { ...SOME, land: 'toString' }], ['too many towns', { ...SOME, towns: MAP_SIZES[SOME.size].mostTowns + 1 }],
    ['half a town', { ...SOME, towns: 1.5 }], ['too warm', { ...SOME, temperature: 2 }], ['a word for a number', { ...SOME, mountains: '1' }], ['a very long seed', { ...SOME, seed: 'x'.repeat(99) }],
  ])('gives null for %s', (_what, raw) => expect(readRandom(raw)).toBeNull());
});

it('gives seeds that are short and seldom the same', () => {
  const seeds = Array.from({ length: 50 }, freshSeed);
  for (const seed of seeds) expect(seed).toMatch(/^[a-z2-9]{4}$/);
  expect(new Set(seeds).size).toBeGreaterThan(45);
});
