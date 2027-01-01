// Draws the pictures of the documentation and the logo and icon of the demo page, with the built package: `npm run pictures`, or only some of them, by the names of their functions: `npm run pictures houses roomKinds`.
import { writeFileSync } from 'node:fs';
import { BUILDING_KINDS, CELL_SIDE, DEFAULT_STYLE, FILTERS, PLACE_KINDS, QUARTER_KINDS, STYLE_IDS, TERRAIN_KINDS, TILE_PARAMS, TILE_PIECES, UNSEEN, centerOf, daylight, halfHeightAt, type HexMap, type KindLook, type LookKind, type MapFilter, type PlaceKind, type QuarterKind, type StyleId, type TerrainKind, type TileParamValues } from 'pixel-hexmap';
import { drawPlace, drawSprite, hexScene, outlined, paintMap, recipeOf, rgbOf, ruinOf, silhouetteOf, type Pixels, type Sprite } from 'pixel-hexmap/draw';
import { CLIMATES, closerCells, closerTown, closerWorld, randomMap, worldMap, type ClimateName, type TownLife } from 'pixel-hexmap/random';
import { ROOM_KINDS, drawFloor, housePlan, type FloorMarks, type HousePlan, type RoomKind } from 'pixel-hexmap/rooms';
import { vineyard } from '../examples/looks.ts';
import { ISLAND, VILLAGE, lettered } from '../examples/maps.ts';
import { city, realm, world } from '../examples/random.ts';
import { diner, lair, manor, tavern } from '../examples/rooms.ts';
import { scene as paperScene } from '../examples/style.ts';
import { hero } from './hero.ts';
import { LETTER_HEIGHT, Sheet, labelDots, labelWidth } from './sheet.ts';

const picture = (map: HexMap, ...filters: readonly (MapFilter | null)[]) => paintMap(hexScene(map), filters);

/** `items` in rows of `across`, each drawn by `draw` in the box of its own and named under it. */
function gallery<T>(file: string, items: readonly T[], across: number, { width, height }: { readonly width: number; readonly height: number }, lines: (item: T) => readonly string[], draw: (sheet: Sheet, item: T, left: number, top: number) => void): void {
  const [gap, lineHeight] = [12, LETTER_HEIGHT * 2 + 6];
  const label = Math.max(...items.map(item => lines(item).length)) * lineHeight + 4;
  const sheet = new Sheet(gap + across * (width + gap), gap + Math.ceil(items.length / across) * (height + label + gap));
  items.forEach((item, i) => {
    const [left, top] = [gap + i % across * (width + gap), gap + Math.floor(i / across) * (height + label + gap)];
    draw(sheet, item, left, top);
    lines(item).forEach((line, row) => sheet.label(line, left + width / 2, top + height + 6 + row * lineHeight));
  });
  sheet.save(file);
}

const PATCH = { cols: 5, rows: 4 };
const PATCH_SIZE = { width: 132, height: 108 };
/** The cells of a patch that lie in the kind it shows, by how that runs. */
const FILLED = ['.###.', '####.', '#####', '.###.'];
const RUNS: Readonly<Partial<Record<TerrainKind, readonly string[]>>> = {
  road: ['...#.', '...#.', '.###.', '#....'],
  track: ['...#.', '...#.', '.###.', '#....'],
  bridge: ['.rrr.', '.rrr.', '=###=', '.rrr.'],
  ferry: ['..=..', 'rr#rr', '..=..', '.=...'],
  river: ['.#...', '.##..', '...#.', '...##'],
  wall: ['.###.', '#..#.', '#...#', '#####'],
  fence: ['.###.', '#..#.', '#...#', '#####'],
  gate: ['.....', '.....', '##G##', '.....'],
  structure: ['.....', '.##..', '.###.', '.....'],
  manor: ['.###.', '####.', '.###.', '.....'],
  square: ['.....', '.##..', '.###.', '.....'],
};

