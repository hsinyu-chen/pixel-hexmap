// @ts-check
import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/** The files behind the light entry, `src/index.ts`. */
const LIGHT_FILES = ['cell-source', 'farther-source', 'hex-layout', 'hex-map', 'house-room', 'looks', 'map-filter', 'place-kinds', 'quarter-kinds', 'room-kinds', 'room-things', 'room-ways', 'styles', 'tile-fields', 'tile-pieces', 'tile-recipe', 'tile-terms', 'tile-values'];

/** What else is behind `src/prompt.ts` for a look, of whose answer it draws single things, and for places. */
const PROMPT_FILES = ['look-answer', 'look-prompts', 'place-subjects', 'tile-mound', 'tile-lights', 'tile-noise', 'tile-peak', 'tile-pixels', 'tile-rises', 'tile-sprite', 'tile-summits'];

/** Bars every import but those `allowed`, a regular expression of how they start. */
const only = allowed => ({
  regex: `^(?!${allowed})`,
  message: 'The package has no dependencies: import nothing from outside `src`, and `vitest` only for tests.',
});

/** The files that `src/random` is made on. What they and it reckon is the same in every browser, and none of them loads the built-in looks. */
const RANDOM_BASE = ['quarter-kinds', 'bridge-ground', 'hex-layout', 'hex-map', 'tile-ground', 'tile-noise', 'tile-values'];
/** What else is behind `src/prompt.ts` for a map: it loads neither the ready-made pictures nor what draws. */
const MAP_FILES = ['answer-schema', 'answer-values', 'map-answer', 'map-prompts', 'map-steps', 'town-answer', 'town-prompts', 'world-answer', 'world-prompts', 'world-said', 'world-where'];
/** And for the rooms of a house. */
const HOUSE_FILES = ['house-answer', 'house-prompts', 'house-told', 'room-subjects', 'thing-subjects'];
/** The files in `src/rooms` that a plan is made with, which is the same in every browser. */
const PLAN_FILES = ['blocks', 'built', 'doors', 'furnish', 'furnishings', 'furnish-told', 'holes', 'house', 'house-plan', 'kept-plan', 'layout', 'move-room', 'pieces', 'reach', 'room-families', 'spaces', 'stairs', 'ties', 'told-things'];
/** What `src/rooms` is made on: neither the built-in looks nor what draws maps. */
const ROOMS_BASE = ['canvases', 'hdr-lights', 'house-room', 'random/chance', 'room-kinds', 'room-things', 'room-ways', 'styles', 'tile-noise', 'tile-pixels', 'tile-values'];
/** The functions of `Math` whose last digit is not the same in every browser, and the one that is never the same. */
const VARYING_MATH = [
  'acos', 'acosh', 'asin', 'asinh', 'atan', 'atan2', 'atanh', 'cbrt', 'cos', 'cosh', 'exp', 'expm1', 'hypot', 'log', 'log10', 'log1p', 'log2', 'pow', 'random', 'sin', 'sinh', 'tan', 'tanh',
];

const imports = (...patterns) => ({ '@typescript-eslint/no-restricted-imports': ['error', { patterns }] });

/** The rules for the files behind an entry, `files`, which load no other files. */
const closed = files => imports(only('\\./'), {
  regex: `^\\./(?!(${files.join('|')})\\.js$)`,
  allowTypeImports: true,
  message: 'Only `src/draw.ts` loads the built-in looks, which are large. Use `import type`, or export what draws from there.',
});

export default defineConfig([
  { ignores: ['dist/', 'demo/'] },
  {
    files: ['**/*.{js,mjs,ts}'],
    extends: [eslint.configs.recommended, tseslint.configs.recommended, tseslint.configs.stylistic],
  },
  {
    files: ['**/*.ts'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
  // The last of these that matches a file counts.
  { files: ['src/*.ts'], rules: imports(only('\\./')) },
  { files: ['src/*/*.ts'], rules: imports(only('\\.{1,2}/(?!\\.\\.)')) },
  { files: ['src/*.spec.ts'], rules: imports(only('\\./|vitest$')) },
  { files: ['src/testing/*.ts', 'src/*/*.spec.ts'], rules: imports(only('\\.{1,2}/(?!\\.\\.)|vitest$')) },
  { files: ['index', ...LIGHT_FILES].map(name => `src/${name}.ts`), rules: closed(LIGHT_FILES) },
  { files: ['prompt', ...PROMPT_FILES].map(name => `src/${name}.ts`), rules: closed([...LIGHT_FILES, ...PROMPT_FILES, ...MAP_FILES, ...HOUSE_FILES]) },
  { files: ['src/gestures.ts'], rules: closed(['gestures']) },
  { files: MAP_FILES.map(name => `src/${name}.ts`), rules: closed([...RANDOM_BASE, ...MAP_FILES, 'random/biomes', 'random/chance', 'random/grid', 'random/reach', 'random/world']) },
  { files: HOUSE_FILES.map(name => `src/${name}.ts`), rules: closed(['answer-schema', 'answer-values', 'house-room', 'room-kinds', 'room-things', 'room-ways', 'tile-values', ...HOUSE_FILES]) },
  ...[['./', RANDOM_BASE.map(name => `src/${name}.ts`)], ['../', ['src/random/*.ts']]].map(([from, files]) => ({
    files,
    ignores: ['**/*.spec.ts'],
    rules: imports(only('\\.{1,2}/(?!\\.\\.)'), {
      regex: `^${from.replaceAll('.', '\\.')}(?!(${RANDOM_BASE.join('|')})\\.js$)`,
      allowTypeImports: true,
      message: 'Making a map loads only `RANDOM_BASE`: not the built-in looks, which are large, nor what may differ between browsers. Use `import type`, or add the file there.',
    }),
  })),
  {
    files: ['src/rooms/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: imports(only('\\.{1,2}/(?!\\.\\.)'), {
      regex: `^\\.\\./(?!(${ROOMS_BASE.join('|')})\\.js$)`,
      allowTypeImports: true,
      message: 'Rooms load only `ROOMS_BASE`: not the built-in looks, which are large. Use `import type`, or add the file there.',
    }),
  },
  {
    files: PLAN_FILES.map(name => `src/rooms/${name}.ts`),
    rules: imports(only('\\.{1,2}/(?!\\.\\.)'), {
      regex: `^(\\.\\./(?!(${ROOMS_BASE.join('|')})\\.js$)|\\./(?!(${PLAN_FILES.join('|')})\\.js$))`,
      allowTypeImports: true,
      message: 'A plan is made without what draws it, so that it can be made where nothing is drawn. Use `import type`, or add the file to `PLAN_FILES`.',
    }),
  },
  {
    files: ['src/random/*.ts', ...PLAN_FILES.map(name => `src/rooms/${name}.ts`), ...[...RANDOM_BASE, ...MAP_FILES].map(name => `src/${name}.ts`)],
    rules: {
      'no-restricted-properties': ['error', ...VARYING_MATH.map(property => ({ object: 'Math', property, message: 'Browsers differ in its last digit, and a map is to be the same in all of them.' }))],
      'no-restricted-syntax': ['error', ...['BinaryExpression[operator="**"]', 'AssignmentExpression[operator="**="]'].map(selector => ({ selector, message: 'Browsers differ in the last digit of a power; multiply.' }))],
    },
  },
]);
