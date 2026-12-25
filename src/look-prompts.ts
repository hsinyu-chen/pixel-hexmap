import { TILE_PIECES, type TilePiece } from './tile-pieces.js';
import { BOX_SHAPES, TILE_LIMITS, TILE_PARAMS, TILE_PATTERNS } from './tile-recipe.js';

/** How a model makes a look: put together from the ready-made pictures, or drawn from shapes. */
export type LookWay = 'parts' | 'shapes';

const JSON_ONLY = 'Answer with the JSON object only. The first character of your answer is {.';

/** What each ready-made part looks like. */
const PART_SUBJECTS: Readonly<Record<TilePiece, string>> = {
  tree: 'round leafy tree',
  pine: 'conifer',
  blossom_tree: 'tree covered in flowers',
  bare_tree: 'tree without leaves',
  twisted_tree: 'gnarled dark tree',
  fallen_trunk: 'log on the ground',
  bamboo: 'tall thin stalks',
  bush: 'low bush with bright dots',
  tuft: 'tuft of grass',
  reeds: 'upright reeds',
  flowers: 'small flowers',
  crops: 'row of plants',
  cactus: 'cactus',
  lotus: 'round floating leaves',
  mushrooms: 'group of mushrooms',
  umbrella_tree: 'tall stalk under a wide flat cap',
  bulb_tree: 'tall stalk with a ball on top',
  spore_pod: 'round fleshy pod',
  rock: 'small stone',
  boulder: 'large stone',
  standing_rock: 'tall pointed rock',
  drifting_rock: 'rock floating in the air',
  crater: 'round pit',
  crystals: 'group of tall crystals',
  leaning_crystals: 'slanting crystals',
  skull: 'human skull',
  horned_skull: 'animal skull with horns',
  standing_stones: 'group of upright stones',
  broken_column: 'broken pillar',
  broken_wall: 'ruined wall',
  rubble: 'heap of broken stone',
  graves: 'gravestones',
  lantern: 'stone lantern with a light',
  house: 'small house; the colour is its roof',
  tower: 'tall tower',
  hut: 'shabby hut',
  dome: 'domed building',
  barrel: 'barrel',
  jars: 'clay jars',
  burning_drum: 'fire in a drum',
  gear: 'large cogwheel',
  pipes: 'metal pipes',
  tanks: 'round storage tanks',
  console: 'control desk with a screen',
  hatch: 'round metal hatch',
  scrap: 'pieces of metal',
  reactor: 'glowing machine',
};

/** The words a model gives a terrain's height in, and the `height` of the recipe each stands for. */
export const HEIGHT_WORDS: Readonly<Record<string, number>> = { low: 2, middle: 5, high: 7 };
/** The words a model says how many of a thing there are in, and the `amount` of the recipe each stands for. */
export const AMOUNT_WORDS: Readonly<Record<string, number>> = { few: 1, some: 3, many: 5 };
/** The answer for a ground no pattern runs over. */
export const NO_PATTERN = 'none';
/** The most shapes a thing is drawn from. */
export const MOST_SHAPES = 8;

const LOOK_FIRST = 'First write "look": one short sentence saying what a player sees there.';
/** What a model is told about the `edge` of a terrain, for a prompt of your own that asks for that alone. */
export const EDGE_RULE = 'edge: how the outline of the ground runs. straight when people built or cut the ground itself to a clean line: paving, rails, lined channels. normal for everything else, and for a track worn by use.';
const GROUND_RULES = `Ground: ground_color is its main colour. pattern in pattern_color runs over it: grains, blotches (soft patches), waves (ripples), cracks (thin branching lines), bricks, plates (square plates), stripes, dots, or none. liquid is true when the ground itself is something that flows. height: where two terrains meet, the higher one overlaps the lower one; low for water and sand, middle for grass, high for a forest. ${EDGE_RULE}`;
// Without a sentence on the format half of the colours come back as words.
const COLOUR_RULE = 'Every colour is a # and six hexadecimal digits, never a word.';