/** A patch of grass with `kind` in it, and a river and a road where it says so. */
function patch(kind: LookKind, look: Omit<KindLook, 'kind'> = {}, rows: readonly string[] = RUNS[kind as TerrainKind] ?? FILLED, map: Partial<HexMap> = {}): HexMap {
  return { ...PATCH, cells: [...rows.join('')].map(letter => '.#Gr='.indexOf(letter)), looks: ['grass', kind === 'gate' ? 'wall' : { kind, ...look }, 'gate', 'river', 'road'], ...map };
}

function looks(): void {
  gallery('docs/looks.png', TERRAIN_KINDS, 6, PATCH_SIZE, kind => [kind], (sheet, kind, left, top) => {
    const isVillage = ['garden', 'square', 'fence', 'graveyard'].includes(kind);
    sheet.lay(picture(patch(kind, {}, undefined, isVillage ? { scale: 'village' } : {})), left, top);
  });
}

/** A corner of land with something of everything that differs most between the styles. */
const CORNER = lettered([
  '^^^ff...~~~~',
  '^^^ff...b~~~',
  '^^hhr.T..b~~',
  'hh..r.TT.b~~',
  '"=====CT.b~~',
  '"".r.TT.b~~~',
  '""..r.T.b~~~',
  '"..fr...b~~~',
]);

function styles(): void {
  const { width, height } = picture(CORNER);
  gallery('docs/styles.png', STYLE_IDS, 3, { width, height }, style => [style], (sheet, style, left, top) => sheet.lay(picture({ ...CORNER, style }), left, top));
}

/** A part of a city within its wall, and the way through the gate to its large building. */
const CITY = lettered([
  '.cccccccc',
  'cccccCccc',
  'cccccc=cc',
  'ccccc=ccc',
  '#####G###',
  '"....=..f',
]);

function cities(): void {
  const { width, height } = picture(CITY);
  gallery('docs/cities.png', STYLE_IDS, 2, { width: width * 2, height: height * 2 }, style => [style], (sheet, style, left, top) => sheet.lay(picture({ ...CITY, style }), left, top, 2));
}

/** The homes of the rich on both sides of a road. */
const RICH = lettered([
  'fvvvvv',
  'vvvvvv',
  'vvvvvv',
  '======',
  'vvvvvf',
  '.vvvvf',
]);

function villas(): void {
  const { width, height } = picture(RICH);
  gallery('docs/villas.png', STYLE_IDS, 3, { width: width * 2, height: height * 2 }, style => [style], (sheet, style, left, top) => sheet.lay(picture({ ...RICH, style }), left, top, 2));
}

/** A road over a river, and one over a strait on a bridge that turns. */
const CROSSING = [
  'T..rrrr.f',
  '.T.rrrr.f',
  '===BBBB==',
  '..rrrr..T',
  'ff.rrrr..',
];
const STRAIT = [
  'f..~~~~~~~~~~~~~~..',
  '...~~~~~~~~~~~~~~..',
  'T..~~~~~~~~~~~~~~.f',
  '.T~~~~~~~~~~~~~~~..',
  '===BBBBBBB~~~~~~~..',
  '..~~~~~~~B~~~~~~~..',
  '..~~~~~~~~B~~~~~~..',
  'f~~~~~~~~~BBBBBB===',
  '.~~~~~~~~~~~~~~~...',
  '.~~~~~~~~~~~~~~~.T.',
  '..~~~~~~~~~~~~~~..T',
];

