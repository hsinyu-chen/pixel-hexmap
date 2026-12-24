import { describe, expect, it } from 'vitest';
import { TILE_KINDS, isOwnLook, isTileKind, readTerrainTile, styleOf } from './terrain-tile.js';

describe('isTileKind', () => {
  it('knows the names of the looks only', () => {
    expect(TILE_KINDS.every(isTileKind)).toBe(true);
    expect(['constructor', 'toString', '__proto__', 'Forest', '', 0, null].some(isTileKind)).toBe(false);
  });
});

describe('isOwnLook', () => {
  it('tells a recipe, and a recipe or a name that cannot be read, from a look by its name and from none', () => {
    const own = [{ ground: { base: '#102030' } }, { ground: { base: '#102030' }, tone: 'dark' }, { ground: { base: 'red' } }, [], 'constructor', { kind: 'constructor' }];
    const named = ['forest', { kind: 'forest' }, { kind: 'plain', tone: 'dark' }, { kind: 'forest', ground: { base: '#102030' } }];
    expect(own.map(raw => isOwnLook(readTerrainTile(raw).tile))).toEqual(own.map(() => true));
    expect(named.map(raw => isOwnLook(readTerrainTile(raw).tile))).toEqual(named.map(() => false));
    expect(isOwnLook(undefined)).toBe(false);
  });
});

describe('styleOf', () => {
  it('is the style the look names, at the scale of the map, and that of the map without one', () => {
    const map = { set: 'eastern', scale: 'village' } as const;
    expect(styleOf({ kind: 'town', set: 'space' }, map)).toEqual({ set: 'space', scale: 'village' });
    expect(styleOf({ kind: 'town' }, map)).toEqual(map);
  });
});

describe('readTerrainTile', () => {
  it.each<[unknown, string[]]>([['Forest', []], ['', []], [{ kind: 'volcano', tone: 'dark' }, ['kind']], [{ kind: null }, ['kind']]])('gives null, and says so, for the unknown name in %j', (raw, path) => {
    expect(readTerrainTile(raw)).toEqual({ tile: null, problems: [{ path, message: expect.stringMatching(/^No tile has this name; /) }] });
  });

  it('reads the style a look is drawn in, beside what else is changed of it, and none where it is left out or empty', () => {
    expect(readTerrainTile({ kind: 'industry', set: 'space', tone: 'dark' })).toEqual({ tile: { kind: 'industry', set: 'space', tone: 'dark' }, problems: [] });
    for (const set of [{}, { set: null }, { set: undefined }]) expect(readTerrainTile({ kind: 'industry', ...set })).toEqual({ tile: { kind: 'industry' }, problems: [] });
  });

  it.each(['Space', 'map', '', 7, ['space'], 'constructor'])('takes %j for no style, with a warning, and keeps the rest', set => {
    const { tile, problems } = readTerrainTile({ kind: 'industry', set, tone: 'dark' });
    expect(tile).toEqual({ kind: 'industry', tone: 'dark' });
    expect(problems).toEqual([{ path: ['set'], message: expect.stringMatching(/^No style has this name; there are medieval, eastern, /) }]);
  });

  it('knows no style of a recipe', () => {
    const { tile, problems } = readTerrainTile({ ground: { base: '#102030' }, set: 'space' });
    expect(tile).not.toHaveProperty('set');
    expect(problems).toEqual([{ path: ['set'], message: 'Unknown key.' }]);
  });

  it('takes a `kind` an object inherits for none', () => {
    const raw: unknown = Object.create({ kind: 'forest' });
    expect(readTerrainTile(raw).tile).toBeNull();
  });
});
