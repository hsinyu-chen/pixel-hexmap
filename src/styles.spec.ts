import { beforeAll, describe, expect, it } from 'vitest';
import { MEDIEVAL_VILLAGE } from './library/medieval-village.js';
import { centerAt } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { Land } from './tile-land.js';
import { recipeIn, variesByStyle } from './tile-library.js';
import { landPainter, paintSample, piecesOf } from './tile-paint.js';
import { readTileRecipe } from './tile-recipe.js';
import { hexScene, wholeBox } from './hex-scene.js';
import { cornerOf } from './tile-wall.js';
import { DEFAULT_STYLE, MAP_SCALES, STYLE_IDS, TERRAIN_KINDS, isStyleId, kindsAt, type MapScale, type StyleId, type TerrainKind } from './styles.js';
import { letterMap, numberOf, seenAs, type At } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, hashOf, paintedOnce, wholePicture } from './testing/picture-compare.js';

const OWN = readTileRecipe({ height: 3, ground: { base: '#204060', layers: [{ pattern: 'dots', color: '#80a0c0' }] }, props: [{ amount: 6, width: 6, height: 6, shapes: [{ kind: 'dome', w: 6, h: 6, color: '#c04040' }] }] }).recipe;

const landOf = (map: HexMap, style: StyleId, scale: MapScale = 'region') => new Land(hexScene({ ...map, style, scale }));
const regionTile = (style: StyleId, id: TerrainKind) => recipeIn({ style, scale: 'region' }, id);