/** A bridge of each size, large ones in other styles, and a long one, that at half the scale. */
function bridges(): void {
  const over = (rows: readonly string[], size: TileParamValues['size'], style: StyleId) => {
    const map = lettered(rows);
    return picture({ ...map, style, looks: map.looks.map(look => (look === 'bridge' ? { kind: look, size } : look)) });
  };
  const items = [
    ...TILE_PARAMS.size.map(size => ({ lines: [size, DEFAULT_STYLE], scale: 2, pixels: over(CROSSING, size, DEFAULT_STYLE) })),
    ...(['eastern', 'oasis', 'steampunk', 'modern', 'cyberpunk', 'gothic'] as const).map(style => ({ lines: ['large', style], scale: 2, pixels: over(CROSSING, 'large', style) })),
    { lines: ['large and long', 'xianxia'], scale: 1, pixels: over(STRAIT, 'large', 'xianxia') },
  ];
  const [width, height] = [items[0].pixels.width * 2, items[0].pixels.height * 2];
  gallery('docs/bridges.png', items, 2, { width, height }, ({ lines }) => lines, (sheet, { pixels, scale }, left, top) => sheet.lay(pixels, left, top, scale, (x, y) => x < width && y < height));
}

/** A road that goes on past a river with a ferry, one past a wider river with one on each side, and one that ends by the sea. */
const LANDING = lettered(['..=..', 'rrFrr', '..=..', '.=...']);
const FERRIES = { 'wide river': lettered(['..=..', 'rrFrr', 'rrFrr', '..=..']), sea: lettered(['.f~~~', '==F~~', '.~~~~', 'f~~~~']) };

/** A ferry in each style, and by wider water. */
function ferries(): void {
  const { width, height } = picture(LANDING);
  const items = [...STYLE_IDS.map(style => ({ name: style as string, map: { ...LANDING, style } })), ...Object.entries(FERRIES).map(([name, map]) => ({ name, map }))];
  gallery('docs/ferries.png', items, 4, { width: width * 2, height: height * 2 }, ({ name }) => [name], (sheet, { map }, left, top) => sheet.lay(picture(map), left, top, 2));
}

/** The middle of a village: houses, gardens and stalls around a large building, a field, a wood and a graveyard within its fence. */
const HAMLET = lettered([
  'ff.-T.|||',
  'f.-T.|gg|',
  '"oqqqT|g|',
  '"TqCq--|.',
  '"".qqToT.',
  'To.-.T..~',
  '..o-T.~~~',
]);

function hamlets(): void {
  const { width, height } = picture(HAMLET);
  gallery('docs/villages.png', STYLE_IDS, 2, { width: width * 2, height: height * 2 }, style => [style], (sheet, style, left, top) => sheet.lay(picture({ ...HAMLET, style, scale: 'village' }), left, top, 2));
}

function buildings(): void {
  const { width, height } = PATCH_SIZE;
  const on = { cols: 4, rows: 5, keepClear: [...Array(20).keys()] };
  const middle = centerOf(on, 9);
  gallery('docs/buildings.png', BUILDING_KINDS, 8, PATCH_SIZE, kind => [kind], (sheet, building, left, top) => {
    const drawn = picture({ ...on, cells: [...on.keepClear].map(cell => (cell === 9 ? 1 : 0)), looks: ['grass', { kind: 'structure', building }] });
    const [west, north] = [Math.round(middle.x * CELL_SIDE * 2 - width / 2), Math.round(drawn.height - height * 0.62)];
    sheet.lay(drawn, left - west, top - north, 2, (x, y) => x >= west && x < west + width && y >= north && y < north + height);
  });
}

/** A country with a city by a river. */
const riverside = () => worldMap({ world: { width: 60, height: 50, places: [{ name: 'A', at: { x: 0, y: 0 }, kind: 'city' }], rivers: [{ name: 'R', through: [{ x: -28, y: 9 }, { x: 0, y: 5 }, { x: 28, y: 16 }], into: 'edge' }] }, cellSize: 5, seed: 3 });

