import { Ajv2020 } from 'ajv/dist/2020.js';
import { readFileSync } from 'node:fs';
import { MAP_SCALES, STYLE_IDS, TERRAIN_KINDS, readTileRecipe } from 'pixel-hexmap';
import { recipeOf } from 'pixel-hexmap/draw';
import { describe, expect, it } from 'vitest';
import { withWords } from '../scripts/schema-words.js';
import { RECIPE_SCHEMA } from '../src/tile-recipe.js';

type Json = string | number | boolean | readonly Json[] | { readonly [key: string]: Json };
type Fields = Readonly<Record<string, Json>>;

const written = readFileSync('recipe.schema.json', 'utf8');
const validate = new Ajv2020({ strictTypes: false, strictRequired: false }).compile(JSON.parse(written) as object);

const COLOR = '#336699';
const shapes: readonly Json[] = [
  { kind: 'rect', x: 1, y: 1, w: 8, h: 8, color: COLOR, glow: true, shines: COLOR },
  { kind: 'line', x: 1, y: 1, w: -8, h: 8, color: COLOR, glow: false },
  { kind: 'peak', x: 1, y: 1, w: 20, h: 18, color: COLOR, top: '#ffffff' },
  { kind: 'mound', x: 1, y: 1, w: 20, h: 7, color: COLOR },
  { kind: 'pixels', x: 1, y: 1, rows: ['ab.', ' ba'], palette: { a: COLOR, b: '#000' }, shines: { b: COLOR } },
];
const picture = { width: 12, height: 12, shapes };
/** Recipes that between them have every field. */
const RECIPES: readonly Fields[] = [
  {
    height: 4, liquid: false, ground: { base: '#abc', layers: [{ pattern: 'waves', color: COLOR, lit: COLOR, size: 4, amount: 4 }], shines: true },
    props: [{ name: 'rock', part: 'rock', color: COLOR, amount: 4 }, { name: 'peak', amount: 4, width: 24, height: 20, grows: true, shapes: shapes.slice(0, 4) }, { shapes }],
    density: 'dense', size: 'large', layout: 'rows', land: 'around', tone: 'warm', edge: 'straight',
  },
  { ground: { base: COLOR }, strip: { width: 4, line: COLOR, planks: COLOR }, width: 'wide', markings: 'drawn', climb: 'natural' },
  { ground: { base: COLOR }, strip: { width: 2, line: COLOR, wall: { rises: 8, face: COLOR, edge: COLOR, teeth: 3, tower: picture } } },
  { ground: { base: COLOR }, strip: { width: 2, wall: { rises: 8, fence: { posts: 6, rails: 2 } } }, material: 'hedge' },
  { ground: { base: COLOR }, gate: { across: { ...picture, width: 32 }, down: picture, slanted: picture } },
  { ground: { base: COLOR }, buildings: { form: 'gabled', walls: [COLOR], roofs: [COLOR], beams: COLOR, panels: COLOR, windows: [COLOR], shines: [COLOR], signs: [COLOR], shops: [COLOR], lanes: { base: COLOR, layers: [{ pattern: 'bricks', color: COLOR, size: 4, amount: 4 }], edge: COLOR }, storeys: 2, width: 9 }, props: [{ name: 'tree', amount: 2, width: 8, height: 8, grows: false, shapes: shapes.slice(2, 3) }] },
  { ground: { base: COLOR }, plots: [{ name: 'home', amount: 5, width: 24, height: 24, shapes: shapes.slice(0, 2) }, picture], props: [{ name: 'tree', amount: 2, width: 8, height: 8, grows: false, shapes: shapes.slice(2, 3) }] },
  { ground: { base: COLOR }, bridge: { small: { form: 'boats', color: COLOR, trim: COLOR, planks: COLOR }, normal: { form: 'beams', color: COLOR }, large: { form: 'arches', color: COLOR, trim: COLOR, planks: COLOR, roof: COLOR, lamp: COLOR, inlay: COLOR, ends: 'domes', middle: 'kiosk', piers: 'statues' } }, size: 'large' },
  { ground: { base: COLOR }, bridge: { large: { form: 'cables', color: COLOR, shines: COLOR, middle: 'signs' } } },
  { ground: { base: COLOR }, bridge: { form: 'rope', color: COLOR, trim: COLOR } },
];

