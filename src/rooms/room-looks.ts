import type { StyleId } from '../styles.js';
import type { Paint } from './paint.js';
import { lit, type Texture } from './room-canvas.js';
import type { FloorUse } from './spaces.js';
import { EARTH, banded, boards, carpet, cracked, grating, ground, panelled, panels, planks, plaster, plates, sheets, slabs, stars, stones, tiles } from './textures.js';

export interface DoorLook {
  readonly form: 'planks' | 'panel' | 'lattice' | 'slide' | 'bars' | 'iron';
  readonly color: string;
  readonly trim: string;
}

/** What hangs on the walls: a light, and something to look at. */
export interface Hanging {
  readonly light: 'torch' | 'lantern' | 'strip' | 'neon' | 'none';
  readonly picture: 'painting' | 'scroll' | 'banner' | 'sign' | 'trophy' | 'none';
}

/** What a style makes its houses of. */
export interface RoomLook {
  readonly ink: string;
  readonly paint: Paint;
  /** `corner` is how much is cut off the corners of a house. */
  readonly wall: { readonly top: string; readonly edge: string; readonly out: string; readonly post?: string; readonly corner?: number };
  readonly face: Texture;
  /** Of rooms with water, where it differs. */
  readonly wetFace?: Texture;
  readonly floors: Readonly<Record<FloorUse, Texture>>;
  readonly ground: Texture;
  /** What is around the floors under the ground. */
  readonly under: Texture;
  /** What a lower floor is under, as it is seen from above. */
  readonly roof: Texture;
  readonly door: DoorLook;
  readonly window: { readonly frame: string; readonly glass: string; readonly drapes: readonly string[] };
  readonly hanging: Hanging;
}

const PLAIN: Paint = {
  wood: '#8b5a34', dark: '#6b4226', pale: '#c79a68', metal: '#8f959c', trim: '#d9b25a', stone: '#8f8880', cloth: '#4c78ad', cloth2: '#a5493d', linen: '#f2ece0', white: '#e8eef1', leaf: '#4b9150',
  fire: ['#ffe27a', '#f79a35', '#d9502a'], signal: '#4aa3c9', hasCandles: true,
};
const SKY = '#a9d8ea';
const NIGHT = '#26406a';

