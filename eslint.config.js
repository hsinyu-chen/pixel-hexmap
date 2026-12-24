// @ts-check
import eslint from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

/** The files behind the light entry, `src/index.ts`. */
const LIGHT_FILES = ['hex-layout', 'hex-map', 'terrain-tile', 'tile-pieces', 'tile-recipe', 'tile-sets', 'tile-values'];

/** Bars every import but those `allowed`, a regular expression of how they start. */
const only = allowed => ({
  regex: `^(?!${allowed})`,
  message: 'The package has no dependencies: import nothing from outside `src`, and `vitest` only for tests.',
});

const imports = (...patterns) => ({ '@typescript-eslint/no-restricted-imports': ['error', { patterns }] });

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
  {
    files: ['index', ...LIGHT_FILES].map(name => `src/${name}.ts`),
    rules: imports(only('\\./'), {
      regex: `^\\./(?!(${LIGHT_FILES.join('|')})\\.js$)`,
      allowTypeImports: true,
      message: 'The light entry never loads the built-in looks, which are large. Use `import type`, or export what draws from `src/draw.ts`.',
    }),
  },
]);
