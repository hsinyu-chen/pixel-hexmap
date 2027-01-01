import { isAbsent } from './tile-fields.js';

/** The side of a cell a recipe's sizes count on, in pixels. */
export const CELL_SIDE = 24;

export const TILE_PATTERNS = ['grains', 'blotches', 'waves', 'cracks', 'bricks', 'plates', 'stripes', 'dots'] as const;
export type TilePattern = typeof TILE_PATTERNS[number];

/** The kinds of shapes that fill their box. */
export const FILLED_SHAPES = ['rect', 'ellipse', 'dome', 'triangle', 'triangle_down', 'diamond'] as const;
export const BOX_SHAPES = [...FILLED_SHAPES, 'line'] as const;
export type BoxShapeKind = typeof BOX_SHAPES[number];

/** What the buildings of a city can be: with a pitched roof, about half of them their gable to the front; with a flat one; or high, the more so the further inside, with flat roofs or as spires. */
export const BUILDING_FORMS = ['gabled', 'curved', 'flat', 'tower', 'spire'] as const;
export type BuildingForm = typeof BUILDING_FORMS[number];

/** What a bridge can be: planks on posts, on ropes or on boats; arches of stone; a level deck on piers; one between two trusses; or one that hangs on a curved cable or on straight ones. */
export const BRIDGE_FORMS = ['planks', 'rope', 'boats', 'arches', 'beams', 'truss', 'cables', 'stays'] as const;
export type BridgeForm = typeof BRIDGE_FORMS[number];

/** What stands at both sides of the ends of a large bridge, and with it what goes over the way between them. */
export const BRIDGE_ENDS = ['turrets', 'spires', 'domes', 'horns', 'gates', 'clocks', 'posts', 'beacons', 'scrap'] as const;
export type BridgeEnds = typeof BRIDGE_ENDS[number];

/** What stands over the way in the middle of a large bridge of stone, or hangs at the pylons of one with cables. */
export const BRIDGE_MIDDLES = ['pavilion', 'kiosk', 'signs'] as const;
export type BridgeMiddle = typeof BRIDGE_MIDDLES[number];

/** What stands on the piers of a large bridge. */
export const BRIDGE_PIERS = ['turrets', 'statues', 'flags'] as const;
export type BridgePiers = typeof BRIDGE_PIERS[number];

/** What the boat of a ferry can be: one with a square sail or a slanted one; under a round canopy or a roof on posts; a steamer; a raft with a hut; a motor boat; a slender one with a high bow; or a round one under a dome. */
export const FERRY_FORMS = ['sail', 'lateen', 'canopy', 'pavilion', 'steam', 'raft', 'motor', 'gondola', 'pod'] as const;
export type FerryForm = typeof FERRY_FORMS[number];

/** The most of each part a recipe keeps; what is over is left out. */
export const TILE_LIMITS = { layers: 6, props: 3, plots: 16, shapes: 12, side: CELL_SIDE, gateSide: 32, colors: 12 } as const;

export const MAX_LEVEL = 9;
/** The least width of a strip that lies flat, in tenths of a cell: of a narrower one hardly any ground would show. */
export const MIN_STRIP = 2;

/** What can be changed of any look with a word. */
export const TILE_PARAMS = {
  /** How many props stand on it, how narrow the lanes of a city are, and how many of its plots are taken. */
  density: ['sparse', 'normal', 'dense'],
  /** How large its props, its buildings, its plots and its bridge are. */
  size: ['small', 'normal', 'large'],
  /** Whether its props and its buildings are scattered, in rows or one to a cell. */
  layout: ['scattered', 'rows', 'each'],
  /** Whether its props stand on the land around the terrain or on its own ground. */
  land: ['around', 'own'],
  /** The tone of all its colours. */
  tone: ['normal', 'dark', 'pale', 'warm', 'cold'],
  /** Whether its edges run straight or wander. */
  edge: ['normal', 'straight'],
  /** How wide a strip is that is no wall. */
  width: ['narrow', 'normal', 'wide', 'highway'],
  /** What a wall or the gate in one is made of, in place of its own ground and strip or pictures: `normal` leaves it as it is. */
  material: ['normal', 'wood', 'hedge', 'iron', 'wire'],
  /** Whether the lines along a road show; without it they do where its edges are straight. */
  markings: ['none', 'drawn'],
  /** How a road, a track or a river runs between mountains: up along their sides, or flat as anywhere else. Without it a road and a track go up, and a liquid lies flat, but for the river that each style has. */
  climb: ['natural', 'level'],
  /** How far it spills over the land beside it: along a straight border it covers about a sixth, three tenths or two fifths of each cell there, and less where it splashes. */
  spill: ['none', 'slight', 'wide', 'far'],
  /** How much of what it spills breaks off into pieces of its own. */
  splash: ['none', 'some', 'much'],
  /** What the edge of what it spills is like: as it comes, or made of round pieces or of angular ones. */
  fringe: ['natural', 'round', 'angular'],
  /** What floats over it, drawn as the style has it. */
  above: ['none', 'clouds', 'rain', 'snow', 'smoke', 'birds', 'lights'],
} as const;
export type TileParam = keyof typeof TILE_PARAMS;
export type TileParamValues = { readonly [P in keyof typeof TILE_PARAMS]: typeof TILE_PARAMS[P][number] };
/** One left out is as the look has it, and as `paramsOf` says where that leaves it out too. */
export type TileParams = Partial<TileParamValues>;
export const TILE_PARAM_KEYS = Object.keys(TILE_PARAMS) as readonly TileParam[];

export type AboveWord = TileParamValues['above'];
/** Each kind of thing that can float over a terrain, and the word it goes by. */
export const ABOVE_WORDS = {
  ribbons: 'clouds', puffs: 'clouds', streaks: 'clouds', rain: 'rain', snow: 'snow', smoke: 'smoke', birds: 'birds', drones: 'birds', lights: 'lights',
} as const satisfies Readonly<Record<string, AboveWord>>;
export type AboveKind = keyof typeof ABOVE_WORDS;

/** The parameters that `params` names. */
export function namedParams(params: TileParams): TileParams {
  return Object.fromEntries(TILE_PARAM_KEYS.filter(key => !isAbsent(params[key])).map(key => [key, params[key]]));
}
