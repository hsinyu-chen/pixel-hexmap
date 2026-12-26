import { beforeAll, describe, expect, it } from 'vitest';
import { MEDIEVAL_VILLAGE } from './library/medieval-village.js';
import { drawnCentre } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { Land } from './tile-land.js';
import { tileIn, variesByStyle } from './tile-library.js';
import { landPainter, paintSample, piecesOf } from './tile-paint.js';
import { readTileRecipe } from './tile-recipe.js';
import { hexScene, wholeBox } from './tile-scene.js';
import { cornerOf } from './tile-wall.js';
import { BUILTIN_TILE_IDS, DEFAULT_TILE_SET, TILE_SCALES, TILE_SET_IDS, isTileSetId, kindsAt, type BuiltinTileId, type TileScale, type TileSetId } from './tile-sets.js';
import { letterMap, numberOf, seenAs, type At } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, hashOf, paintedOnce, wholePicture } from './testing/picture-compare.js';

const OWN = readTileRecipe({ height: 3, ground: { base: '#204060', layers: [{ pattern: 'dots', color: '#80a0c0' }] }, props: [{ amount: 6, width: 6, height: 6, shapes: [{ kind: 'dome', w: 6, h: 6, color: '#c04040' }] }] }).recipe;

const landOf = (map: HexMap, set: TileSetId, scale: TileScale = 'region') => new Land(hexScene({ ...map, set, scale }));
const regionTile = (set: TileSetId, id: BuiltinTileId) => tileIn({ set, scale: 'region' }, id);

describe('the styles', () => {
  it.each(TILE_SET_IDS)('have a look for every kind of terrain: %s', set => {
    for (const scale of TILE_SCALES) for (const id of BUILTIN_TILE_IDS) expect(tileIn({ set, scale }, id), `${scale} ${id}`).toBeDefined();
  });

  it('have each a look of its own for a settlement, a city, a road, cropland, a large building, a manor, a wall, works and ruins', () => {
    for (const id of ['town', 'city', 'road', 'farmland', 'structure', 'manor', 'wall', 'gate', 'industry', 'ruins'] as const) expect(new Set(TILE_SET_IDS.map(set => regionTile(set, id))).size, id).toBe(TILE_SET_IDS.length);
  });

  it.each(TILE_SET_IDS)('have a gate with nothing of the wall before its door, nor beside it where that runs down the map: %s', set => {
    const cell = numberOf(7, [3, 2]);
    const middle = drawnCentre(3, 2).y * 24;
    const lies = { rising: ['ggggwgg', 'gggwggg', 'rrrjrrr', 'ggwgggg', 'ggwgggg'], falling: ['ggwgggg', 'ggwgggg', 'rrrjrrr', 'gggwggg', 'ggggwgg'], east: ['gggwggg', 'gggwggg', 'rrrjrrr', 'gggwggg', 'gggwggg'], west: ['gggwggg', 'ggwgggg', 'rrrjrrr', 'ggwgggg', 'gggwggg'] };
    for (const [lie, rows] of Object.entries(lies)) {
      const land = landOf(letterMap(rows, { g: { kind: 'grass' }, r: { kind: 'road' }, w: { kind: 'wall' }, j: { kind: 'gate' } }), set);
      const [standing] = land.propsOf(cell);
      const { left, top } = cornerOf(standing, 24);
      const gate = standing.prop.sprite.pixels;
      const isGate = (px: number, py: number) => px >= left && px < left + gate.width && py >= top && py < top + gate.height && gate.data[((py - top) * gate.width + px - left) * 4 + 3] === 255;
      // Behind the lower tower of a slanted one the wall goes on.
      const isBefore = (px: number) => (lie === 'rising' ? px > left + gate.width / 2 : lie === 'falling' ? px < left + gate.width / 2 : true);
      const beside = [cell, ...land.around(cell).beside].flatMap(at => land.wallsOf(at)).flatMap(({ pixels: { data, width }, left: west, top: north }) => (
        Array.from({ length: data.length / 4 }, (_, at) => [west + at % width, north + Math.floor(at / width), data[at * 4 + 3]])
      )).filter(([px, py, alpha]) => alpha === 255 && !isGate(px, py) && isBefore(px) && Math.abs(py - middle) < 4);
      expect(beside, lie).toEqual([]);
    }
  });

  it('are medieval fantasy where a map names none', () => {
    expect(tileIn({}, 'town')).toBe(regionTile('medieval', 'town'));
    expect(['constructor', '__proto__', 'Medieval', '', 0, null, undefined, ['medieval']].some(isTileSetId)).toBe(false);
  });

  it.each(Object.entries({
    grass: '88431d21', farmland: '2cbee040', forest: '8772784c', hills: '2f5cbfad', mountain: '55f5aee9', track: '521e5526', town: '255b7ee8',
    sea: 'c7ea9893', lake: '295bc318', river: '52ef4b87', beach: 'c7112017', desert: '50fbbceb', snow: 'bcc22ea0', swamp: '2669350e',
  } satisfies Partial<Record<BuiltinTileId, string>>))('draw %s of a map without a style as they always have', (id, hash) => {
    const rows = Array.from({ length: 7 }, (_, r) => Array.from({ length: 7 }, (_, c) => (r % 6 === 0 || c % 6 === 0 ? 'b' : 'a')).join(''));
    expect(hashOf(wholePicture(new Land(hexScene(letterMap(rows, { a: { kind: id as BuiltinTileId, spill: 'none' }, b: 'plain' })))).data)).toBe(hash);
  });
});