const PARTS_SYSTEM = `You put together the picture of one terrain of a top-down pixel-art map from ready-made parts. The game scatters the parts over the ground.
${LOOK_FIRST}
${GROUND_RULES}
Things: 1 to 3 parts that stand on it. Take the parts whose outline comes closest to what the terrain is known for, and give each the colour its largest surface should have; the colour can turn a part into something else of the same outline. The things must stand out from the ground in brightness. amount: few, some or many.
Parts:
${TILE_PIECES.map(part => `- ${part}: ${PART_SUBJECTS[part]}`).join('\n')}
When the parts it has now are given, the terrain is being done anew and has to look different: use other parts than those. Keep one of them, in another colour, only when no other part shows what the terrain is known for.
${COLOUR_RULE}
${JSON_ONLY}`;

const SHAPES_SYSTEM = `You draw one terrain of a top-down pixel-art map, like a tile in a retro role-playing game. One cell of the map is 24 x 24 pixels. The game scatters the things you draw over the ground, shades every shape with light from the upper left and outlines every thing.
${LOOK_FIRST}
${GROUND_RULES}
Things: 1 to 3 things that stand on it. Each has its own canvas, width 5 to 20 and height 5 to 22 pixels, 0,0 at the upper left, y down; it stands on the bottom edge of its canvas, so its lowest shape reaches y = height. A tree or another tall thing fills about 14 x 18, a small stone 6 x 5. Shapes, each in a box x, y, w, h: rect, ellipse, dome (upper half of an ellipse), triangle (point up), triangle_down, diamond, line (from x, y to x+w, y+h). glow is true for a part that gives light. Paint the back parts first and the front parts last. Use 2 to ${MOST_SHAPES} shapes with different colours for different parts. The things must stand out from the ground in brightness. amount: few, some or many.
${COLOUR_RULE}
${JSON_ONLY}`;

const colour = { type: 'string', maxLength: 7 };
const oneOf = (values: readonly string[]) => ({ type: 'string', enum: values });
const whole = (minimum: number, maximum: number) => ({ type: 'integer', minimum, maximum });
const allOf = (properties: Readonly<Record<string, object>>) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

/** The answer for one terrain: its ground, and one to three `thing`s that stand on it. */
const lookSchema = (thing: object) => allOf({
  look: { type: 'string', maxLength: 200 },
  ground_color: colour,
  pattern: oneOf([...TILE_PATTERNS, NO_PATTERN]),
  pattern_color: colour,
  liquid: { type: 'boolean' },
  height: oneOf(Object.keys(HEIGHT_WORDS)),
  edge: oneOf(TILE_PARAMS.edge),
  things: { type: 'array', minItems: 1, maxItems: TILE_LIMITS.props, items: thing },
});

const AMOUNT = oneOf(Object.keys(AMOUNT_WORDS));
const SHAPE = allOf({ kind: oneOf(BOX_SHAPES), x: whole(0, 20), y: whole(0, 22), w: whole(1, 20), h: whole(0, 22), color: colour, glow: { type: 'boolean' } });

/** What to ask a model for the look of one terrain with: the system message, and the JSON Schema of its answer. */
export const LOOK_PROMPTS: Readonly<Record<LookWay, { readonly system: string; readonly schema: object }>> = {
  parts: {
    system: PARTS_SYSTEM,
    schema: lookSchema(allOf({ part: oneOf(TILE_PIECES), color: colour, amount: AMOUNT })),
  },
  shapes: {
    system: SHAPES_SYSTEM,
    // `shapes` has no length: Gemini refuses a list with one inside another. `lookFromAnswer` cuts it.
    schema: lookSchema(allOf({ name: { type: 'string', maxLength: 40 }, width: whole(5, 20), height: whole(5, 22), amount: AMOUNT, shapes: { type: 'array', items: SHAPE } })),
  },
};

/** The user message that asks for the look of a terrain: its name, what it is like, and for `parts` those its look has now, to get others. */
export function lookQuestion({ name, desc, partsNow = [] }: { readonly name: string; readonly desc?: string; readonly partsNow?: readonly TilePiece[] }): string {
  return `Terrain: ${name}${desc ? `\n${desc}` : ''}${partsNow.length > 0 ? `\n\nParts it has now: ${[...new Set(partsNow)].join(', ')}` : ''}`;
}