/** One city with other lives in it. */
function lives(): void {
  const LIVES: readonly (readonly [name: string, ...life: readonly TownLife[]])[] = [
    ['as it is'], ['more wealth', { wealth: 1 }], ['more disorder', { disorder: 1 }],
    ['more bustle', { bustle: 1 }], ['more grime', { grime: 1 }], ['poor and wild in the east', { at: { x: 0.6, y: 0 }, size: 0.8, wealth: -1, disorder: 1 }],
  ];
  // The town is all to the north of the river.
  const [cols, rows, north] = [38, 30, 21];
  const { map, places: [cell] } = riverside();
  const drawn = (life: readonly TownLife[]) => {
    const near = closerWorld({ map, cellSize: 5, seed: 3, towns: [{ cell, across: 6, life }] });
    const { x, y } = near.towns[0].middle;
    const { cells } = closerCells(near.job({ west: Math.round(x - cols / 2), north: 2 * Math.round((y - north) / 2), cols, rows }));
    return halved(picture({ cols, rows, cells, looks: near.looks }));
  };
  const { width, height } = drawn([]);
  gallery('docs/life.png', LIVES, 3, { width, height }, ([name]) => [name], (sheet, [, ...life], left, top) => sheet.lay(drawn(life), left, top));
}

/** The homes of a city by how rich and how crowded it is. */
function homes(): void {
  const HOMES: readonly (readonly [name: string, life: TownLife])[] = [
    ['rich', { wealth: 1, crowding: -1 }], ['in between', { crowding: -1 }], ['poor', { wealth: -1, crowding: -1 }],
    ['rich and crowded', { wealth: 1, crowding: 1 }], ['in between and crowded', { crowding: 1 }], ['poor and crowded', { wealth: -1, crowding: 1 }],
  ];
  const { map, places: [cell] } = riverside();
  const [cols, rows] = [24, 18];
  const drawn = (life: TownLife) => {
    const at = { x: 0.1, y: -0.5 };
    const near = closerWorld({ map, cellSize: 5, seed: 3, towns: [{ cell, across: 10, life: [life], quarters: [{ at, zone: 'homes', size: 0.6 }] }] });
    const { middle: { x, y }, size } = near.towns[0];
    const { cells } = closerCells(near.job({ west: Math.round(x + at.x * size - cols / 2), north: 2 * Math.round((y + at.y * size - rows / 2) / 2), cols, rows }));
    return picture({ cols, rows, cells, looks: near.looks });
  };
  const { width, height } = drawn({});
  gallery('docs/homes.png', HOMES, 3, { width, height }, ([name]) => [name], (sheet, [, life], left, top) => sheet.lay(drawn(life), left, top));
}

/** Three kilometres of a city by a river, all of one kind, with its groups of buildings. */
function quarters(): void {
  const { map, places: [cell] } = riverside();
  const [cols, rows] = [20, 16];
  const pieceOf = (kind: QuarterKind) => {
    const near = closerWorld({ map, cellSize: 5, seed: 3, towns: [{ cell, across: 8, life: [], quarters: [{ kind, at: { x: 0.1, y: -0.55 }, ...(kind === 'harbour' && { by: 'river' }) }] }] });
    const { x, y } = closerTown(near.townJob(0)).quarters[0]!.at;
    // The middle of the harbour is some way from its water.
    const [right, down] = kind === 'harbour' ? [4, 1] : [0, 0];
    const { cells } = closerCells(near.job({ west: Math.round(x - cols / 2) + right, north: 2 * Math.round((y - rows / 2 + down) / 2), cols, rows }));
    return halved(picture({ cols, rows, cells, looks: near.looks }));
  };
  const { width, height } = pieceOf('ordinary');
  gallery('docs/quarters.png', QUARTER_KINDS, 6, { width, height }, kind => [kind], (sheet, kind, left, top) => sheet.lay(pieceOf(kind), left, top));
}

function pieces(): void {
  const scale = 3;
  gallery('docs/pieces.png', TILE_PIECES, 8, { width: 104, height: 66 }, piece => piece.split('_'), (sheet, piece, left, top) => {
    const [prop] = recipeOf({ height: 1, liquid: false, ground: { base: '#14161c', layers: [] }, props: [{ name: piece, amount: 5, part: piece }] }).props;
    const { pixels, rim } = drawSprite(prop, rgbOf('#5b8a45'), 24);
    const fit = Math.min(scale, Math.floor(66 / prop.height));
    sheet.lay(pixels, left + Math.round((104 - prop.width * fit) / 2) - rim * fit, top + 66 - (prop.height + rim) * fit, fit);
  });
}