describe('a map in another style', () => {
  const OTHERS = TILE_SET_IDS.filter(set => set !== DEFAULT_TILE_SET);
  const kinds = BUILTIN_TILE_IDS.map((_, i) => String.fromCharCode('A'.charCodeAt(0) + i));
  const looks = Object.fromEntries(BUILTIN_TILE_IDS.map((id, i) => [kinds[i], id]));
  /** Every kind of terrain, each a patch of four by three cells. */
  const everything = letterMap(Array.from({ length: 3 * Math.ceil(kinds.length / 5) }, (_, r) => Array.from({ length: 20 }, (_, c) => kinds[(Math.floor(r / 3) * 5 + Math.floor(c / 4)) % kinds.length]).join('')), looks);

  it.each(OTHERS)('draws each terrain by its kind in that style, with the changes made to it, and leaves a plain colour and a look of its own as they are: %s', set => {
    const map = letterMap(['tpo'], { t: { kind: 'town', density: 'dense', tone: 'dark' }, p: 'plain', o: OWN });
    const [medieval, other] = [DEFAULT_TILE_SET, set].map(style => landOf(map, style).scene.keys);
    expect(other[0]).toBe(`0 ${JSON.stringify({ ...regionTile(set, 'town'), density: 'dense', tone: 'dark' })}`);
    expect(other[0]).not.toBe(medieval[0]);
    expect(other.slice(1)).toEqual(medieval.slice(1));
  });

  it('draws a terrain with a style of its own in that whatever the map has, with the changes made to it, at the scale of the map', () => {
    const map = letterMap(['itp'], { i: { kind: 'industry', set: 'space', tone: 'dark' }, t: { kind: 'town', set: 'medieval' }, p: { kind: 'plain', set: 'space' } });
    const [medieval, other] = (['medieval', 'eastern'] as const).map(set => landOf(map, set).scene.keys);
    expect(other).toEqual(medieval);
    expect(other[0]).toBe(`0 ${JSON.stringify({ ...regionTile('space', 'industry'), tone: 'dark' })}`);
    expect(landOf(map, 'space', 'village').scene.keys[1]).toBe(`1 ${JSON.stringify(MEDIEVAL_VILLAGE.town)}`);
  });

  it.each([...TILE_SET_IDS.map(set => [set, 'region'] as const), ...(['medieval', 'western'] as const).map(set => [set, 'village'] as const)])('is painted the same in pieces as at once: %s, a %s', (set, scale) => {
    const land = landOf(everything, set, scale);
    expect(differingPieces(landPainter(land), [...piecesOf(wholeBox(land.scene), () => 48 * 37)].reverse(), wholePicture(land))).toEqual([]);
  });

  /** Mountains, a town and farmland in the east, and one terrain in all of the west. */
  const mapBeside = (west: string) => letterMap(Array.from({ length: 16 }, (_, r) => Array.from({ length: 24 }, (_, c) => (c < 14 ? 's' : r < 6 ? 'm' : r < 11 ? 't' : 'f')).join('')), { s: west as BuiltinTileId | 'plain', m: 'mountain', t: 'town', f: 'farmland' });
  const beside = paintedOnce(west => landOf(mapBeside(west), DEFAULT_TILE_SET));
  /** A terrain `set` draws as the default style does and that lies in no band, along which a change reaches further: a plain colour where it has none. */
  const sharedWith = (set: TileSetId) => BUILTIN_TILE_IDS.find(id => regionTile(set, id) === regionTile(DEFAULT_TILE_SET, id) && !regionTile(set, id).strip) ?? 'plain';
  beforeAll(() => OTHERS.forEach(set => beside(sharedWith(set))));

  it.each(OTHERS)('is repainted wherever it differs from the style before, and not where only shared looks are: %s', set => {
    const shared = sharedWith(set);
    const { land: before, picture: old } = beside(shared);
    const next = landOf(mapBeside(shared), set);
    const box = changedBetween(before, next)!;
    const now = wholePicture(next);
    const { count, outside } = differencesOutside(box, old, now);
    expect(count).toBeGreaterThan(now.data.length / 4 * 0.2);
    expect(outside).toEqual([]);
    expect(box.left).toBeGreaterThan(now.width / 3);
    expect(changedBetween(before, before)).toBeNull();
  });
});

