import { describe, expect, it } from 'vitest';
import { drawnCentre } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { TerrainTile } from './terrain-tile.js';
import { Land } from './tile-land.js';
import { readTileRecipe } from './tile-recipe.js';
import { hexScene } from './tile-scene.js';
import { letterMap, numberOf, seenAs, type At, type Seen } from './testing/letter-map.js';
import { changedBetween, differencesOutside, wholePicture } from './testing/picture-compare.js';

/** A palace as wide as a cell, so few of them that most cells have none by their even spread. */
const PALACE = readTileRecipe({ ground: { base: '#806040' }, land: 'around', props: [{ amount: 1, shapes: [{ kind: 'rect', w: 24, h: 22, color: '#c04040' }] }] }).recipe!;
const TILES: Readonly<Record<string, TerrainTile>> = { g: { kind: 'grass' }, w: { kind: 'sea' }, p: PALACE };
const COLS = 12;

const landOf = (rows: readonly string[], places: readonly At[] = [], sight: Seen | null = null) => new Land(hexScene(seenAs(letterMap(rows, TILES, places), sight)));
/** Grass with a palace in every third cell of every other row. */
const apart = Array.from({ length: COLS }, (_, r) => Array.from({ length: COLS }, (_, c) => (r % 2 === 1 && c % 3 === 1 ? 'p' : 'g')).join(''));
const cellsOf = (rows: readonly string[]): At[] => rows.flatMap((row, r) => [...row].flatMap((letter, c): At[] => (letter === 'p' ? [[c, r]] : [])));
const standingAt = (land: Land, at: At) => land.propsOf(numberOf(land.scene.cols, at));

describe('what stands on a piece of land', () => {
  it('is at least one thing where it is a single cell', () => {
    const land = landOf(apart);
    expect(cellsOf(apart).map(cell => standingAt(land, cell).length)).toEqual(cellsOf(apart).map(() => 1));
  });

  it('is above a marker there', () => {
    const cells = cellsOf(apart);
    const land = landOf(apart, cells);
    for (const cell of cells) {
      const [{ x, foot }, ...others] = standingAt(land, cell);
      expect(others).toEqual([]);
      expect(x).toBe(drawnCentre(...cell).x);
      expect(foot).toBeLessThan(drawnCentre(...cell).y - 0.1);
      expect(foot).toBeGreaterThan(drawnCentre(...cell).y - 0.25);
    }
  });

  it('is under the marker where it has no land to stand on above it', () => {
    const land = landOf(['wwwww', 'ggpgg', 'ggggg'], [[2, 1]]);
    expect(standingAt(land, [2, 1]).map(({ x, foot }) => [x, foot > drawnCentre(2, 1).y])).toEqual([[drawnCentre(2, 1).x, true]]);
  });

  it('is one thing in the first cell where a piece would be bare all over, and tells nothing of the cells never seen', () => {
    const rows = ['ggggggg', 'gpppppg', 'ggggggg'];
    const places: At[] = [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]];
    const land = landOf(rows, places);
    expect(places.map(cell => standingAt(land, cell).length)).toEqual([1, 0, 0, 0, 0]);
    const inSight = new Map(Array.from({ length: 21 }, (_, at): [number, number] => [at, 0]).filter(([at]) => at !== 8));
    const partly = landOf(rows, places, inSight);
    expect(partly.scene.terrain[8]).toBe(UNSEEN);
    expect(places.slice(1).map(cell => standingAt(partly, cell).length)).toEqual([1, 0, 0, 0]);
  });

  it('is repainted where a cell beside it or a marker changes it', () => {
    const places = cellsOf(apart).filter((_, i) => i % 2 === 0);
    const before = landOf(apart, places);
    const picture = wholePicture(before);
    const changes: Land[] = cellsOf(apart).flatMap(([col, row], i) => {
      const side = i % 3 === 0 ? 'w' : 'p';
      const rows = apart.map((line, r) => (r === row ? line.slice(0, col + 1) + side + line.slice(col + 2) : line));
      return [landOf(rows, places), landOf(apart, places.some(([c, r]) => c === col && r === row) ? places.filter(([c, r]) => c !== col || r !== row) : [...places, [col, row]])];
    });
    for (const next of changes) expect(differencesOutside(changedBetween(before, next)!, picture, wholePicture(next)).outside).toEqual([]);
  });
});