describe('the styles', () => {
  it.each(STYLE_IDS)('have a look for every kind of terrain: %s', style => {
    for (const scale of MAP_SCALES) for (const id of TERRAIN_KINDS) expect(recipeIn({ style, scale }, id), `${scale} ${id}`).toBeDefined();
  });

  it('have each a look of its own for a settlement, a city, villas, a road, cropland, a large building, a manor, a wall, works and ruins', () => {
    for (const id of ['town', 'city', 'villas', 'road', 'farmland', 'structure', 'manor', 'wall', 'gate', 'industry', 'ruins'] as const) expect(new Set(STYLE_IDS.map(style => regionTile(style, id))).size, id).toBe(STYLE_IDS.length);
  });

  it('take a track, and every other road of earth, over water on planks', () => {
    for (const style of STYLE_IDS) for (const scale of MAP_SCALES) expect(recipeIn({ style, scale }, 'track').strip, `${style} ${scale}`).toHaveProperty('planks');
    for (const scale of MAP_SCALES) expect(recipeIn({ style: 'western', scale }, 'road').strip).toHaveProperty('planks');
  });

  it.each(STYLE_IDS)('have a gate with nothing of the wall before its door, nor beside it where that runs down the map: %s', style => {
    const cell = numberOf(7, [3, 2]);
    const middle = centerAt(3, 2).y * 24;
    const lies = { rising: ['ggggwgg', 'gggwggg', 'rrrjrrr', 'ggwgggg', 'ggwgggg'], falling: ['ggwgggg', 'ggwgggg', 'rrrjrrr', 'gggwggg', 'ggggwgg'], east: ['gggwggg', 'gggwggg', 'rrrjrrr', 'gggwggg', 'gggwggg'], west: ['gggwggg', 'ggwgggg', 'rrrjrrr', 'ggwgggg', 'gggwggg'] };
    for (const [lie, rows] of Object.entries(lies)) {
      const land = landOf(letterMap(rows, { g: { kind: 'grass' }, r: { kind: 'road' }, w: { kind: 'wall' }, j: { kind: 'gate' } }), style);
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
    expect(recipeIn({}, 'town')).toBe(regionTile('medieval', 'town'));
    expect(['constructor', '__proto__', 'Medieval', '', 0, null, undefined, ['medieval']].some(isStyleId)).toBe(false);
  });

  it.each(Object.entries({
    grass: '88431d21', farmland: '2cbee040', forest: '8772784c', hills: '2f5cbfad', mountain: 'a116f2b6', track: '521e5526', town: '255b7ee8',
    sea: 'c7ea9893', lake: '295bc318', river: '52ef4b87', beach: 'c7112017', desert: '50fbbceb', snow: 'bcc22ea0', swamp: '2669350e',
  } satisfies Partial<Record<TerrainKind, string>>))('draw %s of a map without a style as they always have', (id, hash) => {
    const rows = Array.from({ length: 7 }, (_, r) => Array.from({ length: 7 }, (_, c) => (r % 6 === 0 || c % 6 === 0 ? 'b' : 'a')).join(''));
    expect(hashOf(wholePicture(new Land(hexScene(letterMap(rows, { a: { kind: id as TerrainKind, spill: 'none' }, b: 'plain' })))).data)).toBe(hash);
  });
});

describe('a map in another style', () => {
  const OTHERS = STYLE_IDS.filter(style => style !== DEFAULT_STYLE);
  const kinds = TERRAIN_KINDS.map((_, i) => String.fromCharCode('A'.charCodeAt(0) + i));
  const looks = Object.fromEntries(TERRAIN_KINDS.map((id, i) => [kinds[i], id]));
  /** Every kind of terrain, each a patch of four by three cells. */
  const everything = letterMap(Array.from({ length: 3 * Math.ceil(kinds.length / 5) }, (_, r) => Array.from({ length: 20 }, (_, c) => kinds[(Math.floor(r / 3) * 5 + Math.floor(c / 4)) % kinds.length]).join('')), looks);

  it.each(OTHERS)('draws each terrain by its kind in that style, with the changes made to it, and leaves a plain colour and a look of its own as they are: %s', style => {
    const map = letterMap(['tpo'], { t: { kind: 'town', density: 'dense', tone: 'dark' }, p: 'plain', o: OWN });
    const [medieval, other] = [DEFAULT_STYLE, style].map(style => landOf(map, style).scene.keys);
    expect(other[0]).toBe(`0 ${JSON.stringify({ ...regionTile(style, 'town'), density: 'dense', tone: 'dark' })}`);
    expect(other[0]).not.toBe(medieval[0]);
    expect(other.slice(1)).toEqual(medieval.slice(1));
  });

  it('draws a terrain with a style of its own in that whatever the map has, with the changes made to it, at the scale of the map', () => {
    const map = letterMap(['itp'], { i: { kind: 'industry', style: 'space', tone: 'dark' }, t: { kind: 'town', style: 'medieval' }, p: { kind: 'plain', style: 'space' } });
    const [medieval, other] = (['medieval', 'eastern'] as const).map(style => landOf(map, style).scene.keys);
    expect(other).toEqual(medieval);
    expect(other[0]).toBe(`0 ${JSON.stringify({ ...regionTile('space', 'industry'), tone: 'dark' })}`);
    expect(landOf(map, 'space', 'village').scene.keys[1]).toBe(`1 ${JSON.stringify(MEDIEVAL_VILLAGE.town)}`);
  });

  it.each([...STYLE_IDS.map(style => [style, 'region'] as const), ...(['medieval', 'western'] as const).map(style => [style, 'village'] as const)])('is painted the same in pieces as at once: %s, a %s', (style, scale) => {
    const land = landOf(everything, style, scale);
    expect(differingPieces(landPainter(land), [...piecesOf(wholeBox(land.scene), () => 48 * 37)].reverse(), wholePicture(land))).toEqual([]);
  });

  /** Mountains, a town and farmland in the east, and one terrain in all of the west. */
  const mapBeside = (west: string) => letterMap(Array.from({ length: 16 }, (_, r) => Array.from({ length: 24 }, (_, c) => (c < 14 ? 's' : r < 6 ? 'm' : r < 11 ? 't' : 'f')).join('')), { s: west as TerrainKind | 'plain', m: 'mountain', t: 'town', f: 'farmland' });
  const beside = paintedOnce(west => landOf(mapBeside(west), DEFAULT_STYLE));
  /** A terrain `style` draws as the default style does and that lies in no band, along which a change reaches further: a plain colour where it has none. */
  const sharedWith = (style: StyleId) => TERRAIN_KINDS.find(id => regionTile(style, id) === regionTile(DEFAULT_STYLE, id) && !regionTile(style, id).strip) ?? 'plain';
  beforeAll(() => OTHERS.forEach(style => beside(sharedWith(style))));

  it.each(OTHERS)('is repainted wherever it differs from the style before, and not where only shared looks are: %s', style => {
    const shared = sharedWith(style);
    const { land: before, picture: old } = beside(shared);
    const next = landOf(mapBeside(shared), style);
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
    const style = { style: { town: OWN!, wall: OTHER } };
    expect(recipeIn(style, 'town')).toEqual(OWN);
    expect(recipeIn(style, 'town')).toBe(recipeIn(style, 'town'));
    expect(recipeIn(style, 'forest')).toBe(regionTile('medieval', 'forest'));
    expect(recipeIn({ ...style, scale: 'village' }, 'forest')).toBe(MEDIEVAL_VILLAGE.forest);
    expect(recipeIn({ style: {}, scale: 'village' }, 'garden')).toBe(MEDIEVAL_VILLAGE.garden);
  });

  it('draws a kind only a village shows on a region with its recipe for that, or with the one for what stands in for it', () => {
    const style = { style: { town: OWN!, wall: OTHER, fence: OWN! } };
    expect([recipeIn(style, 'fence'), recipeIn(style, 'square'), recipeIn({ ...style, scale: 'village' }, 'square')]).toEqual([OWN, OWN, MEDIEVAL_VILLAGE.square]);
  });
});

describe('variesByStyle', () => {
  it('holds for each built-in look at both scales', () => {
    const same = (scale: MapScale) => TERRAIN_KINDS.filter(kind => !variesByStyle({ kind }, scale));
    expect([same('region'), same('village')]).toEqual([[], []]);
  });

  it('holds for no plain colour, no look of a terrain\'s own and none', () => {
    expect([undefined, null, OWN, { kind: 'plain' } as const, 'plain' as const].some(look => variesByStyle(look, 'region'))).toBe(false);
  });
});

describe('a scale', () => {
  it('offers the kinds that only a village shows for a village alone and a city for any other, and draws them all on both', () => {
    const only = ['garden', 'square', 'fence', 'graveyard'];
    expect(TERRAIN_KINDS.filter(id => !kindsAt('region').includes(id))).toEqual(only);
    expect(TERRAIN_KINDS.filter(id => !kindsAt('village').includes(id))).toEqual(['city']);
    for (const style of ['western', 'cyberpunk', { town: OWN!, city: regionTile('space', 'grass') }] as const) expect(recipeIn({ style, scale: 'village' }, 'city')).toEqual(recipeIn({ style, scale: 'village' }, 'town'));
    expect(only.map(id => regionTile('space', id as TerrainKind))).toEqual((['farmland', 'town', 'wall', 'ruins'] as const).map(id => regionTile('space', id)));
  });

  it('draws single houses in every style, and what looks the same from nearer as on any other map', () => {
    const villageTile = (style: StyleId, id: TerrainKind) => recipeIn({ style, scale: 'village' }, id);
    expect(villageTile('medieval', 'forest')).toBe(MEDIEVAL_VILLAGE.forest);
    expect(villageTile('medieval', 'sea')).toBe(regionTile('medieval', 'sea'));
    for (const style of STYLE_IDS) {
      expect(villageTile(style, 'lake')).toBe(regionTile(style, 'lake'));
      expect((['town', 'structure', 'manor', 'industry', 'ruins'] as const).filter(kind => villageTile(style, kind).layout !== 'each' || villageTile(style, kind).props.some(({ width, height }) => width * height < 70)), style).toEqual([]);
      if (style !== 'medieval') expect((['town', 'garden', 'square', 'fence', 'graveyard', 'forest'] as const).filter(kind => villageTile(style, kind) === MEDIEVAL_VILLAGE[kind]), style).toEqual([]);
    }
  });

  it('repaints a map wherever it changes how that is drawn', () => {
    const map = letterMap(Array.from({ length: 6 }, () => 'sssssstttfff'), { s: 'sea', t: 'town', f: 'forest' });
    const [region, village] = MAP_SCALES.map(scale => landOf(map, 'medieval', scale));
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
    const seen = new Set([...Array(20).keys()].filter(cell => !dark.has(cell)));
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
    expect(new Set(STYLE_IDS.map(style => hashOf(paintSample(regionTile(style, id)).data))).size).toBe(STYLE_IDS.length);
  });
});