describe('a style of one\'s own', () => {
  const OTHER = { ...OWN!, height: 4 };

  it('draws each kind by its recipe, the same object each time, and one it leaves out as in medieval', () => {
    const style = { set: { town: OWN!, wall: OTHER } };
    expect(tileIn(style, 'town')).toEqual(OWN);
    expect(tileIn(style, 'town')).toBe(tileIn(style, 'town'));
    expect(tileIn(style, 'forest')).toBe(regionTile('medieval', 'forest'));
    expect(tileIn({ ...style, scale: 'village' }, 'forest')).toBe(MEDIEVAL_VILLAGE.forest);
    expect(tileIn({ set: {}, scale: 'village' }, 'garden')).toBe(MEDIEVAL_VILLAGE.garden);
  });

  it('draws a kind only a village shows on a region with its recipe for that, or with the one for what stands in for it', () => {
    const style = { set: { town: OWN!, wall: OTHER, fence: OWN! } };
    expect([tileIn(style, 'fence'), tileIn(style, 'square'), tileIn({ ...style, scale: 'village' }, 'square')]).toEqual([OWN, OWN, MEDIEVAL_VILLAGE.square]);
  });
});

describe('variesByStyle', () => {
  it('holds for each built-in look at both scales', () => {
    const same = (scale: TileScale) => BUILTIN_TILE_IDS.filter(kind => !variesByStyle({ kind }, scale));
    expect([same('region'), same('village')]).toEqual([[], []]);
  });

  it('holds for no plain colour, no look of a terrain\'s own and none', () => {
    expect([undefined, null, OWN, { kind: 'plain' } as const].some(tile => variesByStyle(tile, 'region'))).toBe(false);
  });
});

describe('a scale', () => {
  it('offers the kinds that only a village shows for a village alone and a city for any other, and draws them all on both', () => {
    const only = ['garden', 'square', 'fence', 'graveyard'];
    expect(BUILTIN_TILE_IDS.filter(id => !kindsAt('region').includes(id))).toEqual(only);
    expect(BUILTIN_TILE_IDS.filter(id => !kindsAt('village').includes(id))).toEqual(['city']);
    for (const set of ['western', 'cyberpunk', { town: OWN!, city: regionTile('space', 'grass') }] as const) expect(tileIn({ set, scale: 'village' }, 'city')).toEqual(tileIn({ set, scale: 'village' }, 'town'));
    expect(only.map(id => regionTile('space', id as BuiltinTileId))).toEqual((['farmland', 'town', 'wall', 'ruins'] as const).map(id => regionTile('space', id)));
  });

  it('draws single houses in every style, and what looks the same from nearer as on any other map', () => {
    const villageTile = (set: TileSetId, id: BuiltinTileId) => tileIn({ set, scale: 'village' }, id);
    expect(villageTile('medieval', 'forest')).toBe(MEDIEVAL_VILLAGE.forest);
    expect(villageTile('medieval', 'sea')).toBe(regionTile('medieval', 'sea'));
    for (const set of TILE_SET_IDS) {
      expect(villageTile(set, 'lake')).toBe(regionTile(set, 'lake'));
      expect((['town', 'structure', 'manor', 'industry', 'ruins'] as const).filter(kind => villageTile(set, kind).layout !== 'each' || villageTile(set, kind).props.some(({ width, height }) => width * height < 70)), set).toEqual([]);
      if (set !== 'medieval') expect((['town', 'garden', 'square', 'fence', 'graveyard', 'forest'] as const).filter(kind => villageTile(set, kind) === MEDIEVAL_VILLAGE[kind]), set).toEqual([]);
    }
  });

  it('repaints a map wherever it changes how that is drawn', () => {
    const map = letterMap(Array.from({ length: 6 }, () => 'sssssstttfff'), { s: 'sea', t: 'town', f: 'forest' });
    const [region, village] = TILE_SCALES.map(scale => landOf(map, 'medieval', scale));
    const [before, after] = [region, village].map(wholePicture);
    const { count, outside } = differencesOutside(changedBetween(region, village)!, before, after);
    expect(count).toBeGreaterThan(1000);
    expect(outside).toEqual([]);
  });
});