/** The houses of each style. */
export const ROOM_LOOKS: Readonly<Record<StyleId, RoomLook>> = {
  medieval: {
    ink: '#2b1c18', paint: PLAIN,
    wall: { top: '#5d4230', edge: '#8a6647', out: '#cdb68e', post: '#6b4a30' },
    face: plaster('#e6d5b2', { foot: '#7d5836', post: '#7a5636' }),
    floors: { main: planks('#a9713f', '#7a4b27'), quiet: planks('#a06a3c', '#744626'), hard: slabs('#8d8780', '#67615c'), wet: slabs('#9a9a94', '#70706a', [10, 7]), grate: slabs('#7d7872', '#57524d'), open: slabs('#b39b74', '#8b7553', [10, 7]) },
    ground: ground('#6aa548', '#8cc763', { share: 0.16 }),
    under: EARTH,
    roof: slabs('#8f5238', '#6b3a28', [8, 5]),
    door: { form: 'planks', color: '#8b5a34', trim: '#e8c468' },
    window: { frame: '#6b4226', glass: SKY, drapes: ['#b5533c', '#5d7f9b', '#6b8f4e'] },
    hanging: { light: 'torch', picture: 'painting' },
  },
  eastern: {
    ink: '#2c1b17', paint: { ...PLAIN, wood: '#8a4a2c', dark: '#6d2f22', pale: '#c89b62', trim: '#d8a848', stone: '#98978f', cloth: '#b23c34', cloth2: '#3f7a6c', linen: '#f4ecd8', leaf: '#4f8f5a' },
    wall: { top: '#4d5358', edge: '#7c858b', out: '#e2dccb', post: '#7a3324' },
    face: panelled('#f0e9d8', '#7a3324'),
    floors: { main: slabs('#9c9a92', '#75736c', [16, 10]), quiet: planks('#b07a48', '#835530'), hard: slabs('#8a8981', '#65645d', [12, 8]), wet: slabs('#a3b0ae', '#788583', [10, 8]), grate: slabs('#77766f', '#55544e'), open: slabs('#bdb7a6', '#948e7c', [18, 10]) },
    ground: ground('#a9ad7d', '#7f9a58', { share: 0.14, stone: '#8d8d86' }),
    under: EARTH,
    roof: slabs('#5a646c', '#424b52', [6, 5]),
    door: { form: 'lattice', color: '#7a3324', trim: '#d8a848' },
    window: { frame: '#7a3324', glass: '#f3e6bd', drapes: [] },
    hanging: { light: 'lantern', picture: 'scroll' },
  },
  xianxia: {
    ink: '#2a3a44', paint: { ...PLAIN, wood: '#b9a07a', dark: '#4f7f86', pale: '#dcc99c', metal: '#a9bac0', trim: '#e6c566', stone: '#c3d2d0', cloth: '#6f8fce', cloth2: '#5aa59a', linen: '#fbf8ee', leaf: '#5fae86', fire: ['#dffcf2', '#7fe0cf', '#3fa9a8'] },
    wall: { top: '#5b98a0', edge: '#a8dcd8', out: '#eef3ee', post: '#6fa9ab' },
    face: panelled('#f7f8f0', '#5f9da3'),
    floors: { main: tiles('#e3ece8', '#d4e2df', '#b2c8c6', 12), quiet: planks('#cdb68c', '#a48d64'), hard: slabs('#c0cfcd', '#96a9a8', [14, 9]), wet: tiles('#bfe0e2', '#aed4d8', '#8db9c0', 10), grate: slabs('#a7bbbb', '#7d9292'), open: slabs('#dfe7de', '#b5c3bb', [18, 10]) },
    ground: ground('#cfe3dc', '#8cc5a8', { share: 0.16, stone: '#a7bfc0' }),
    under: EARTH,
    roof: slabs('#6fa5ab', '#4f8189', [6, 5]),
    door: { form: 'lattice', color: '#4f8a92', trim: '#e6c566' },
    window: { frame: '#5f9da3', glass: '#fdf6d2', drapes: [] },
    hanging: { light: 'lantern', picture: 'scroll' },
  },
  oasis: {
    ink: '#3a2418', paint: { ...PLAIN, wood: '#9a6336', dark: '#7c4a2a', pale: '#d4a86c', trim: '#e2b64a', stone: '#c8a878', cloth: '#2f8a95', cloth2: '#b5483a', linen: '#f6ead0', leaf: '#5d9a4a' },
    wall: { top: '#c99a62', edge: '#eccb95', out: '#e0bb85' },
    face: banded(plaster('#ecd2a2', { foot: '#c08c54' }), '#2f8a95', '#f4ead2'),
    floors: { main: tiles('#d08a58', '#c67d4c', '#a5633a', 10), quiet: tiles('#d9a46c', '#cf975e', '#ab7746', 10), hard: slabs('#c6a273', '#9c7b52', [14, 9]), wet: tiles('#7fc0c0', '#e9e2c9', '#5f9a9c', 8), grate: slabs('#ab8a60', '#836743'), open: slabs('#dcb988', '#b59263', [14, 9]) },
    ground: ground('#e2c183', '#c9a463', { share: 0.12, stone: '#b8935c' }),
    under: EARTH,
    roof: slabs('#d4ad78', '#bb9160', [24, 16]),
    door: { form: 'planks', color: '#2f7f8a', trim: '#e2b64a' },
    window: { frame: '#7c4a2a', glass: '#bfe4ea', drapes: ['#b5483a', '#2f8a95', '#e2b64a'] },
    hanging: { light: 'lantern', picture: 'banner' },
  },
  steampunk: {
    ink: '#221a18', paint: { ...PLAIN, wood: '#7a4a2e', dark: '#573222', pale: '#b98955', metal: '#8a8580', trim: '#c98f3f', stone: '#7f6f66', cloth: '#5b6f56', cloth2: '#7d3b38', fire: ['#ffe9a6', '#f5a53c', '#c9571f'] },
    wall: { top: '#5a3a30', edge: '#8a5c48', out: '#96604c' },
    face: banded(stones('#a5644e', '#7b4638', '#5d3a2c', [10, 5]), '#8a5c26', '#d9a24e'),
    floors: { main: planks('#8a5a3a', '#5f3b25'), quiet: planks('#7d4f34', '#553322'), hard: plates('#77706a', '#4d4742'), wet: tiles('#c9c6b8', '#8d8f88', '#6d6e68', 8), grate: grating('#a07a46', '#2c2420'), open: slabs('#8d857c', '#645d56', [10, 7]) },
    ground: slabs('#857d75', '#5f5852', [9, 6]),
    under: EARTH,
    roof: slabs('#675c63', '#4a4147', [8, 5]),
    door: { form: 'panel', color: '#6b4030', trim: '#d9a24e' },
    window: { frame: '#5a3a30', glass: '#d9cfa2', drapes: ['#7d3b38', '#5b6f56'] },
    hanging: { light: 'torch', picture: 'painting' },
  },
  western: {
    ink: '#33211a', paint: { ...PLAIN, wood: '#9c6d42', dark: '#75502f', pale: '#cfa36c', cloth: '#9c4038', cloth2: '#b9773c', trim: '#c9a24a', leaf: '#7c9a4e' },
    wall: { top: '#8a6240', edge: '#b88a5c', out: '#b98a58' },
    face: boards('#c89a66', '#9a6f45', '#8a6240'),
    floors: { main: planks('#b58552', '#8a5f38', 6, 40), quiet: planks('#ab7b4a', '#805733', 6, 40), hard: planks('#9a7550', '#705236', 6, 40), wet: planks('#a5835c', '#7a5e40', 6, 40), grate: planks('#8a6a4a', '#624932', 6, 40), open: planks('#c0996a', '#94714a', 6, 40) },
    ground: ground('#cf9f66', '#9a9a52', { share: 0.1, stone: '#a87c50' }),
    under: EARTH,
    roof: planks('#94694a', '#6e4c34', 6, 40),
    door: { form: 'planks', color: '#8a5c36', trim: '#c9a24a' },
    window: { frame: '#75502f', glass: SKY, drapes: ['#9c4038', '#d8c7a0'] },
    hanging: { light: 'torch', picture: 'trophy' },
  },
  modern: {
    ink: '#4f4844', paint: { ...PLAIN, wood: '#a87a4c', dark: '#8a6a50', pale: '#c9a06c', metal: '#9aa4aa', trim: '#e0b04a', stone: '#b5aca2', cloth: '#5f8a8b', cloth2: '#8097a8', hasCandles: false, fire: ['#ffe9b0', '#ffd27a', '#f0a850'] },
    wall: { top: '#e9e4da', edge: '#ffffff', out: '#d8cfc0' },
    face: plaster('#e3dccd', { foot: '#f6f2ea' }),
    wetFace: tiles('#dcebf0', '#d5e6ec', '#b9d0da', 6),
    floors: { main: planks('#d3a873', '#ad8150', 4), quiet: carpet('#6a7f93'), hard: tiles('#dcd3c2', '#cfc4b0', '#b5a88f', 10), wet: tiles('#e4ebee', '#d3dfe5', '#b4c5ce', 8), grate: plates('#8b9298', '#666d73'), open: planks('#9b8d80', '#6f6359', 4) },
    ground: ground('#6aa548', '#8cc763', { share: 0.14 }),
    under: EARTH,
    roof: slabs('#8d6a58', '#6f5244', [8, 5]),
    door: { form: 'panel', color: '#d9c3a0', trim: '#8b8375' },
    window: { frame: '#f6f2ea', glass: SKY, drapes: ['#8fa9c4', '#d9a08a', '#a5b98a'] },
    hanging: { light: 'none', picture: 'painting' },
  },
  cyberpunk: {
    ink: '#0d0b16', paint: { ...PLAIN, wood: '#4a4560', dark: '#2f2b42', pale: '#6b6488', metal: '#6d7790', trim: '#ff4fa0', stone: '#4b4a5e', cloth: '#3d7fa0', cloth2: '#8a3b7c', linen: '#c9cbe0', white: '#aab2c8', leaf: '#4bb58a', fire: ['#d6fbff', '#5ee0f5', '#2d8fc0'], signal: '#35d0f0', hasCandles: false },
    wall: { top: '#2b2840', edge: '#59557c', out: '#3a3654' },
    face: panels('#45415f', lit('#ff4fa0'), '#262338', 34),
    wetFace: panels('#3f4a66', lit('#35d0f0'), '#262338', 34),
    floors: { main: tiles('#3a3850', '#343249', '#262438', 12), quiet: carpet('#4a3c62'), hard: plates('#474860', '#2c2c40'), wet: tiles('#48607a', '#405670', '#2e3e56', 8), grate: grating('#5c6480', '#15131f'), open: plates('#403e56', '#28263a') },
    ground: tiles('#26253a', '#232236', '#1c1b2c', 24),
    under: EARTH,
    roof: plates('#3b3952', '#25233a'),
    door: { form: 'slide', color: '#5a5f80', trim: '#35d0f0' },
    window: { frame: '#59557c', glass: '#6a4fd0', drapes: [] },
    hanging: { light: 'neon', picture: 'sign' },
  },
  space: {
    ink: '#232b35', paint: { ...PLAIN, wood: '#8a97a2', dark: '#6a7681', pale: '#aab5be', metal: '#9aa7b2', trim: '#e0a93a', stone: '#aab4bd', cloth: '#c96f4a', cloth2: '#6f8a9a', linen: '#e9eef1', fire: ['#dff6ff', '#9fd8f2', '#57b6e0'], signal: '#57d6f2', hasCandles: false },
    wall: { top: '#aab4bd', edge: '#dbe3e9', out: '#8d99a5', corner: 9 },
    face: panels('#a7b2ba', lit('#4f93b8'), '#4c5864'),
    floors: { main: plates('#76838f', '#58646f'), quiet: plates('#7b8896', '#5f6b78', [30, 20]), hard: plates('#6e7a85', '#515c66'), wet: tiles('#c4d2da', '#b6c6cf', '#95a8b3', 10), grate: grating('#6f7a84', '#2c343c'), open: plates('#68747f', '#4c5761') },
    ground: stars,
    under: stars,
    roof: plates('#8995a0', '#68747f'),
    door: { form: 'slide', color: '#c9d2d9', trim: '#e0a93a' },
    window: { frame: '#56636f', glass: NIGHT, drapes: [] },
    hanging: { light: 'strip', picture: 'none' },
  },
  colony: {
    ink: '#3a2a26', paint: { ...PLAIN, wood: '#b3aca0', dark: '#8a8378', pale: '#cfc8ba', metal: '#a8a49c', trim: '#e8853a', stone: '#b9b2a6', cloth: '#4f86a8', cloth2: '#c9703c', linen: '#f4f0e6', fire: ['#fff3d0', '#ffd890', '#f0a850'], signal: '#5fc0d8', hasCandles: false },
    wall: { top: '#dcd6ca', edge: '#ffffff', out: '#cfc7b8' },
    face: panels('#d6cfc0', '#e8853a', '#8a8378'),
    floors: { main: plates('#b0a898', '#8c8474'), quiet: carpet('#a58f78'), hard: plates('#a09888', '#7d7566'), wet: tiles('#e2e4de', '#d2d8d4', '#b0bab6', 10), grate: grating('#8f887a', '#38322c'), open: plates('#a8977f', '#83735c') },
    ground: ground('#b8633c', '#9a4e2e', { share: 0.05, stone: '#8a4528' }),
    under: EARTH,
    roof: plates('#c4bcae', '#9b9386'),
    door: { form: 'slide', color: '#efe9dc', trim: '#e8853a' },
    window: { frame: '#8a8378', glass: '#f0c9a0', drapes: [] },
    hanging: { light: 'strip', picture: 'none' },
  },
  wasteland: {
    ink: '#2c221c', paint: { ...PLAIN, wood: '#86694c', dark: '#5f4a38', pale: '#b0906a', metal: '#8d7f72', trim: '#c98a3c', stone: '#8c8376', cloth: '#6b7558', cloth2: '#8a5a42', linen: '#d0c5ac', white: '#bdb5a4', leaf: '#7c8a48', signal: '#7fb56a' },
    wall: { top: '#6f6255', edge: '#9a8b78', out: '#94826c' },
    face: sheets('#9a9184', '#a8623a', '#5f5347'),
    floors: { main: cracked(slabs('#a0937f', '#85786a', [22, 14]), '#5d5246', 0.04), quiet: planks('#94785a', '#69523c'), hard: cracked(slabs('#8f8575', '#756b5d', [22, 14]), '#50473d', 0.04), wet: tiles('#a9aea0', '#989f92', '#767c70', 8), grate: grating('#85705a', '#28211c'), open: planks('#8d7860', '#65543f') },
    ground: ground('#b39468', '#8f8a50', { share: 0.07, stone: '#8a7656' }),
    under: EARTH,
    roof: slabs('#8a7260', '#665242', [9, 14]),
    door: { form: 'panel', color: '#7c6a58', trim: '#c98a3c' },
    window: { frame: '#5f5347', glass: '#b9c4b0', drapes: [] },
    hanging: { light: 'none', picture: 'sign' },
  },
  gothic: {
    ink: '#15131c', paint: { ...PLAIN, wood: '#5a3f38', dark: '#3d2a2b', pale: '#8f7260', metal: '#7c7f8e', trim: '#c2a050', stone: '#767587', cloth: '#6a3a72', cloth2: '#8a2f3c', linen: '#ddd6d0', leaf: '#4c6f55', fire: ['#fff0b0', '#f2a84a', '#b5532c'] },
    wall: { top: '#3c3b4a', edge: '#67667c', out: '#686779' },
    face: stones('#85849a', '#5e5d72', '#4b4a5c', [13, 6]),
    floors: { main: tiles('#6c6a7c', '#565466', '#41404f', 12), quiet: planks('#6b4b40', '#48302b'), hard: slabs('#66657a', '#47465a'), wet: tiles('#8b93a5', '#788094', '#5a6175', 8), grate: slabs('#565568', '#3b3a4b'), open: slabs('#72718a', '#53526a', [14, 9]) },
    ground: ground('#4e6450', '#6c8560', { share: 0.14, stone: '#5d6068' }),
    under: EARTH,
    roof: slabs('#4a4a5c', '#343443', [6, 5]),
    door: { form: 'planks', color: '#54382f', trim: '#c2a050' },
    window: { frame: '#3c3b4a', glass: '#a884d0', drapes: ['#6a3a72', '#8a2f3c'] },
    hanging: { light: 'torch', picture: 'banner' },
  },
  infernal: {
    ink: '#150d0e', paint: { ...PLAIN, wood: '#5b3a34', dark: '#3c2425', pale: '#8a5c48', metal: '#77696a', trim: '#e0913a', stone: '#5f5256', cloth: '#9c2f2a', cloth2: '#6b2b3c', linen: '#d8c2ae', leaf: '#8a5a3c', fire: ['#fff09a', '#ff9a30', '#e0401c'] },
    wall: { top: '#33272b', edge: '#63494c', out: '#54434a' },
    face: cracked(stones('#5c4a50', '#3d2f35', '#33272b', [14, 7]), '#ff8a30', 0.022),
    floors: { main: cracked(slabs('#54464b', '#3a2e33', [16, 10]), '#f0682a', 0.014), quiet: slabs('#5e4a4c', '#413235', [14, 9]), hard: slabs('#4b4045', '#332a2f'), wet: tiles('#6c5a60', '#5c4b51', '#43363c', 8), grate: cracked(grating('#6a565a', '#231a1d'), '#ff8a30', 0.03), open: slabs('#4f4348', '#352b30', [14, 9]) },
    ground: cracked(ground('#4a3c3e', '#35292c', { share: 0.1, stone: '#2f2528' }), '#ff7a2a', 0.05),
    under: EARTH,
    roof: slabs('#4e3c42', '#33262b', [8, 5]),
    door: { form: 'planks', color: '#4b2c2a', trim: '#e0913a' },
    window: { frame: '#33272b', glass: '#f08a3c', drapes: [] },
    hanging: { light: 'torch', picture: 'banner' },
  },
  ironfaith: {
    ink: '#181719', paint: { ...PLAIN, wood: '#5f4a3c', dark: '#3f342f', pale: '#93785c', metal: '#7d8187', trim: '#c29a4a', stone: '#77736f', cloth: '#7d2f2c', cloth2: '#3f4f5c', linen: '#d9d0bc', fire: ['#fff0b0', '#f2a84a', '#c0562a'], signal: '#7fc06a' },
    wall: { top: '#454549', edge: '#737378', out: '#6a686a' },
    face: banded(stones('#7f7c7c', '#575557', '#454549', [20, 9]), '#8a6c30', '#c29a4a'),
    floors: { main: plates('#67676b', '#454549', [28, 18]), quiet: slabs('#6e6966', '#4c4846', [16, 10]), hard: plates('#5d5e62', '#3f4043'), wet: tiles('#8b9092', '#7a7f82', '#5b6063', 8), grate: grating('#7a7466', '#201e1e'), open: slabs('#6c6a69', '#4a4848', [18, 11]) },
    ground: ground('#77736c', '#5f5b55', { share: 0.08, stone: '#55524e' }),
    under: EARTH,
    roof: plates('#5c5c60', '#3e3e42'),
    door: { form: 'slide', color: '#77787c', trim: '#c29a4a' },
    window: { frame: '#454549', glass: '#e0b060', drapes: [] },
    hanging: { light: 'torch', picture: 'banner' },
  },
};
