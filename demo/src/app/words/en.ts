import type { TileParam, TileParamValues } from 'pixel-hexmap';
import type { Land } from 'pixel-hexmap/random';
import type { Origin } from '../blocks';
import type { SliderKey } from '../map-maker/map-maker';
import type { StyleId, Tool } from '../map-state';
import type { RandomSettings } from '../random-map';
import type { StartMapId } from '../start-maps';

type NamesOf<K extends string> = Record<K, string>;

/** All that the page says in English, where kinds and styles go by the names the package has for them. Text between two backticks is shown as code. */
export const EN = {
  title: 'pixel-hexmap: pixel-art hexagon maps from plain data',
  intro: 'Hexagon maps in pixel art, drawn from plain data. Paint on this one.',
  savePicture: 'Save picture',
  copyLink: 'Copy link',

  map: 'Map',
  view: 'View',
  fog: 'Fog',
  movingWater: 'Moving water',
  lessMotion: ' (off: your system asks for less motion)',
  gridLines: 'Grid lines',
  clickTo: 'Click to',
  tools: { explore: 'walk', paint: 'paint' } satisfies NamesOf<Tool>,
  startWith: 'Start with another map',
  startMaps: { island: 'Island', village: 'Village' } satisfies NamesOf<StartMapId>,
  random: 'Random',
  undo: 'Undo',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  mapKeys: (task: string) => `The arrow keys go from cell to cell, Enter does this there: ${task}.`,
  goThere: 'go there',
  paintWith: (block: string) => `paint “${block}”`,
  cell: (col: number, row: number, what: string) => `Column ${col}, row ${row}: ${what}`,
  unseen: 'not seen yet',
  notPainted: 'This browser could not paint the map.',

  sidebar: 'Blocks, map and style',
  tabs: { paint: 'Paint', map: 'Map', style: 'Style', recipe: 'Recipe' },

  kinds: {
    grass: 'Grass', farmland: 'Farmland', garden: 'Garden', forest: 'Forest', hills: 'Hills', mountain: 'Mountain', road: 'Road', track: 'Track', square: 'Square',
    town: 'Town', structure: 'Structure', wall: 'Wall', gate: 'Gate', fence: 'Fence', graveyard: 'Graveyard', industry: 'Industry', ruins: 'Ruins',
    sea: 'Sea', lake: 'Lake', river: 'River', beach: 'Beach', desert: 'Desert', snow: 'Snow', swamp: 'Swamp', barren: 'Barren', void: 'Void',
    vineyard: 'Vineyard', recipe: 'New block',
  } satisfies NamesOf<Origin>,

  choose: 'Choose a block, then paint with it on the map.',
  blocks: 'Block to paint with',
  name: 'Name',
  copy: 'Copy block',
  remove: 'Remove block',
  editRecipe: 'Edit its recipe',
  copyHelp: 'A copy is one more block with settings of its own, such as a sparse forest beside a dense one.',
  full: (most: number) => `You have added ${most} blocks, and there is room for no more. Remove one to add another.`,
  copied: (block: string) => `“${block}” is added. Its settings change no other block.`,
  removed: (block: string, instead: string) => `“${block}” is removed. Its cells are “${instead}” now.`,
  everyOne: (block: string) => `Every “${block}” on the map`,
  reset: 'Reset',
  settings: { set: 'Style', density: 'Density', size: 'Size', layout: 'Layout', land: 'Ground', tone: 'Colours', edge: 'Edges', width: 'Width', markings: 'Markings' } satisfies NamesOf<TileParam | 'set'>,
  values: {
    density: { sparse: 'Sparse', normal: 'Normal', dense: 'Dense' },
    size: { small: 'Small', normal: 'Normal', large: 'Large' },
    layout: { scattered: 'Scattered', rows: 'In rows', each: 'One to a cell' },
    land: { around: 'The land around it', own: 'Its own' },
    tone: { normal: 'Normal', dark: 'Dark', pale: 'Pale', warm: 'Warm', cold: 'Cold' },
    edge: { normal: 'Natural', straight: 'Straight' },
    width: { narrow: 'Narrow', normal: 'Normal', wide: 'Wide', highway: 'Highway' },
    markings: { none: 'None', drawn: 'Drawn' },
  } satisfies { [P in TileParam]: NamesOf<TileParamValues[P]> },
  asTheMap: 'Same as the map',

  randomMap: 'Random map',
  another: 'Another map',
  seed: 'Seed',
  randomHelp: 'Every change makes a new map, and Undo brings the one before back. The same seed with the same settings always gives the same map.',
  land: 'Land',
  lands: { island: 'Island', archipelago: 'Archipelago', continent: 'Continent', inland: 'Inland' } satisfies NamesOf<Land>,
  climate: 'Climate',
  climates: { temperate: 'Temperate', arctic: 'Arctic', desert: 'Desert', tropical: 'Tropical', swampy: 'Swampy', alpine: 'Alpine', own: 'My own' } satisfies NamesOf<RandomSettings['climate']>,
  sliders: {
    temperature: { name: 'Warmth', low: 'Cold', high: 'Hot' },
    moisture: { name: 'Wetness', low: 'Dry', high: 'Wet' },
    mountains: { name: 'Mountains', low: 'None', high: 'Many' },
    towns: { name: 'Towns', low: 'None', high: 'Many' },
  } satisfies Record<SliderKey, NamesOf<'name' | 'low' | 'high'>>,
  mapInCode: 'This map in code',
  settingsInCode: 'These settings in code',
  codeLacks: 'Your changed blocks and the style are not in it.',
  copyCode: 'Copy code',
  codeCopied: 'The code is copied.',
  codeNotCopied: 'This browser did not copy the code. Select it and copy it yourself.',

  mapStyle: 'Style of the map',
  styles: {
    medieval: 'Medieval', eastern: 'Eastern', xianxia: 'Xianxia', oasis: 'Oasis', steampunk: 'Steampunk', western: 'Western', modern: 'Modern',
    cyberpunk: 'Cyberpunk', space: 'Space', colony: 'Colony', wasteland: 'Wasteland', gothic: 'Gothic', infernal: 'Infernal', parchment: 'Parchment',
  } satisfies NamesOf<StyleId>,
  parchmentNote: '“Parchment” does not come with the package: it is the example in the README of a style that you write yourself.',
  cellIs: 'One cell is',
  scales: { region: 'a stretch of land', village: 'one house' },

  recipeOf: (block: string) => `Recipe of “${block}”`,
  recipeHelp: 'A recipe is JSON that says how a block looks: its ground, and up to three things that stand on it. The map follows as you type. To edit another block, choose it under Paint.',
  builtinRecipe: (block: string) => `“${block}” uses a picture that comes with the package. To change every detail, start a new block from its recipe: “${block}” stays as it is, and the new block looks the same in every style.`,
  copyAsRecipe: 'New block from its recipe',
  recipeLabel: 'Recipe, as JSON',
  noJson: (error: string) => `This is not JSON yet: ${error}`,
  lastLook: 'The map keeps the last look that could be read.',
  noProblems: 'Reads without problems.',
  pieces: (count: number) => `The ${count} pictures a \`part\` can name`,

  pictureFailed: 'This browser could not make the picture.',
  linkCopied: 'The link to this map is copied.',
  linkNotCopied: 'This browser did not copy the link. Copy it from here:',
  close: 'Close',
  linkTooLong: 'There are too many blocks for a link.',
  linkBroken: 'The map of this link could not be read; it may be cut off.',
  mapTooRich: (most: number) => `This map needs more blocks, and you can add no more than ${most}. Remove some first.`,
};

export type Words = typeof EN;
