import { describe, expect, it } from 'vitest';
import { LOOK_KINDS, isBuiltinLook, isLookKind, isOwnLook, readLook, styleOf } from './looks.js';

describe('isLookKind', () => {
  it('knows the names of the looks only', () => {
    expect(LOOK_KINDS.every(isLookKind)).toBe(true);
    expect(['constructor', 'toString', '__proto__', 'Forest', '', 0, null].some(isLookKind)).toBe(false);
  });
});

describe('isOwnLook', () => {
  it('tells a recipe, and a recipe or a name that cannot be read, from a look by its name and from none', () => {
    const own = [{ ground: { base: '#102030' } }, { ground: { base: '#102030' }, tone: 'dark' }, { ground: { base: 'red' } }, [], 'constructor', { kind: 'constructor' }];
    const named = ['forest', { kind: 'forest' }, { kind: 'plain', tone: 'dark' }, { kind: 'forest', ground: { base: '#102030' } }];
    expect(own.map(raw => isOwnLook(readLook(raw).look))).toEqual(own.map(() => true));
    expect(named.map(raw => isOwnLook(readLook(raw).look))).toEqual(named.map(() => false));
    expect(isOwnLook(undefined)).toBe(false);
  });

  it('takes a mere name for a look by its kind', () => {
    expect(LOOK_KINDS.filter(isOwnLook)).toEqual([]);
  });
});

describe('isBuiltinLook', () => {
  it('is any kind but the plain colour, as a name or with what is changed of it', () => {
    expect(LOOK_KINDS.filter(kind => !isBuiltinLook(kind))).toEqual(['plain']);
    expect(LOOK_KINDS.filter(kind => !isBuiltinLook({ kind, tone: 'dark' }))).toEqual(['plain']);
    expect([undefined, null, readLook({ ground: { base: '#102030' } }).look].some(isBuiltinLook)).toBe(false);
  });
});

describe('styleOf', () => {
  it('is the style the look names, at the scale of the map, and that of the map without one', () => {
    const map = { style: 'eastern', scale: 'village' } as const;
    expect(styleOf({ kind: 'town', style: 'space' }, map)).toEqual({ style: 'space', scale: 'village' });
    expect(styleOf({ kind: 'town' }, map)).toEqual(map);
  });
});

describe('readLook', () => {
  it.each<[unknown, string[]]>([['Forest', []], ['', []], [{ kind: 'volcano', tone: 'dark' }, ['kind']], [{ kind: null }, ['kind']]])('gives null, and says so, for the unknown name in %j', (raw, path) => {
    expect(readLook(raw)).toEqual({ look: null, problems: [{ path, message: expect.stringMatching(/^No look has this name; /) }] });
  });

  it('reads the style a look is drawn in, beside what else is changed of it, and none where it is left out or empty', () => {
    expect(readLook({ kind: 'industry', style: 'space', tone: 'dark' })).toEqual({ look: { kind: 'industry', style: 'space', tone: 'dark' }, problems: [] });
    for (const none of [{}, { style: null }, { style: undefined }]) expect(readLook({ kind: 'industry', ...none })).toEqual({ look: { kind: 'industry' }, problems: [] });
  });

  it.each(['Space', 'map', '', 7, ['space'], 'constructor'])('takes %j for no style, with a warning, and keeps the rest', style => {
    const { look, problems } = readLook({ kind: 'industry', style, tone: 'dark' });
    expect(look).toEqual({ kind: 'industry', tone: 'dark' });
    expect(problems).toEqual([{ path: ['style'], message: expect.stringMatching(/^No style has this name; there are medieval, eastern, /) }]);
  });

  it('knows no style of a recipe', () => {
    const { look, problems } = readLook({ ground: { base: '#102030' }, style: 'space' });
    expect(look).not.toHaveProperty('style');
    expect(problems).toEqual([{ path: ['style'], message: 'Unknown key.' }]);
  });

  it('takes a `kind` an object inherits for none', () => {
    const raw: unknown = Object.create({ kind: 'forest' });
    expect(readLook(raw).look).toBeNull();
  });
});