/** Every kind of place, a town in the other styles, and one place as a ruin, as somebody knows it who only heard of it and with an edge. */
function places(): void {
  const box = { width: 120, height: 88 };
  const as = (kind: PlaceKind, lines: readonly string[], style: StyleId = DEFAULT_STYLE, change = (sprite: Sprite) => sprite) => ({ lines, style, sprite: change(drawPlace(kind, style)) });
  const items = [
    ...PLACE_KINDS.map(kind => as(kind, [kind])),
    ...STYLE_IDS.filter(style => style !== DEFAULT_STYLE).map(style => as('town', ['town', style], style)),
    as('lighthouse', ['ruined'], DEFAULT_STYLE, ruinOf),
    as('lighthouse', ['heard of'], DEFAULT_STYLE, silhouetteOf),
    as('lighthouse', ['outlined'], DEFAULT_STYLE, sprite => outlined(sprite, ...['#ffffff', '#ffffff', '#1d1626'].map(rgbOf))),
  ];
  const ground = (style: StyleId) => picture({ cols: 5, rows: 4, cells: Array<number>(20).fill(0), looks: ['grass'], style, keepClear: [...Array(20).keys()] });
  gallery('docs/places.png', items, 7, box, ({ lines }) => lines, (sheet, { style, sprite: { pixels, rim } }, left, top) => {
    sheet.lay(ground(style), left, top, 1, (x, y) => x < box.width && y < box.height);
    sheet.lay(pixels, left + box.width / 2 - pixels.width, top + box.height - 4 - (pixels.height - rim) * 2, 2);
  });
}

/** Each setting in all its values, on the kind that shows it best. */
function settings(): void {
  const shown: Record<keyof typeof TILE_PARAMS, KindLook> = {
    density: { kind: 'forest' }, size: { kind: 'town' }, layout: { kind: 'town' }, land: { kind: 'town' }, tone: { kind: 'forest' }, edge: { kind: 'sea' }, width: { kind: 'road' }, material: { kind: 'wall' },
    markings: { kind: 'road', style: 'modern' }, climb: { kind: 'road' }, spill: { kind: 'snow' }, splash: { kind: 'snow' }, fringe: { kind: 'snow' }, above: { kind: 'mountain' },
  };
  /** What is around it where grass would show nothing of the setting. */
  const lands: Partial<Record<string, TerrainKind>> = { climb: 'mountain' };
  const items = Object.entries(shown).flatMap(([param, look]) => TILE_PARAMS[param as keyof typeof TILE_PARAMS].map(value => ({ param, look, value })));
  gallery('docs/settings.png', items, 6, PATCH_SIZE, ({ param, value }) => [param, value], (sheet, { param, look: { kind, ...look }, value }, left, top) => {
    const map = patch(kind, { ...look, [param]: value });
    sheet.lay(picture({ ...map, looks: [lands[param] ?? 'grass', ...map.looks.slice(1)] }), left, top);
  });
}

function villages(): void {
  const { width, height } = picture(VILLAGE);
  const sheet = new Sheet(width, height);
  sheet.lay(picture({ ...VILLAGE, scale: 'village' }), 0, 0);
  sheet.save('docs/village.png');
}

/** The looks and the style the documentation writes, twice their size. */
function own(): void {
  const vineyards = picture(lettered(['..ff......r...', '.ffVVVV...r...', '..VVVVVV..rr..', '.VVVVV..T..r..', '..VVVV.TTT.rr.', '.........T..r.'], { V: vineyard }));
  const sheet = new Sheet(vineyards.width * 2, vineyards.height * 2);
  sheet.lay(vineyards, 0, 0, 2);
  sheet.save('docs/own-look.png');

  const paper = paintMap(paperScene);
  const paperSheet = new Sheet(paper.width * 2, paper.height * 2);
  paperSheet.lay(paper, 0, 0, 2);
  paperSheet.save('docs/own-style.png');
}

