import type { TileParam, TileParamValues } from 'pixel-hexmap';
import type { Land } from 'pixel-hexmap/random';
import type { LookWay } from 'pixel-hexmap/prompt';
import type { Origin } from '../blocks';
import type { SliderKey } from '../map-maker/map-maker';
import type { StyleId, Tool } from '../map-state';
import type { FailureKind } from '../models/failure';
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

  describe: 'Describe a block',
  describeHelp: 'Connect a language model of your own, and it makes a new block from a sentence you type. The model can run on your computer or at a service on the web.',
  connect: 'Connect a model',
  example: 'For example: a desert of glowing glass',
  way: 'Made from',
  ways: { parts: 'Ready-made pictures', shapes: 'Shapes it draws' } satisfies NamesOf<LookWay>,
  wayHelp: 'Small models do better with ready-made pictures.',
  model: 'Model',
  modelSettings: 'Model settings',
  draw: 'Draw it',
  stop: 'Stop',
  asking: 'The model is making your block.',
  thinkingFor: (seconds: number) => `Thinking, ${seconds} s`,
  drawingFor: (seconds: number) => `Drawing, ${seconds} s`,
  made: (block: string) => `“${block}” is added to your blocks.`,
  modelSays: (look: string) => `The model says: ${look}`,
  noRoom: 'The model made your block, but there was no room left for it.',
  dropped: 'You opened another map, so the block for the one before was given up.',
  serviceSays: (text: string) => `It said: ${text}`,
  failures: (page: string) => {
    const noServer = `Your model did not answer. Check that it is running and that its address in the settings is right. It also has to let this page in: in LM Studio turn on CORS, for Ollama set OLLAMA_ORIGINS to ${page}.`;
    return {
      noServer,
      noServerFromWeb: `${noServer} Chrome and Edge ask you first whether this page may reach your network. Firefox only lets it reach localhost, and Safari does not let it at all.`,
      noService: 'The service did not answer. Check its address in the settings and your internet connection. Some services do not let web pages in.',
      incomplete: 'Something is missing in the settings: the address of the service, or your key. Open the model settings and fill it in.',
      refused: 'The service did not accept your key, or it needs one. Check the key in the model settings.',
      locked: 'This server wants a key. Connect it as “OpenAI-compatible” in the model settings: that has a place for one. Its address then ends in /v1.',
      service: 'The service could not do it. Check the address and the name of the model in the settings, or try again later.',
      empty: 'The model answered with nothing. Try again, or use other words. If that does not help, check the address and the name of the model in the settings.',
      cut: 'The answer was cut off because it got too long. In the model settings, raise “Max Tokens” or leave it empty, or let the model think less.',
      broken: 'The connection was lost in the middle of the answer. Try again.',
      endless: 'The model kept writing without an end, so it was stopped. Try again, or use a larger model.',
      unreadable: 'The answer of the model could not be read. Try again, or use a larger model.',
      gone: 'The settings of this model are no longer there. Choose another model, or connect one.',
      notLoaded: 'A part of this page did not load. Check your internet connection, reload the page and try again.',
    } satisfies NamesOf<FailureKind>;
  },
  aboutKeys: 'Your key, your words and the cost',
  keyNotes: (host: string) => [
    `Your key is kept in this browser as plain text. Other pages at ${host} can read it.`,
    'Your key and the words you type go straight to the service you choose.',
    'You pay for what the service charges. A key with a spending limit is safer.',
    'A link you share holds neither your key nor these settings. It does hold the names of your blocks, and a new block is named after your words.',
  ],
  notKept: 'This browser keeps nothing for this page, so what you type in the settings would be lost. Allow this page to store data in the settings of the browser, then reload the page.',
  goOn: 'Go on',
  cancel: 'Cancel',
  loading: 'Loading…',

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