describe('one thing to a cell', () => {
  const TOWN = ['gggggggg', 'gtttttgg', 'gttttttg', 'gtttttgg', 'gggggggg'];
  const villageOf = (rows: readonly string[], places: readonly At[] = []) => landOf(letterMap(rows, { g: 'grass', t: 'town' }, places), 'medieval', 'village');
  const housesOf = (land: Land) => [...land.scene.terrain].flatMap((terrain, cell) => (terrain === 1 ? land.propsOf(cell).map(house => ({ cell, ...house })) : []));

  it('stands in each cell of it, none before another, at the same spot with a marker under it or not', () => {
    const bare = housesOf(villageOf(TOWN));
    expect(bare.map(({ cell }) => cell)).toEqual([...villageOf(TOWN).scene.terrain.keys()].filter(cell => villageOf(TOWN).scene.terrain[cell] === 1));
    const boxes = bare.map(({ x, foot, prop: { width, height } }) => ({ west: x - width / 2, east: x + width / 2, north: foot - height, south: foot }));
    const pairs = boxes.flatMap((a, i) => boxes.slice(i + 1).map(b => [a, b] as const));
    expect(pairs.filter(([a, b]) => a.west < b.east && b.west < a.east && a.north < b.south && b.north < a.south)).toEqual([]);
    const marked = villageOf(TOWN, [[2, 1], [3, 2], [2, 2]]);
    expect(housesOf(marked).map(({ cell, x, foot }) => ({ cell, x, foot }))).toEqual(bare.map(({ cell, x, foot }) => ({ cell, x, foot })));
    expect(housesOf(marked).some(({ cell, ...house }) => marked.coversMarker(house, cell))).toBe(false);
  });

  it('tells nothing of the cells never seen', () => {
    const rows = ['ggggg', 'gtttg', 'gtttg', 'ggggg'];
    const dark = new Set([12, 13]);
    const seen = new Map([...Array(20).keys()].filter(cell => !dark.has(cell)).map(cell => [cell, 0]));
    const picture = (some: readonly string[]) => wholePicture(new Land(hexScene({ ...seenAs(letterMap(some, { g: 'grass', t: 'town' }), seen), scale: 'village' })));
    expect(hashOf(picture(rows).data)).toBe(hashOf(picture(['ggggg', 'gtttg', 'gtggg', 'ggggg']).data));
  });

  it('is one for a cell by itself, and is asked for with a word in any style', () => {
    expect(housesOf(villageOf(['ggg', 'gtg', 'ggg']))).toHaveLength(1);
    const map = letterMap(TOWN, { g: 'grass', t: { kind: 'town', layout: 'each' } });
    expect(housesOf(landOf(map, 'eastern'))).toHaveLength(16);
  });
});

describe('paintSample', () => {
  it.each(['town', 'wall', 'gate'] as const)('tells the styles apart: %s', id => {
    expect(new Set(TILE_SET_IDS.map(set => hashOf(paintSample(regionTile(set, id)).data))).size).toBe(TILE_SET_IDS.length);
  });
});
