import { hexScene } from 'pixel-hexmap/draw';
import { CLIMATES, DEFAULT_BIOMES, LANDS, randomMap, type ClimateName } from 'pixel-hexmap/random';
import { describe, expect, it } from 'vitest';
import { FIRST_RANDOM, codeOf, freshSeed, randomMapOf, type RandomSettings } from './random-map';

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

it('gives seeds that are short and seldom the same', () => {
  const seeds = Array.from({ length: 50 }, freshSeed);
  for (const seed of seeds) expect(seed).toMatch(/^[a-z2-9]{4}$/);
  expect(new Set(seeds).size).toBeGreaterThan(45);
});
