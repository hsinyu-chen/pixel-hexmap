// Writes the JSON Schema of a recipe from the fields the package reads and what their types say of them: `npm run schema`.
import { writeFileSync } from 'node:fs';
import { RECIPE_SCHEMA } from '../dist/tile-recipe.js';
import { withWords } from './schema-words.ts';

writeFileSync('recipe.schema.json', `${JSON.stringify(withWords(RECIPE_SCHEMA), null, 2)}\n`);
