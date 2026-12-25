import type { PixelShape, TileLayer, TilePicture, TileProp, TileRecipe, TileWall } from '../tile-recipe.js';

/** A prop that is one picture of pixels. */
export interface DrawnProp extends TileProp {
  readonly shapes: readonly [PixelShape];
}

/** Soft patches and single grains of a darker and a lighter tone, the texture most grounds share. */
export function mottled(dark: string, light: string): TileLayer[] {
  return [
    { pattern: 'blotches', color: dark, size: 5, amount: 1 },
    { pattern: 'blotches', color: light, size: 5, amount: 1 },
    { pattern: 'grains', color: dark, size: 1, amount: 2 },
    { pattern: 'grains', color: light, size: 1, amount: 1 },
  ];
}

/** A picture drawn pixel by pixel, its canvas as large as `rows`. */
export function pixelPicture(palette: Readonly<Record<string, string>>, rows: readonly string[]): Pick<DrawnProp, keyof TilePicture> {
  return { width: rows[0].length, height: rows.length, shapes: [{ kind: 'pixels', x: 0, y: 0, rows, palette }] };
}

/** A prop drawn pixel by pixel, its canvas as large as `rows`, spread evenly. */
export function drawn(name: string, amount: number, palette: Readonly<Record<string, string>>, rows: readonly string[]): DrawnProp {
  return { name, amount, grows: false, ...pixelPicture(palette, rows) };
}

/** Rolling hills of the colour `color`. */
export function rollingHill(color: string): TileProp {
  return { name: 'hill', amount: 4, width: 24, height: 7, grows: true, shapes: [{ kind: 'mound', x: 0, y: 0, w: 24, h: 7, color }] };
}

/** Mountains of the colour `color`, their tips covered in `top`. */
export function mountains([width, height]: readonly [width: number, height: number], amount: number, color: string, top: string): TileProp {
  return { name: 'peak', amount, width, height, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: width, h: height, color, top }] };
}

/** A wall of the colour `top` with a little `grain` on top, and a tower drawn pixel by pixel. */
export function standingWall(
  { top, grain, ...strip }: { readonly top: string; readonly grain: string; readonly width: number; readonly line?: string },
  wall: Omit<TileWall, 'tower'>,
  palette: Readonly<Record<string, string>>,
  rows: readonly string[],
): TileRecipe {
  return {
    height: 8,
    liquid: false,
    ground: { base: top, layers: [{ pattern: 'grains', color: grain, size: 2, amount: 2 }] },
    props: [],
    strip: { ...strip, wall: { ...wall, tower: { width: rows[0].length, height: rows.length, shapes: [{ kind: 'pixels', x: 0, y: 0, rows, palette }] } } },
  };
}

/** How far apart the two towers of a gate stand, in pixels, where the wall slants: as steep as the way from a cell to the next. */
const APART = { across: 8, down: 16 } as const;
/** The top of the wall between two towers, one straight behind the other and aslant, there with its front and the door in that: `e` its edges, `t` its top. */
const GATE_TOP = ['oooooooooooo', ...Array<string>(18).fill('oetttttttteo'), 'oooooooooooo'];
const SLANTED_GATE = [
  '.......oettttteffffffo',
  '.......oettttteffffffo',
  '......oetttttefffsffo.',
  '......oetttttefsssffo.',
  '.....oettttteffxxsfo..',
  '.....oetttttefsxxsfo..',
  '....oettttteffxxxso...',
  '....oetttttefsxxxso...',
  '...oettttteffxxxxo....',
  '...oettttteffxxxxo....',
  '..oetttttefffxxxx.....',
  '..oettttteffsxxxx.....',
  '.oetttttefffxxxx......',
  '.oetttttefffxxxx......',
  'oetttttefffsxxx.......',
  'oetttttefffsxxx.......',
  'ettttteffffsxx........',
  'ettttteffffsxx........',
  'tttttefffffsx.........',
  'tttttefffffsx.........',
  'tttteffffffo..........',
  'tttteffffffo..........',
];

/**
 * A gate on ground of the colour `base`: its front in `rows`, and for a wall that does not run across the map two of `tower`,
 * 14 pixels high, and between them the top of the wall, its edges and its middle in the colours of `palette` that `top` names, slanted ones with a door.
 */
export function gatehouse(base: string, palette: Readonly<Record<string, string>>, [edge, middle]: readonly [edge: string, middle: string], tower: readonly string[], rows: readonly string[]): TileRecipe {
  const { o, f, s, x } = palette;
  const [e, t] = [palette[edge], palette[middle]];
  const picture = (width: number, height: number, shapes: readonly Omit<PixelShape, 'kind'>[]): TilePicture => ({ width, height, shapes: shapes.map(shape => ({ kind: 'pixels', ...shape })) });
  const towerAt = (left: number, top: number) => ({ x: left, y: top, rows: tower, palette });
  const wide = tower[0].length;
  const high = tower.length + APART.down;
  return {
    height: 8,
    liquid: false,
    ground: { base, layers: [] },
    props: [],
    gate: {
      across: picture(rows[0].length, rows.length, [{ x: 0, y: 0, rows, palette }]),
      down: picture(14, high, [towerAt((14 - wide) / 2, 0), { x: 1, y: 7, rows: GATE_TOP, palette: { o, e, t } }, towerAt((14 - wide) / 2, APART.down)]),
      slanted: picture(SLANTED_GATE[0].length, high, [towerAt(APART.across, 0), { x: 0, y: 8, rows: SLANTED_GATE, palette: { o, e, t, f, s, x } }, towerAt(0, APART.down)]),
    },
  };
}