/** `pixels` at half their size. */
function halved({ width, height, data }: Pixels): Pixels {
  const [across, down] = [width >> 1, height >> 1];
  const half = new Uint8ClampedArray(across * down * 4);
  for (let i = 0; i < half.length; i++) {
    const [x, y] = [(i >> 2) % across, Math.floor((i >> 2) / across)];
    const from = (y * width + x) * 8 + i % 4;
    half[i] = (data[from] + data[from + 4] + data[from + width * 4] + data[from + width * 4 + 4]) / 4;
  }
  return { width: across, height: down, data: half };
}

/** The same island in each climate. */
function climates(): void {
  const size = { cols: 34, rows: 20 };
  const drawn = (climate: ClimateName) => halved(picture(randomMap({ ...size, ...CLIMATES[climate], seed: 1 }).map));
  const { width, height } = drawn('temperate');
  gallery('docs/climates.png', Object.keys(CLIMATES) as ClimateName[], 2, { width, height }, climate => [climate], (sheet, climate, left, top) => sheet.lay(drawn(climate), left, top));
}

/** The world of the example, with its names. */
function known(): void {
  const drawn = halved(picture(realm.map));
  const sheet = new Sheet(drawn.width, drawn.height);
  sheet.lay(drawn, 0, 0);
  world.places.forEach(({ name }, i) => {
    const { x, y } = centerOf(realm.map, realm.places[i]);
    const [middle, top] = [x * CELL_SIDE / 2, y * CELL_SIDE / 2 + 16];
    for (const [right, down] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, -2], [-2, 2], [2, 2]]) sheet.label(name.toLowerCase(), middle + right, top + down, 2, [26, 18, 10]);
    sheet.label(name.toLowerCase(), middle, top, 2, [255, 246, 216]);
  });
  sheet.save('docs/world.png');
}

/** Its city from close up. */
function closer(): void {
  const drawn = halved(picture(city));
  const sheet = new Sheet(drawn.width, drawn.height);
  sheet.lay(drawn, 0, 0);
  sheet.save('docs/closer.png');
}

/** What somebody has seen of the island who looked around the city before going west. */
function fog(): void {
  const way = [[27, 6], [26, 4], [17, 18], [17, 16], [18, 14], [21, 14], [22, 12], [21, 10], [16, 10], [13, 11]].map(([col, row]) => centerOf(ISLAND, row * ISLAND.cols + col));
  const here = way[way.length - 1];
  const cells = ISLAND.cells.map((look, cell) => {
    const { x, y } = centerOf(ISLAND, cell);
    const far = (at: { readonly x: number; readonly y: number }) => Math.hypot(at.x - x, at.y - y);
    const near = Math.min(...way.map(far));
    return { look: near < 5 ? look : UNSEEN, ago: far(here) < 4 ? 0 : near < 3.4 ? 1 : 2 };
  });
  const seen = picture({ ...ISLAND, cells: cells.map(({ look }) => look) }, ...[1, 2].map(least => ({ ...FILTERS.remembered, cells: numbersOf(cells, ({ ago }) => ago >= least) })));
  const sheet = new Sheet(seen.width, seen.height);
  sheet.lay(seen, 0, 0);
  sheet.save('docs/fog.png');
}

/** The numbers of the entries of `list` that `isOne` holds for. */
function numbersOf<T>(list: readonly T[], isOne: (entry: T, at: number) => boolean): number[] {
  return list.flatMap((entry, at) => (isOne(entry, at) ? [at] : []));
}

