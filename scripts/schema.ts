// Writes the JSON Schema of a recipe from the fields the package reads: `npm run schema`.
import { writeFileSync } from 'node:fs';
import { RECIPE_SCHEMA } from '../dist/tile-recipe.js';

writeFileSync('recipe.schema.json', `${JSON.stringify(RECIPE_SCHEMA, null, 2)}\n`);