/** The rows here are drawn by ready-made pieces too, which recipes name: a tile that is to look another way brings rows of its own. */
export const LEAF_TREE_ROWS = [
  '..ooooo..',
  '.ollmmmo.',
  'olllmmmdo',
  'ollmmmmdo',
  'olmmmmddo',
  'ommmmdddo',
  '.oddddoo.',
  '..oototo.',
  '....t....',
];

export const PINE_ROWS = [
  '....o....',
  '...olo...',
  '...omo...',
  '..olmmo..',
  '..odmdo..',
  '.olmmmdo.',
  '.oddmddo.',
  'olmmmmddo',
  'oddmdmddo',
  '.ooodooo.',
  '....t....',
];

export const BARE_TREE_ROWS = [
  '......o...oo......',
  '..oo.olo.olo..oo..',
  '.olo.olooloo.olo..',
  '..oloolmolo.olmoo.',
  'oo.olmolmmoolmoolo',
  'oloolmmmmlmmmoolo.',
  '.olllmoolmmoolmo..',
  '..oooolmmmdooooo..',
  '.....oolmdo.......',
  '......olmdo.......',
  '......olmdo.......',
  '......olmmdo......',
  '.....ollmmdo......',
  '....oolmoomdoo....',
  '....oooooooooo....',
];

export const RUBBLE_ROWS = [
  '..oo.....',
  '.olmo.oo.',
  '.ommoolmo',
  'olooolmmo',
  'ooo..ooo.',
];

export const ROCK_ROWS = [
  '.oo..',
  'ollo.',
  'olmmo',
  '.ooo.',
];

export const BOULDER_ROWS = [
  '...oooo...',
  '.oolllmoo.',
  'olllllmmdo',
  'ollllmmddo',
  'ollmmmmddo',
  '.ommmdddo.',
  '..oooooo..',
];

export const REED_ROWS = [
  '.t...t.',
  '.t.t.t.',
  '.l.t.l.',
  'dl.l.ld',
  '.dldld.',
  '..ddd..',
];

export const TUFT_ROWS = [
  'l..l.',
  'd.ld.',
  '.dd..',
];
export const TUFT = drawn('tuft', 6, { d: '#477432', l: '#9ccb68' }, TUFT_ROWS);

export const DRY_GRASS_ROWS = [
  'l..l.l.',
  '.l.dl.l',
  'd.dld.d',
  '.dddd..',
];

export const CRATER_ROWS = [
  '....ooooooo....',
  '..oolllllllmo..',
  '.ollkkkkkkdlmo.',
  'olkkkkkddddmlmo',
  'olkkkdddddmmlmo',
  'ollkdddddmmllmo',
  '.ollllmmmlllmo.',
  '..oommmmmmmoo..',
  '....ooooooo....',
];

export const SMALL_CRATER_ROWS = [
  '..oooo..',
  '.olllmo.',
  'olkkdlmo',
  '.olllmo.',
  '..oooo..',
];

export const CROP_ROWS = [
  'l.l.l.l.l',
  'm.m.m.m.m',
  'd.d.d.d.d',
  '.........',
  'l.l.l.l.l',
  'm.m.m.m.m',
  'd.d.d.d.d',
];

export const SOLAR_FIELD_ROWS = [
  '....ooooo.ooooo.ooooo.',
  '...ollbllollbllollbllo',
  '..obbdbbobbdbbobbdbbo.',
  '...ooooo.ooooo.ooooo..',
  '......................',
  '...ooooo.ooooo.ooooo..',
  '..ollbllollbllollbllo.',
  '.obbdbbobbdbbobbdbbo..',
  '..ooooo.ooooo.ooooo...',
  '......................',
  '..ooooo.ooooo.ooooo...',
  '.ollbllollbllollbllo..',
  'obbdbbobbdbbobbdbbo...',
  '.ooooo.ooooo.ooooo....',
];

export const TANK_ROWS = [
  '..ooooo...ooooo..',
  '.oqllmdo.oqllmdo.',
  'oqlllmmdoqlllmmdo',
  'ollllmmdollllmmdo',
  'orrrrrrrorrrrrrro',
  'olllmmddolllmmddo',
  '.oommddo.oommddo.',
  '..ooooo...ooooo..',
  '..o.o.o...o.o.o..',
];

export const SCRAP_ROWS = [
  '...oo......',
  '..olmo.oo..',
  'ooommoolmo.',
  'olmoodmmdo.',
  'oommdooooo.',
  '..ooo......',
];

/** The metal of a ship and of what is built in space. */
export const HULL = { o: '#1c2536', l: '#e3eaf3', m: '#b9c5d6', d: '#8391a9' };