/** A part of the island at four times of day, in fog by day and by night, with one region marked, and at night in another style. */
function filters(): void {
  const size = { cols: 15, rows: 9 };
  // An odd row here would be an even one in the part, where the cells do not lie half a cell further right.
  const [left, top] = [14, 6];
  const cells = numbersOf(ISLAND.cells, (_look, cell) => {
    const [col, row] = [cell % ISLAND.cols - left, Math.floor(cell / ISLAND.cols) - top];
    return col >= 0 && col < size.cols && row >= 0 && row < size.rows;
  }).map(cell => ISLAND.cells[cell]);
  const map: HexMap = { ...ISLAND, ...size, cells };
  const isBeside = (cell: number, col: number, row: number, reach: number) => Math.hypot(cell % size.cols - col, Math.floor(cell / size.cols) - row) <= reach;
  const foggy: HexMap = { ...map, cells: cells.map((look, cell) => (isBeside(cell, 7, 4, 6.4) ? look : UNSEEN)) };
  const outOfSight: MapFilter = { ...FILTERS.remembered, cells: numbersOf(cells, (_look, cell) => !isBeside(cell, 8, 5, 3.2)) };
  const drawn: readonly (readonly [name: string, map: HexMap, ...filters: (MapFilter | null)[]])[] = [
    ['dawn', map, daylight(6.5)], ['noon', map, daylight(12)], ['dusk', map, daylight(18.5)], ['night', map, daylight(0)],
    ['fog of war', foggy, outOfSight],
    ['night with fog', foggy, daylight(0), outOfSight],
    ['a region', map, { color: '#c02030', opacity: 0.4, cells: numbersOf(cells, (_look, cell) => isBeside(cell, 8, 5, 2.4)) }],
    ['a night of lava', { ...map, style: 'infernal' }, daylight(0)],
  ];
  gallery('docs/filters.png', drawn, 4, picture(map), ([name]) => [name], (sheet, [, of, ...over], x, y) => sheet.lay(picture(of, ...over), x, y));
}

