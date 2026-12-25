import { AMOUNT_WORDS, HEIGHT_WORDS, MOST_SHAPES, NO_PATTERN, type LookWay } from './look-prompts.js';
import { colorOf, lightness, mixed, rgbOf, type Rgb } from './tile-pixels.js';
import { BOX_SHAPES, TILE_SIDE, readTileRecipe, type TileLayer, type TileProp, type WrittenRecipe } from './tile-recipe.js';
import { drawSprite } from './tile-sprite.js';
import { SHADOW } from './tile-summits.js';
import { isRecord } from './tile-values.js';

type Raw = Readonly<Record<string, unknown>>;

const DARKER: Rgb = [0, 0, 0];
const LIGHTER: Rgb = [255, 255, 240];

/** The fewest pixels a drawn thing is made out by, the light around it included. */
const LEAST_PIXELS = 8;
/** A pixel is lost in the ground when it differs from the ground's colour by no more than both: in lightness, and in the distance of the two colours. */
const LOST_LIGHTNESS = 25;
const LOST_DISTANCE = 60;
/** The share of lost pixels from which on the whole thing is. */
const LOST_SHARE = 0.75;

/** The prop a thing of an answer describes, of what the prompt asks for and nothing else. */
const PROP_OF: Readonly<Record<LookWay, (thing: Raw) => Raw>> = {
  parts: ({ part, color, amount }) => ({ part, color, amount: valueOf(AMOUNT_WORDS, amount) }),
  shapes: ({ name, width, height, amount, shapes }) => ({ name, width, height, amount: valueOf(AMOUNT_WORDS, amount), shapes: boxShapesOf(shapes) }),
};

/** A look as a model described it. */
export interface PlannedLook {
  /** `props` may be empty: nothing on it could be read, or made out on its ground. */
  readonly recipe: WrittenRecipe;
  /** What one sees there, in the words of the model; empty where it wrote none. */
  readonly look: string;
}

/**
 * The look that `answer`, the parsed answer of a model asked with `LOOK_PROMPTS[way]`, describes. What cannot be read is left out, and so is a drawn
 * thing that nobody could make out on its ground. Null only without a ground colour that can be read.
 */
export function lookFromAnswer(answer: unknown, way: LookWay): PlannedLook | null {
  if (!isRecord(answer)) return null;
  const { look, ground_color, pattern, pattern_color, liquid, height, edge, things } = answer;
  const { recipe } = readTileRecipe({
    height: valueOf(HEIGHT_WORDS, height),
    liquid,
    ...(edge !== 'normal' && { edge }),
    ground: { base: ground_color, layers: pattern === NO_PATTERN ? [] : [{ pattern, color: pattern_color, size: 6, amount: 3 }] },
    props: Array.isArray(things) ? things.filter(isRecord).map(PROP_OF[way]) : [],
  });
  if (!recipe) return null;
  const { base, layers } = recipe.ground;
  return {
    recipe: {
      ...recipe,
      ground: { base, layers: [...grainOf(base), ...layers] },
      // The ready-made parts are shaded and outlined to stand out.
      props: recipe.props.filter(prop => 'part' in prop || standsOut(prop, rgbOf(base))),
    },
    look: typeof look === 'string' ? look.trim() : '',
  };
}

/** Those of `shapes` that the prompt offers, as many as it allows; undefined when it is no list. */
function boxShapesOf(shapes: unknown): unknown[] | undefined {
  return Array.isArray(shapes) ? shapes.filter(shape => isRecord(shape) && BOX_SHAPES.some(kind => kind === shape['kind'])).slice(0, MOST_SHAPES) : undefined;
}

/** Soft patches and grains a little darker and lighter than `base`. */
function grainOf(base: string): TileLayer[] {
  const dark = colorOf(mixed(rgbOf(base), DARKER, 0.13));
  const light = colorOf(mixed(rgbOf(base), LIGHTER, 0.11));
  return [
    { pattern: 'blotches', color: dark, size: 5, amount: 1 },
    { pattern: 'blotches', color: light, size: 5, amount: 1 },
    { pattern: 'grains', color: dark, size: 1, amount: 2 },
    { pattern: 'grains', color: light, size: 1, amount: 1 },
  ];
}

/** What `word` stands for in `words`; undefined for one that is not among them. */
function valueOf(words: Readonly<Record<string, number>>, word: unknown): number | undefined {
  return typeof word === 'string' && Object.hasOwn(words, word) ? words[word] : undefined;
}

/** Whether `prop` can be made out on ground of the colour `ground`. */
function standsOut(prop: TileProp, ground: Rgb): boolean {
  const { data } = drawSprite(prop, ground, TILE_SIDE).pixels;
  let shown = 0;
  let solid = 0;
  let lost = 0;
  for (let at = 0; at < data.length; at += 4) {
    const color: Rgb = [data[at], data[at + 1], data[at + 2]];
    const alpha = data[at + 3];
    if (alpha === 0 || (alpha < 255 && color.every((part, i) => part === SHADOW[i]))) continue;
    shown++;
    if (alpha < 255) continue;
    solid++;
    if (isLost(color, ground)) lost++;
  }
  return shown >= LEAST_PIXELS && lost < solid * LOST_SHARE;
}

function isLost(color: Rgb, ground: Rgb): boolean {
  const distance = Math.hypot(...color.map((part, i) => part - ground[i]));
  return Math.abs(lightness(color) - lightness(ground)) <= LOST_LIGHTNESS && distance <= LOST_DISTANCE;
}
