import { describe, expect, it } from 'vitest';
import { centerIn } from './hex-layout.js';
import { litScene, scenesOf, wholeBox } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { letterMap } from './testing/letter-map.js';
import { DARK_LAND, MOUNTAIN_LOOKS, climbsOf, plainHostsOf, wildMountains } from './testing/mountain-ways.js';
import { pixelWords } from './testing/picture-compare.js';
import { Bands } from './tile-bands.js';
import { Climbs } from './tile-climb.js';
import { Land } from './tile-land.js';
import { recipeIn } from './tile-library.js';
import { hash } from './tile-noise.js';
import { mapPainter } from './tile-paint.js';

const sceneOf = (rows: readonly string[], side = 24) => scenesOf(letterMap(rows, MOUNTAIN_LOOKS))(side);
const climbsIn = (rows: readonly string[], side?: number) => {
  const scene = sceneOf(rows, side);
  return Climbs.of(scene, Bands.of(scene), DARK_LAND);
};

describe('Climbs', () => {
  it('is none where no cell climbs, whatever the looks of the map could do', () => {
    expect(climbsIn(['mmmmm', 'rrrrr', 'mmmmm'])).not.toBeNull();
    expect(climbsIn(['mmmmm', 'wwwww', 'mmmmm'])).not.toBeNull();
    expect(climbsIn(['mmmmm', 'ggggg', 'rrrrr', 'ggggg'])).toBeNull();
    expect(climbsIn(['mmmmm', 'sssss', 'mmmmm'])).toBeNull();
    expect(climbsIn(['mmmmm', 'rrrrr', 'mmmmm'], 6)).toBeNull();
  });

  it('tells what climbs from what does not at once, and the same of all places as when each is looked at', () => {
    let [taken, lower, free] = [0, 0, 0];
    for (let seed = 200; seed < 206; seed++) {
      const map = wildMountains(seed, 40, 34);
      // Nothing climbs in the west of it.
      const scene = scenesOf({ ...map, cells: Array.from(map.cells, (of, cell) => (cell % 40 < 16 ? 0 : of)) })(seed % 2 ? 24 : 12);
      const climbs = Climbs.of(scene, Bands.of(scene), DARK_LAND)!;
      const { cells, ways, mountains } = climbsOf(scene);
      scene.terrain.forEach((_, cell) => {
        expect(climbs.climbs(cell)).toBe(cells.climbs(cell));
        expect(plainHostsOf(climbs, cell)).toEqual(plainHostsOf(mountains, cell));
      });
      for (let i = 0; i < 1500; i++) {
        const [at, half, most] = [{ x: hash(i, 1, seed) * 44 - 1.5, y: hash(i, 2, seed) * 37 - 1.5 }, 0.3 + hash(i, 3, seed), 10 + 90 * hash(i, 4, seed)];
        expect([climbs.isTaken(at), climbs.covers(at), climbs.isWayAt(at), climbs.orderAt(at), climbs.highestAt(at, half, most)]).toEqual([mountains.isTaken(at), ways.covers(at), ways.isWayAt(at), ways.orderAt(at), mountains.highestAt(at, half, most)]);
        if (climbs.isTaken(at)) taken++;
        else if (climbs.highestAt(at, half, most) < most) lower++;
        else free++;
      }
    }
    expect(Math.min(taken, lower, free)).toBeGreaterThan(300);
  });

  it('has a way, but not a water, where one runs', () => {
    const rows = ['mmmmmmm', 'rrrrrrr', 'mmmmmmm', 'mmmmmmm', 'wwwwwww', 'mmmmmmm'];
    const scene = sceneOf(rows);
    const [climbs, { ways }] = [Climbs.of(scene, Bands.of(scene), DARK_LAND)!, climbsOf(scene)];
    const middleOf = (row: number) => ways.linesIn(row * 7 + 3)[0].stops[12];
    expect([1, 4].map(row => climbs.isWayAt(middleOf(row)))).toEqual([true, false]);
    expect(climbs.isWayAt(centerIn(scene, 2 * 7 + 3))).toBe(false);
  });

  it('takes the rock over a way and the earth below it for that too, but on a bridge neither', () => {
    const cols = 7;
    const [plain, crossed] = [['mmmmmmm', 'mmmmmmm', 'rrrrrrr', 'mmmmmmm', 'mmmmmmm'], ['mmmwmmm', 'mmmwmmm', 'rrrrrrr', 'mmmwmmm', 'mmmwmmm']].map(rows => {
      const scene = sceneOf(rows);
      const [climbs, line] = [Climbs.of(scene, Bands.of(scene), DARK_LAND)!, climbsOf(scene).ways.linesIn(2 * cols + 3).at(-1)!];
      const { x, y, half } = line.stops[12];
      return [-half - 0.6, -half - 0.1, 0, half + 0.08, half + 0.2].map(off => climbs.isByWay({ x, y: y + off }));
    });
    expect(plain).toEqual([true, true, true, true, false]);
    expect(crossed).toEqual([false, false, true, false, false]);
  });

  it('has pictures of the ways and waters that climb in a cell, and none of a flat way', () => {
    const scene = sceneOf(['mmmmmmm', 'rrrrrrr', 'mmmmmmm', 'wwwwwww', 'mmmmmmm', 'sssssss', 'mmmmmmm']);
    const climbs = Climbs.of(scene, Bands.of(scene), DARK_LAND)!;
    expect([1, 3, 5, 2].map(row => climbs.piecesIn(row * 7 + 3, wholeBox(scene)).length > 0)).toEqual([true, true, false, false]);
  });

  it('has fire between mountains that shines as much as on flat land, but not where a mountain stands before it', () => {
    const fire = (color?: string): TerrainLook => {
      const own = recipeIn({ style: 'infernal' }, 'river');
      return { ...own, climb: 'natural', ground: { ...own.ground, ...(color ? { base: color, layers: [] } : {}) } };
    };
    const [land, onBlue] = [fire(), fire('#2020aa')].map(w => new Land(litScene(scenesOf(letterMap(Array.from({ length: 9 }, (_, row) => (row === 4 ? 'gggwwwwwwwww' : 'gggmmmmmmmmm').replace(/^ggg/, row === 4 ? 'www' : 'ggg')), { w, m: 'mountain', g: 'grass' }))(24))));
    const [{ picture, shining }, { picture: other }] = [land, onBlue].map(of => mapPainter(of)(wholeBox(of.scene)));
    const [words, others] = [picture, other].map(pixelWords);
    const isFire = (at: number) => words[at] !== others[at];
    const strengthAt = (at: number) => shining!.data[at * 4 + 3];
    const pixels = [...words.keys()];
    const shareIn = (from: number, to: number) => {
      const there = pixels.filter(at => isFire(at) && at % picture.width >= from * 24 && at % picture.width < to * 24);
      return there.filter(at => strengthAt(at) > 250).length / there.length;
    };
    expect(land.climbs?.climbs(4 * 12 + 6)).toBe(true);
    expect([shareIn(0.5, 2) > 0.7, shareIn(5, 11) > 0.7]).toEqual([true, true]);
    expect(pixels.filter(at => !isFire(at) && strengthAt(at) > 250)).toEqual([]);
  });

  it('tells apart cells that a way runs through otherwise', () => {
    const [road, again, fork] = ['mmmmmm', 'mmmmmm', 'mmrmmm'].map(row => climbsIn(['mmmmmm', 'rrrrrr', row, row])!);
    const keysOf = (climbs: Climbs) => Array.from({ length: 6 }, (_, col) => climbs.keyOf(6 + col));
    expect(keysOf(road)).toEqual(keysOf(again));
    expect(keysOf(fork)).not.toEqual(keysOf(road));
    expect(road.keyOf(7)).not.toBe(road.keyOf(8));
    expect(road.keyOf(1)).toBe('');
  });

  it('tells apart cells that a water runs through otherwise, as where the mountains two cells away are gone', () => {
    const [river, fork, wider] = [['mmmmmm', 'mmmmmm'], ['mmwmmm', 'mmmmmm'], ['mmmmmm', 'gggggg']].map(rows => climbsIn(['mmmmmm', 'mmmmmm', 'wwwwww', ...rows])!);
    const keysOf = (climbs: Climbs) => Array.from({ length: 6 }, (_, col) => climbs.keyOf(2 * 6 + col));
    expect(river.keyOf(13)).not.toBe(river.keyOf(14));
    for (const other of [fork, wider]) expect(keysOf(other)).not.toEqual(keysOf(river));
  });
});
