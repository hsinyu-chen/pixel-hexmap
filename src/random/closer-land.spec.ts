import { describe, expect, it } from 'vitest';
import { hexScene } from '../hex-scene.js';
import type { HexMap } from '../hex-map.js';
import type { TerrainLook } from '../looks.js';
import { STYLE_IDS } from '../styles.js';
import { drawn, kindIn } from '../testing/closer-parts.js';
import { hash } from '../tile-noise.js';
import { terrainUnderBridges } from './closer-land.js';

const LOOKS = { g: 'grass', f: 'farmland', s: 'sea', l: 'lake', r: 'river', t: 'town', '=': 'road', B: 'bridge' } as const;

describe('terrainUnderBridges', () => {
  /** What water `cells` have where `map` has bridges, `-` for none. */
  const waterIn = (map: HexMap, cells: readonly number[]) => Array.from(map.cells, (_, cell) => cell).filter(cell => kindIn(map, cell) === 'bridge')
    .map(cell => ['sea', 'lake'].find(kind => kind === kindIn({ ...map, cells }, cell)) ?? '-').join(' ');

  it('has water under the bridges that have it in the picture of the map', () => {
    const map = drawn(`
      g g g g s s g g g
      g g g s s g g l g
      g t B B B = = B =
      g s s s s g g l g
      g g g s g g g g g
      g = B B B = g r g
      g g g s g g = B =
      g g g s g g s s s`, LOOKS);

    expect(waterIn(map, terrainUnderBridges(map))).toBe('- sea sea lake sea sea - sea');
    for (const style of STYLE_IDS) expect(waterIn(map, Array.from(hexScene({ ...map, style }).ground)), style).toBe(waterIn(map, terrainUnderBridges(map)));
  });

  it.each<[string, TerrainLook, string, string]>([
    ['a town by ruins, which has the land beside them', 'ruins', `
      x x g g s s
      x g g s s g
      x t B B B =
      x s s s s g`, '- sea sea'],
    ['land of one kind with more and with less on it', { kind: 'grass', density: 'dense' }, `
      g g x g s s
      g g x s s g
      g t B B B =
      g s s s s g`, '- sea sea'],
    ['a town on ground of its own', { kind: 'town', land: 'own' }, `
      g g g g s s
      g g g s s g
      g x B B B =
      g s s s s g`, '- sea sea'],
    ['land of three kinds with one cell of each', 'forest', `
      g g x g s s
      g x f s s g
      g t B B B =
      g s s s s g`, '- sea sea'],
  ])('has it so beside %s', (_, look, rows, water) => {
    const map = drawn(rows, { ...LOOKS, x: look });
    expect([Array.from(hexScene(map).ground), terrainUnderBridges(map)].map(cells => waterIn(map, cells))).toEqual([water, water]);
  });

  it('has it so with looks in any order, in every style', () => {
    const kinds: readonly TerrainLook[] = ['bridge', 'river', 'sea', 'lake', 'road', 'town', 'wall', 'gate', 'city', 'ruins', 'grass', 'plain', { kind: 'forest', density: 'dense' }, 'forest', { kind: 'hills', tone: 'dark' }];
    const [cols, rows] = [9, 8];
    for (let seed = 0; seed < 700; seed++) {
      const looks = kinds.map((look, i) => ({ look, at: hash(seed, i, 1) })).sort((a, b) => a.at - b.at).map(({ look }) => look);
      const [bridge, ...three] = (['bridge', 'river', seed % 2 === 0 ? 'sea' : 'lake', 'grass'] as const).map(kind => looks.indexOf(kind));
      const cells = Array.from({ length: cols * rows }, (_, cell) => (hash(cell, seed, 2) < 0.25 ? bridge : hash(cell, seed, 3) < 0.7 ? three[Math.floor(hash(cell, seed, 4) * 3)] : Math.floor(hash(cell, seed, 5) * looks.length)));
      const map: HexMap = { cols, rows, looks, cells, style: STYLE_IDS[seed % STYLE_IDS.length] };
      expect(waterIn(map, terrainUnderBridges(map)), `${seed}`).toBe(waterIn(map, Array.from(hexScene(map).ground)));
    }
  });
});
