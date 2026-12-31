import { centerOf, readLook, type TerrainLook } from 'pixel-hexmap';
import { hexScene, paintMap } from 'pixel-hexmap/draw';
import { closerCells, closerWorld } from 'pixel-hexmap/random';
import { describe, expect, it } from 'vitest';
import { hashOf } from '../../../../src/testing/picture-compare';
import { kingdom } from '../kingdom';
import written from '../../maps/kingdom-towns.json';
import { SMALL_COUNTRY } from './near-page';
import { NearWork, type Cells, type NearWorld, type TownThings } from './near-work';
import type { Painting } from './paintings';

const { settings } = SMALL_COUNTRY.near;

/** What a worker says of a world with `paintings` over it: its own cells and those of the world alone on `part`, by their looks. */
const drawn = async (paintings: readonly Painting[]) => {
  const work = new NearWork();
  const world = await work.answer({ kind: 'world', settings, paintings }) as NearWorld;
  const { x, y } = world.towns[0].middle;
  const zero = [Math.round(x), 2 * Math.round(y / 2)] as const;
  const looksOn = async (west: number, north: number, cols: number, rows: number) => {
    const part = { west: zero[0] + west, north: zero[1] + north, cols, rows };
    const made = closerWorld(settings);
    return {
      painted: Array.from(await work.answer({ kind: 'cells', part }) as Cells, look => world.looks[look]),
      made: Array.from(closerCells(made.job(part)).cells, look => made.looks[look]),
    };
  };
  return { work, world, zero, looksOn };
};

describe('Paintings', () => {
  const vine: TerrainLook = { height: 1, liquid: false, ground: { base: '#6b8f3a', layers: [] }, props: [] };
  const painting: Painting = { town: 0, west: -3, north: -2, looks: { a: 'lake', b: vine }, rows: ['.aab', '', 'b..a'], places: { quarters: [[2, 1], null] } };

  it('lays its cells over those of the land, counted from the middle of the town, and leaves all others', async () => {
    const { looksOn } = await drawn([painting]);
    const { painted, made } = await looksOn(-5, -4, 10, 8);
    const lay = new Map<number, TerrainLook>([[2 * 10 + 3, 'lake'], [2 * 10 + 4, 'lake'], [2 * 10 + 5, vine], [4 * 10 + 2, vine], [4 * 10 + 5, 'lake']]);
    expect(painted).toEqual(made.map((look, cell) => lay.get(cell) ?? look));
  });

  it('has the same cells on a part that begins or ends in the middle of it', async () => {
    const { looksOn } = await drawn([painting]);
    const whole = (await looksOn(-5, -4, 10, 8)).painted;
    for (const [left, top, cols, rows] of [[4, 2, 6, 6], [0, 0, 5, 4], [4, 4, 1, 2]]) {
      expect((await looksOn(left - 5, top - 4, cols, rows)).painted).toEqual(Array.from({ length: cols * rows }, (_, i) => whole[(top + Math.floor(i / cols)) * 10 + left + i % cols]));
    }
  });

  it('says where the things of a town are now, and leaves those that it says nothing of', async () => {
    const { work, world, zero } = await drawn([painting]);
    const [now, before] = await Promise.all([work, (await drawn([])).work].map(one => one.answer({ kind: 'town', place: 0 }))) as TownThings[];
    expect(now.quarters).toEqual([centerOf(world, (zero[1] + 1) * world.cols + zero[0] + 2), null]);
    expect([now.grounds, now.buildings]).toEqual([before.grounds, before.buildings]);
  });
});

/** The land that the towns of the kingdom are painted on, as it was when somebody looked at them: a town with another number here has to be looked at again, at the edge of its painting and where that leaves cells open. */
const LAND: Readonly<Record<string, string>> = {
  'The Capital': '15dfe6f0',
  Silverflow: 'd1a2f15b',
  'Ironguard Castle': 'e236877a',
  Goldear: '77f4d619',
  Ravenbeak: '5bbc2e3d',
  'Whisper Manor': 'dc437557',
  Sunset: '2409a97a',
  'Redglow Manor': 'd3ef4957',
  'Saxen Castle': '597282cb',
  Stonewatch: 'd8327b71',
  Lonebrook: 'fd95c0e2',
};

describe('the painted towns of the kingdom', () => {
  it('lie on the land that they were painted for', async () => {
    const { near: { settings: country, paintings = [], places } } = await kingdom();
    const world = closerWorld(country);
    const all = paintings.map(({ town, west, north, rows }) => {
      const { x, y } = world.towns[town].middle;
      return { town, rows, west: Math.round(x) + west, north: 2 * Math.round(y / 2) + north };
    });
    const painted = new Set(all.flatMap(({ rows, west, north }) => rows.flatMap((row, j) => [...row].flatMap((letter, i) => (letter === '.' ? [] : `${west + i} ${north + j}`)))));
    const lands = all.map(({ town, rows, west, north }) => {
      const part = { west: west - 1, north: north - 2, cols: Math.max(...rows.map(row => row.length)) + 2, rows: rows.length + 4 };
      const open = Array.from(closerCells(world.job(part)).cells, (look, i) => (painted.has(`${part.west + i % part.cols} ${part.north + Math.floor(i / part.cols)}`) ? '' : JSON.stringify(world.looks[look])));
      return [places.find(place => place.town === town)!.name.en, hashOf(new TextEncoder().encode(open.join('\n')))] as const;
    });
    expect(Object.fromEntries(lands)).toEqual(LAND);
  });

  it('have looks without a mistake, each of which can be drawn', async () => {
    for (const { looks } of written) for (const look of Object.values(looks)) expect(readLook(look).problems, JSON.stringify(look)).toEqual([]);
    const { near: { paintings = [] } } = await kingdom();
    const looks = paintings.flatMap(painting => Object.values(painting.looks));
    const scene = hexScene({ cols: 20, rows: Math.ceil(looks.length / 20), cells: Array.from({ length: Math.ceil(looks.length / 20) * 20 }, (_, i) => i % looks.length), looks, style: 'medieval' });
    expect(paintMap(scene).width).toBeGreaterThan(20 * 24);
  });

  it('say where all is that has a name', async () => {
    const { near: { paintings = [], places } } = await kingdom();
    for (const { town, looks, rows, places: spots = {}, north } of paintings) {
      const place = places.find(one => one.town === town)!;
      expect(Math.abs(north % 2), place.name.en).toBe(0);
      expect(new Set(rows.join('').replaceAll('.', '')), place.name.en).toEqual(new Set(Object.keys(looks)));
      for (const kind of ['quarters', 'grounds', 'buildings'] as const) for (const [i, thing] of (place[kind] ?? []).entries()) if (thing.name) expect(spots[kind]?.[i], `${place.name.en}: ${thing.name.en}`).toBeTruthy();
    }
  });
});
