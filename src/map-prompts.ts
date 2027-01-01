import { JSON_ONLY, allOf, oneOf, text, whole } from './answer-schema.js';
import type { GridSize } from './hex-layout.js';
import type { RegionKind, StyleId } from './styles.js';
import { assertWhole } from './tile-values.js';

/** The kinds of terrain a model lays a map out of: all of a region but the track, which `road` stands for, and the bridge, the ferry, the city, the villas and the manor, of which models are not told. */
export type MapKind = Exclude<RegionKind, 'track' | 'bridge' | 'ferry' | 'city' | 'villas' | 'manor'>;

/** What a model calls a kind of terrain. It would put mere `snow` wherever there are mountains with snow on them, so that goes by a name without the word. */
type KindName = Exclude<MapKind, 'snow'> | 'tundra';

/** The kind that a model calls `name`. */
export function kindNamed(name: KindName): MapKind {
  return name === 'tundra' ? 'snow' : name;
}

/** What each kind of terrain is, to a model, by its name for it. */
export const KIND_SUBJECTS: Readonly<Record<KindName, string>> = {
  grass: 'open grassland, meadow, steppe',
  farmland: 'cultivated fields, crops',
  forest: 'trees covering the ground',
  hills: 'rolling or raised land',
  mountain: 'peaks and steep rock, bare or snow-capped',
  road: 'a road, track or path',
  town: 'houses or other dwellings',
  industry: 'factories, mines, machinery',
  ruins: 'broken, abandoned structures',
  structure: 'one huge building: a palace, a fortress, a giant tower',
  wall: 'a long wall or rampart',
  gate: 'a gate in a wall',
  sea: 'open salt water',
  lake: 'still fresh water',
  river: 'running water, a canal',
  beach: 'sand or shingle by water',
  desert: 'dry sand',
  tundra: 'level land under snow or ice',
  swamp: 'wet ground, marsh',
  barren: 'bare earth or rock with almost nothing on it',
  void: 'empty space, an abyss',
};

/** What each style looks like. */
export const STYLE_SUBJECTS: Readonly<Record<StyleId, string>> = {
  medieval: 'medieval fantasy: stone castles, timbered houses',
  eastern: 'old East Asia: curved tiled roofs, pagodas',
  xianxia: 'realm of the immortals: jade palaces above the clouds',
  oasis: 'desert kingdom: mud-brick houses, golden domes',
  steampunk: 'steam age: brass machines, brick chimneys, airships',
  western: 'the American West: dusty main streets, ranches, mining camps',
  modern: 'the present day: asphalt, concrete, blocks of flats',
  cyberpunk: 'neon megacity: dark glass towers, glowing signs',
  space: 'far future: smooth domes, laboratories, spaceships',
  colony: 'settlers on another planet: white modules, solar panels',
  wasteland: 'after the collapse: shacks of rust and scrap',
  gothic: 'dark gothic: black spires, gargoyles',
  infernal: 'realm of demons: forts of obsidian and horns',
  ironfaith: 'holy war in the far future: iron cathedrals, decaying machines, crusader fleets',
};

/** The shapes a thing is put on a map in, and what its points are in each. */
export const SHAPE_RULES = {
  area: 'a patch of land, water, forest, fields or town. points are its corners, one after the other around it, 2 to 8 of them. Two opposite corners are enough for a plain one.',
  path: 'a line one cell wide, for rivers, roads and walls. points are what it runs through, in order, 2 to 8 of them. The first and the last lie in what it joins, or on the edge of the map where it leaves it.',
  ring: 'a closed line one cell wide, for the wall around a town. points are its corners, as for an area.',
  spot: 'one cell, for a single building or a gate. points is that cell.',
} as const;
export type MapShape = keyof typeof SHAPE_RULES;

/** The most things a map is laid out with. */
export const MOST_THINGS = 24;

const listed = (subjects: Readonly<Record<string, string>>) => Object.entries(subjects).map(([key, subject]) => `  ${key}: ${subject}`).join('\n');

/** What to ask a model for a map of `cols` × `rows` cells with: the system message, and the JSON Schema of its answer. The user message is what the map is to show, in anybody's words. */
export function mapPrompt({ cols, rows }: GridSize): { readonly system: string; readonly schema: object } {
  assertWhole({ cols, rows }, 1);
  return {
    system: `You lay out a game map that shows what the player asks for. The map is a grid of ${cols} columns and ${rows} rows. x counts the columns from 0 in the west to ${cols - 1} in the east, y counts the rows from 0 in the north to ${rows - 1} in the south.
First write "plan": two or three short sentences saying what lies where and what is joined to what.
style: how the buildings look.
${listed(STYLE_SUBJECTS)}
base: the terrain that fills the whole map at first.
things: what is put on it, 3 to ${MOST_THINGS} of them. Each has:
- what: what it is, in a few words.
- terrain: one of
${listed(KIND_SUBJECTS)}
- shape:
${listed(SHAPE_RULES)}
Everything the player asks for is on the map, where they ask for it, and is large enough to be seen: a town is 3 to 6 cells wide.
${JSON_ONLY}`,
    schema: allOf({
      plan: text(400),
      style: oneOf(Object.keys(STYLE_SUBJECTS)),
      base: oneOf(Object.keys(KIND_SUBJECTS)),
      things: {
        type: 'array',
        minItems: 3,
        maxItems: MOST_THINGS,
        items: allOf({
          what: text(60),
          terrain: oneOf(Object.keys(KIND_SUBJECTS)),
          shape: oneOf(Object.keys(SHAPE_RULES)),
          // `points` has no most: Gemini refuses this schema with one. `mapFromAnswer` cuts it.
          points: { type: 'array', minItems: 1, items: allOf({ x: whole(0, cols - 1), y: whole(0, rows - 1) }) },
        }),
      },
    }),
  };
}
