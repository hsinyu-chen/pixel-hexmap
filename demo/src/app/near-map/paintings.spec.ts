import { readLook } from 'pixel-hexmap';
import { hexScene, paintMap } from 'pixel-hexmap/draw';
import { closerCells, closerWorld } from 'pixel-hexmap/random';
import { describe, expect, it } from 'vitest';
import { hashOf } from '../../../../src/testing/picture-compare';
import { kingdom } from '../kingdom';
import written from '../../maps/kingdom-towns.json';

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

/** The kingdom, and each of its towns with a painting. */
const painted = async () => {
  const { near: { settings, places } } = await kingdom();
  const towns = settings.towns!.flatMap(({ painting }, town) => (painting ? [{ town, painting, place: places.find(one => one.town === town)! }] : []));
  return { settings, towns };
};

describe('the painted towns of the kingdom', () => {
  it('are as they are painted, on the land that they were painted for', async () => {
    const { settings, towns } = await painted();
    const world = closerWorld(settings);
    const all = towns.map(({ town, painting: { looks, rows, west, north }, place }) => {
      const { x, y } = world.towns[town].middle;
      return { name: place.name.en, looks, rows, west: Math.round(x) + west, north: 2 * Math.round(y / 2) + north };
    });
    const keyOf = (look: unknown) => JSON.stringify(readLook(look).look);
    const letters = new Map(all.flatMap(({ looks, rows, west, north }) => rows.flatMap((row, j) => [...row].flatMap((letter, i) => (letter === '.' ? [] : [[`${west + i} ${north + j}`, keyOf(looks[letter])] as const])))));
    const lands = all.map(({ name, rows, west, north }) => {
      const part = { west: west - 1, north: north - 2, cols: Math.max(...rows.map(row => row.length)) + 2, rows: rows.length + 4 };
      const cells = Array.from(closerCells(world.job(part)).cells, (look, i) => ({ look: world.looks[look], letter: letters.get(`${part.west + i % part.cols} ${part.north + Math.floor(i / part.cols)}`) }));
      expect(cells.filter(({ look, letter }) => letter !== undefined && keyOf(look) !== letter), name).toEqual([]);
      return [name, hashOf(new TextEncoder().encode(cells.map(({ look, letter }) => (letter === undefined ? JSON.stringify(look) : '')).join('\n')))] as const;
    });
    expect(Object.fromEntries(lands)).toEqual(LAND);
  });

  it('have looks without a mistake, each of which can be drawn', async () => {
    for (const { looks } of written) for (const look of Object.values(looks)) expect(readLook(look).problems, JSON.stringify(look)).toEqual([]);
    const looks = (await painted()).towns.flatMap(({ painting }) => Object.values(painting.looks));
    const scene = hexScene({ cols: 20, rows: Math.ceil(looks.length / 20), cells: Array.from({ length: Math.ceil(looks.length / 20) * 20 }, (_, i) => i % looks.length), looks, style: 'medieval' });
    expect(paintMap(scene).width).toBeGreaterThan(20 * 24);
  });

  it('say where all is that has a name', async () => {
    for (const { painting: { looks, rows, places = {} }, place } of (await painted()).towns) {
      expect(new Set(rows.join('').replaceAll('.', '')), place.name.en).toEqual(new Set(Object.keys(looks)));
      for (const kind of ['quarters', 'grounds', 'buildings'] as const) for (const [i, thing] of (place[kind] ?? []).entries()) if (thing.name) expect(places[kind]?.[i], `${place.name.en}: ${thing.name.en}`).toBeTruthy();
    }
  });
});
