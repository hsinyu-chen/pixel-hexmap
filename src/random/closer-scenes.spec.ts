import { describe, expect, it } from 'vitest';
import { QUARTER_KINDS, type QuarterKind } from '../quarter-kinds.js';
import { SMALL_ONES } from './closer-groups.js';
import { isBuilding, type Slot } from './closer-looks.js';
import { QUARTER_PLANS } from './closer-quarters.js';
import { SCENES, TURNS, cellsOf, type Scene, type SceneCell } from './closer-scenes.js';

const ALL = Object.entries(SCENES).flatMap(([kind, sizes]) => Object.entries(sizes).flatMap(([size, scenes]: [string, readonly Scene[]]) => scenes.map((scene, i) => [`${kind}, ${size}, ${i + 1}`, kind as QuarterKind, size, scene] as const)));
/** What there are some of in one place, so that the main one is not alone. */
const MANY: readonly Slot[] = ['market', 'warehouse', 'factory', 'inn', 'manor'];

describe('SCENES', () => {
  it('has large and small groups for each kind of quarter but for those that are homes, fields or ruins, no two the same', () => {
    expect(QUARTER_KINDS.filter(kind => !SCENES[kind]).sort()).toEqual(['farms', 'ordinary', 'poor', 'ruined']);
    for (const [kind, { large, small }] of Object.entries(SCENES)) {
      expect(large.length, kind).toBeGreaterThanOrEqual(2);
      expect(small.length, kind).toBe(SMALL_ONES);
    }
    const seen = ALL.map(([, , , { rows }]) => rows.join(' '));
    expect(new Set(seen).size).toBe(seen.length);
  });

  it.each(ALL)('has a hexagon with one main building that one can walk to from its one door: %s', (_name, kind, size, scene) => {
    const { rows } = scene;
    expect(size === 'small' ? [7] : [9, 11]).toContain(rows.length);
    expect(rows.map(row => row.length)).toEqual(rows.map((_, i) => rows.length - Math.abs(i - (rows.length - 1) / 2)));
    for (const turn of TURNS) {
      const cells = cellsOf(scene, turn);
      const beside = ({ down, half }: SceneCell) => cells.filter(other => Math.abs(other.down - down) + Math.abs(other.half - half) === 2 && Math.abs(other.down - down) < 2);
      const [[main, ...mains], [door, ...doors]] = [cells.filter(({ isMain }) => isMain), cells.filter(({ isDoor }) => isDoor)];
      expect([mains, doors]).toEqual([[], []]);
      expect(beside(door).length).toBeLessThan(5);
      const reached = new Set([door]);
      for (const cell of reached) for (const next of beside(cell)) if (!isBuilding(next.slot) && next.slot !== 'wall' && next.slot !== 'lake') reached.add(next);
      expect(beside(main).some(cell => reached.has(cell))).toBe(true);
      for (const wall of cells.filter(({ slot }) => slot === 'wall')) expect(beside(wall).filter(({ slot }) => slot === 'wall' || slot === 'gate')).toHaveLength(2);
      const { landmarks, among, between } = QUARTER_PLANS[kind];
      expect([...landmarks.map(({ building }) => building), ...among.map(({ slot }) => slot), ...between.map(({ slot }) => slot)]).toContain(main.slot);
      if (!MANY.includes(main.slot)) expect(cells.filter(({ slot }) => slot === main.slot)).toEqual([main]);
    }
  });

  it('lies in four ways, each with the same cells turned over', () => {
    for (const [name, , , scene] of ALL) {
      const ways = TURNS.map(turn => cellsOf(scene, turn).map(({ down, half }) => [down + 0, half + 0]));
      expect(ways[3], name).toEqual(ways[0].map(([down, half]) => [0 - down, 0 - half]));
      expect(ways[1], name).toEqual(ways[0].map(([down, half]) => [down, 0 - half]));
      expect(ways[2], name).toEqual(ways[0].map(([down, half]) => [0 - down, half]));
    }
  });
});