/** The name of the package in pixels, and a hexagon of it. */
function logo(): void {
  const name = 'pixel-hexmap';
  const dots = labelDots(name).map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('');
  const path = 'demo/public/logo.svg';
  writeFileSync(path, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${labelWidth(name)} ${LETTER_HEIGHT}" shape-rendering="crispEdges"><path fill="#f4ecdb" d="${dots}"/></svg>\n`);
  console.log(path);

  const map = lettered(['f^^~~', 'ff^~~', '.ff~~', '..fb~', '...b~']);
  const middle = centerOf(map, 2 * map.cols + 2);
  const [side, scale] = [24, 2.6];
  const pixels = picture(map);
  const [width, height] = [Math.ceil(side * scale), Math.ceil(halfHeightAt(0) * 2 * side * scale)];
  const icon = new Sheet(width, height, null);
  const [left, top] = [Math.round(width / 2 - middle.x * side), Math.round(height / 2 - middle.y * side)];
  icon.lay(pixels, left, top, 1, (x, y) => {
    const [dx, dy] = [(x + 0.5) / side - middle.x, (y + 0.5) / side - middle.y];
    return Math.abs(dy / scale) <= halfHeightAt(dx / scale);
  });
  icon.save('demo/public/favicon.png');
}

/** An inn in each style. */
function houses(): void {
  const rooms = (['hall', 'bar', 'kitchen', 'storage'] as const).map(kind => ({ id: kind, kind }));
  const drawn = (style: StyleId) => drawFloor(housePlan({ rooms, style, seed: 1 }), 0).pixels;
  const { width, height } = drawn(DEFAULT_STYLE);
  gallery('docs/rooms.png', STYLE_IDS, 3, { width, height }, style => [style], (sheet, style, left, top) => sheet.lay(drawn(style), left, top));
}

/** A room of each kind, in a style that it is often in. */
function roomKinds(): void {
  const IN: Readonly<Partial<Record<StyleId, readonly RoomKind[]>>> = {
    space: ['machines', 'control', 'airlock', 'dormitory'], eastern: ['shrine', 'courtyard', 'study'], gothic: ['library', 'cell', 'armoury'], western: ['shop', 'bar'],
    modern: ['living', 'kitchen', 'bathroom', 'office', 'classroom', 'infirmary', 'laboratory', 'garage', 'balcony'],
  };
  const items = ROOM_KINDS.map(kind => {
    const style = STYLE_IDS.find(id => IN[id]?.includes(kind)) ?? DEFAULT_STYLE;
    return { kind, pixels: drawFloor(housePlan({ rooms: [{ id: kind, kind }], style, seed: kind }), 0).pixels };
  });
  const [width, height] = [Math.max(...items.map(({ pixels }) => pixels.width)), Math.max(...items.map(({ pixels }) => pixels.height))];
  gallery('docs/room-kinds.png', items, 4, { width, height }, ({ kind }) => [kind], (sheet, { pixels }, left, top) => sheet.lay(pixels, left + Math.round((width - pixels.width) / 2), top + height - pixels.height));
}

/** A room that was told what it has, in four styles. */
function toldRooms(): void {
  const wants = diner.floors.flatMap(({ rooms }) => rooms).find(({ kind }) => kind === 'dining')!.wants;
  const items = (['modern', 'medieval', 'eastern', 'space'] as const).map(style => ({ style, pixels: drawFloor(housePlan({ rooms: [{ id: 'Dining room', kind: 'dining', things: wants }], style, seed: 3 }), 0).pixels }));
  const [width, height] = [Math.max(...items.map(({ pixels }) => pixels.width)), Math.max(...items.map(({ pixels }) => pixels.height))];
  gallery('docs/told-rooms.png', items, 2, { width, height }, ({ style }) => [style], (sheet, { pixels }, left, top) => sheet.lay(pixels, left + Math.round((width - pixels.width) / 2), top + height - pixels.height));
}

/** Both floors of a house whose rooms were told to be joined. */
function joinedRooms(): void {
  floorsBeside('docs/joined-rooms.png', [[lair, 0, 'on the ground'], [lair, -1, 'under it']]);
}

/** Both floors of a house whose rooms were told where to be. */
function roomPlaces(): void {
  floorsBeside('docs/room-places.png', [[manor, 0, 'on the ground'], [manor, 1, 'above it']], { around: 'street' });
}

/** A tavern and a ship, each room with a way out of them. */
function waysOut(): void {
  const ship = housePlan({ rooms: [{ id: 'Control', kind: 'control' }, { id: 'Hold', kind: 'storage', exits: [{ to: 'shuttle', by: 'dock' }, { to: 'station', by: 'dock' }] }], style: 'space', seed: 4 });
  floorsBeside('docs/ways-out.png', [[tavern, 0, 'door'], [tavern, -1, 'tunnel, stairs'], [ship, 0, 'dock']]);
}

function floorsBeside(file: string, floors: readonly (readonly [HousePlan, number, string])[], marks: FloorMarks = {}): void {
  const items = floors.map(([plan, floor, line]) => ({ line, pixels: drawFloor(plan, floor, marks).pixels }));
  const [width, height] = [Math.max(...items.map(({ pixels }) => pixels.width)), Math.max(...items.map(({ pixels }) => pixels.height))];
  gallery(file, items, items.length, { width, height }, ({ line }) => [line], (sheet, { pixels }, left, top) => sheet.lay(pixels, left + Math.round((width - pixels.width) / 2), top + height - pixels.height));
}

const PICTURES = [logo, hero, looks, styles, cities, villas, bridges, ferries, buildings, settings, pieces, places, villages, hamlets, own, climates, known, closer, lives, homes, quarters, fog, filters, houses, roomKinds, toldRooms, roomPlaces, joinedRooms, waysOut];
const wanted = process.argv.slice(2);
for (const draw of PICTURES) if (wanted.length === 0 || wanted.includes(draw.name)) draw();