/** Numbers around the ends of every range, and how long lists are that are just full or one over. */
const NUMBERS = [-33, -32, -25, -24, -1, 0, 1, 2, 3, 4, 9, 10, 12, 13, 16, 17, 24, 25, 32, 33, 1000];
const LENGTHS = [1, 3, 4, 6, 7, 12, 13, 16, 17, 24, 25, 32, 33];

/** `value` with each value in it, one at a time, changed: to either side of the ends of any range, to another type, left out, or beside a key that does not exist. */
function* changed(value: Json): Generator<Json> {
  yield* ['nothing', true, [], {}, ...NUMBERS].filter(other => JSON.stringify(other) !== JSON.stringify(value));
  if (typeof value === 'string') yield* LENGTHS.map(length => 'a'.repeat(length));
  if (Array.isArray(value)) {
    for (const length of LENGTHS) yield Array<Json>(length).fill(value[0]);
    for (const [i, item] of value.entries()) for (const other of changed(item)) yield value.map((same, at) => (at === i ? other : same));
  } else if (typeof value === 'object') {
    const fields = value as Fields;
    yield { ...fields, unknown: 1 };
    yield { ...fields, '.': COLOR };
    yield { ...fields, '😀': COLOR };
    for (const count of [12, 13]) yield Object.fromEntries([...'abcdefghijklm'].slice(0, count).map(key => [key, COLOR]));
    for (const [key, field] of Object.entries(fields)) {
      yield Object.fromEntries(Object.entries(fields).filter(([other]) => other !== key));
      for (const other of changed(field)) yield { ...fields, [key]: other };
    }
  }
}

/** What the schema leaves to `readTileRecipe`: a prop with `pixels` that grows, characters without a colour, and what a fence or a form of bridge has no place for. */
const BEYOND_SCHEMA = /cannot be drawn larger|Characters without a colour|A `fence` has neither|Only a bridge of/;

/** What the schema and `readTileRecipe` do not agree on; empty where they do. */
function difference(recipe: Json): string[] {
  const problems = readTileRecipe(recipe).problems.filter(({ message }) => !BEYOND_SCHEMA.test(message));
  return validate(recipe) === (problems.length === 0) ? [] : [`${JSON.stringify(recipe)}: ${JSON.stringify(problems)} ${JSON.stringify(validate.errors?.[0])}`];
}

describe('recipe.schema.json', () => {
  it('is what `npm run schema` writes', () => {
    expect(written).toBe(`${JSON.stringify(withWords(RECIPE_SCHEMA), null, 2)}\n`);
  });

  it('takes every built-in look and the recipes here', () => {
    const builtIn = STYLE_IDS.flatMap(style => MAP_SCALES.flatMap(scale => TERRAIN_KINDS.map(kind => recipeOf(kind, { style, scale }))));
    for (const recipe of [...builtIn, ...RECIPES]) expect(validate(recipe), JSON.stringify([recipe, validate.errors])).toBe(true);
  });

  it.each(RECIPES.map((recipe, i) => [i, recipe] as const))('says what `readTileRecipe` says of recipe %i, whatever is changed in it', (_i, recipe) => {
    const others = [...changed(recipe)];
    expect(others.length).toBeGreaterThan(100);
    expect(others.flatMap(difference)).toEqual([]);
  });

  it('says what `readTileRecipe` says of fields that do not go together', () => {
    const pairs = RECIPES.flatMap(one => RECIPES.flatMap(other => [{ ...one, ...other }, { ...one, ...other, liquid: true }, { ...one, ...other, props: [] }, { ...one, ...other, props: [{ part: 'rock' }] }]));
    expect(pairs.flatMap(difference)).toEqual([]);
    expect(pairs.some(pair => !validate(pair))).toBe(true);
  });
});
