import { describe, expect, it } from 'vitest';
import { PLACE_KINDS, isPlaceKind } from './place-kinds.js';
import { PLACE_SUBJECTS } from './place-subjects.js';
import { hashOf } from './testing/picture-compare.js';

describe('PLACE_KINDS', () => {
  it('names each of the 42 kinds once', () => {
    expect(PLACE_KINDS).toHaveLength(42);
    expect(new Set(PLACE_KINDS).size).toBe(42);
  });
});

describe('isPlaceKind', () => {
  it('knows the kinds from everything else a file may have in their place', () => {
    expect(PLACE_KINDS.every(isPlaceKind)).toBe(true);
    for (const value of ['none', 'Town', '', 'toString', undefined, null, 3, ['town'], {}]) expect(isPlaceKind(value), String(value)).toBe(false);
  });
});

describe('PLACE_SUBJECTS', () => {
  it('has a sentence of its own for every kind, in the order of the kinds', () => {
    expect(Object.keys(PLACE_SUBJECTS)).toEqual(PLACE_KINDS);
    expect(new Set(Object.values(PLACE_SUBJECTS)).size).toBe(PLACE_KINDS.length);
    for (const [kind, subject] of Object.entries(PLACE_SUBJECTS)) expect(subject.trim().length, kind).toBeGreaterThan(5);
  });

  it('has each sentence letter for letter as it was measured', () => {
    expect(hashOf(new TextEncoder().encode(JSON.stringify(PLACE_SUBJECTS)))).toBe('535f7ade');
  });
});
