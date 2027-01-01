import { beforeAll, describe, expect, it } from 'vitest';
import { cellAt, centerAt, hexDistance } from './hex-layout.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import type { KindLook } from './looks.js';
import { Land } from './tile-land.js';
import { recipeIn } from './tile-library.js';
import { lookOf } from './tile-look.js';
import { hash } from './tile-noise.js';
import { landPainter, paintSample, piecesOf } from './tile-paint.js';
import { lightness, rgbOf, type Pixels } from './tile-pixels.js';
import { TILE_PATTERNS, CELL_SIDE, readTileRecipe, type TileRecipe } from './tile-recipe.js';
import { TERRAIN_PALETTE, hexScene, pictureSize, pixelsPerCell, recipeOf, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import { MAP_SCALES, STYLE_IDS, kindsAt } from './styles.js';
import { atNumber, letterMap, numberOf, seenAs, type At, type Seen } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference, joinedPicture, paintedOnce, pixelWords, wholePicture } from './testing/picture-compare.js';

const scenePainter = (scene: HexScene) => landPainter(new Land(scene));
const boxBetween = (before: HexScene, next: HexScene): PixelBox | null => changedBetween(new Land(before), new Land(next));
/** `scene` with cells of `side` pixels, as a map with too many of them for larger ones has. */
const atSide = (scene: HexScene, recipes: readonly TileRecipe[], side: number): HexScene => ({ ...scene, side, looks: recipes.map(recipe => lookOf(recipe, side)) });
const lined = (map: HexMap, seen: Seen | null = null) => hexScene({ ...seenAs(map, seen), gridLines: true });

const pictured = (scene: HexScene): Pixels => wholePicture(new Land(scene));
/** The picture of `map` with the lines between its cells. */
const painted = (map: HexMap, seen: Seen | null = null): Pixels => pictured(lined(map, seen));

const hexOf = ([r, g, b]: readonly number[]) => `#${[r, g, b].map(part => part.toString(16).padStart(2, '0')).join('')}`;
const colorAt = ({ width, data }: Pixels, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];

/** The cell of a pixel of the whole picture of a map, by the layout rather than by the painter. */
const cellOfPixel = ({ width, height }: Pixels, side: number, x: number, y: number): At => {
  const cols = width / side - 0.5;
  return atNumber(cols, cellAt({ cols, rows: height / side - 0.5 }, { x: (x + 0.5) / side, y: (y + 0.5) / side })!);
};

/** A flat colour at `height`. */
const flat = (base: string, height: number, more: Partial<TileRecipe> = {}): TileRecipe => ({ height, liquid: false, ground: { base, layers: [] }, props: [], ...more });

const FLOWER: TileRecipe['props'][number] = { name: 'flower', amount: 9, width: 6, height: 6, grows: false, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: Array.from({ length: 6 }, () => 'oooooo'), palette: { o: '#ff00ff' } }] };

/** How many pixels of `image` in the cell have `color`. */
function countIn(image: Pixels, side: number, [col, row]: At, color: string): number {
  let count = 0;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const at = cellOfPixel(image, side, x, y);
      if (at[0] === col && at[1] === row && hexOf(colorAt(image, x, y)) === color) count++;
    }
  }
  return count;
}

describe('scenePainter', () => {
  /** Mountains with a pass, a river from them past a town to the sea, a wood and fields, and a beach; two cells are kept clear, one in the town. */
  const COAST = [
    'mmmmmmmmhhffffmmmmmmmmmm', 'mmmmmmmhhrhffmmmmmmmmmmm', 'mmmmmmhhprhhmmmmmmmmmmmm', 'mmmmmhhhprhhhmmmmmmmmmhh', 'mmmmmhhpprhhhhmmmmmmhhhh', 'mmmmhhhpwrhhhhhmmmhhhhff',
    'mmmhhhppwwhhhffffhhhhfff', 'hhhhaappwwaafffffffhffff', 'haaaaapwwaaaafffffffffff', 'aaaaappwaaaaaaffffffffaa', 'aaaappwwaaaaaaaafffffaaa', 'aattttwwttaaaaaaaafaaaaa',
    'atttttwwtttppppppppppppp', 'aatttbwwbttaaaaaaaaaaaaa', 'aabbbbwwbbbbaaaaaabbbbaa', 'bbbbsswwssbbbbbbbbbbssbb', 'sssssssssssssbbbsssssssb', 'ssssssssssssssssssssssss',
  ];
  const COAST_LOOKS = { m: 'mountain', h: 'hills', f: 'forest', a: 'farmland', t: 'town', p: 'road', r: 'river', w: 'river', b: 'beach', s: 'sea' } as const;
  const coast = letterMap(COAST, COAST_LOOKS, [[4, 12], [9, 4]]);

  describe('on a map of many terrains, a part of it seen', () => {
    const sight = new Set(Array.from({ length: 300 }, (_, i) => 100 + i));
    let once: Pixels;
    beforeAll(() => {
      once = painted(coast, sight);
    });

    it('shows every terrain of it and both cells kept clear', () => {
      const { looks, terrain, marked } = lined(coast, sight);
      expect(new Set([...terrain].filter(of => of >= 0)).size).toBe(looks.length);
      expect(marked.size).toBe(2);
    });

    it('paints the same picture each time', () => {
      expect(firstDifference(painted(coast, sight), once)).toBeNull();
    });

    it('paints the same in bands as at once', () => {
      const scene = lined(coast, sight);
      const paint = scenePainter(scene);
      const { width, height } = pictureSize(scene);
      let pixels = 1_000;
      const pieces = [...piecesOf(wholeBox(scene), () => pixels += 1_000)];
      expect(pieces.length).toBeGreaterThan(5);
      expect(pieces[1].right - pieces[1].left).toBeGreaterThan(pieces[0].right - pieces[0].left);
      expect(pieces.reduce((sum, { left, top, right, bottom }) => sum + (right - left) * (bottom - top), 0)).toBe(width * height);
      expect(firstDifference(joinedPicture({ width, height }, pieces.map(piece => ({ ...paint(piece), left: piece.left, top: piece.top }))), once)).toBeNull();
      expect(differingPieces(paint, [{ left: 37, top: 210, right: 141, bottom: 333 }], once)).toEqual([]);
    });
  });

  it.each([['', 24], [' on a map too large for whole cells', 120]])('paints tall mountains the same in pieces as at once%s', (_case, size) => {
    const scene = lined(letterMap(Array.from({ length: size }, () => 'm'.repeat(size)), { m: 'mountain' }));
    expect(scene.side < CELL_SIDE).toBe(size > 24);
    const { width } = pictureSize(scene);
    const area = { left: Math.floor(width / 3), top: 0, right: Math.floor(width / 3) + 170, bottom: 230 };
    expect(differingPieces(scenePainter(scene), [...piecesOf(area, () => 1_500)].reverse(), scenePainter(scene)(area), area)).toEqual([]);
  });

  describe.each([8, 4, 2])('with cells of %i pixels', side => {
    const SIZE = 26;
    const grown = (shapes: readonly object[], width: number, height: number) => readTileRecipe({ ground: { base: '#777777' }, props: [{ width, height, grows: true, amount: 9, shapes }] }).recipe as TileRecipe;
    const recipes: Readonly<Record<string, TileRecipe>> = {
      mountain: recipeIn({}, 'mountain'),
      hills: recipeIn({}, 'hills'),
      'off its middle': grown([{ kind: 'peak', x: 12, w: 12, h: 15, color: '#884444' }], 24, 15),
      flat: grown([{ kind: 'dome', w: 24, h: 3, color: '#884444' }], 24, 3),
      glowing: grown([{ kind: 'ellipse', w: 14, h: 16, color: '#ffaa00', glow: true }], 14, 16),
    };
    const rows = (hole: At | null, size: number) => Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => (hole?.[0] === c && hole[1] === r ? 'g' : 'm')).join(''));
    const sceneOf = (recipe: TileRecipe, hole: At | null, size = SIZE) => atSide(hexScene(letterMap(rows(hole, size), { m: recipe, g: 'grass' })), [recipe, recipeIn({}, 'grass')], side);

    const withHole = paintedOnce(name => new Land(sceneOf(recipes[name], [9, 11], 16)));
    const withoutHole = paintedOnce(name => new Land(sceneOf(recipes[name], null)));
    beforeAll(() => {
      for (const name of Object.keys(recipes)) [withHole, withoutHole].forEach(paint => paint(name));
    });

    it.each(Object.keys(recipes).flatMap(name => [1, 5, 13, 31].map(width => [name, width] as const)))('paints the same in pieces of any width as at once: %s, %i wide', (name, width) => {
      const { land: { scene }, picture } = withHole(name);
      const land = new Land(scene);
      expect(differingPieces(landPainter(land), piecesOf(wholeBox(scene), () => 48 * width), picture)).toEqual([]);
      expect(Math.max(...Array.from(scene.terrain, (_, cell) => land.relief!.depthOf(cell)))).toBe(3);
    });

    const holes: readonly At[] = [[12, 13], [6, 7], [8, 7], [18, 8], [18, 11], [11, 7], [12, 8]];
    it.each(Object.keys(recipes).flatMap(name => holes.map(hole => [name, hole] as const)))('finds every pixel that differs once a cell changes: %s at %j', (name, hole) => {
      const before = withoutHole(name);
      const next = new Land(sceneOf(recipes[name], hole));
      const box = changedBetween(before.land, next);
      // Its neighbours can cover the changed cell wholly, so that a box is found and yet no pixel differs.
      if (!box) throw new Error('nothing changed');
      expect(differencesOutside(box, before.picture, wholePicture(next)).outside).toEqual([]);
    });
  });

  it('draws a mountain in the colours of its recipe alone', () => {
    const { recipe } = readTileRecipe({ ground: { base: '#101060' }, props: [{ amount: 9, width: 24, height: 15, grows: true, shapes: [{ kind: 'peak', w: 24, h: 15, color: '#2020c0', top: '#4040ff' }] }] });
    const { data } = painted(letterMap(Array.from({ length: 9 }, () => 'a'.repeat(9)), { a: recipe as TileRecipe }));
    let bright = 0;
    const notBlue: string[] = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) continue;
      if (data[i + 2] <= Math.max(data[i], data[i + 1])) notBlue.push(`pixel ${i / 4}: ${data.subarray(i, i + 3)}`);
      if (data[i + 2] === 255) bright++;
    }
    expect(notBlue).toEqual([]);
    expect(bright).toBeGreaterThan(200);
  });

  it('draws a growing prop of plain shapes larger, its outline no thicker', () => {
    const shroom = readTileRecipe({ ground: { base: '#000000' }, props: [{ width: 12, height: 12, grows: true, shapes: [{ kind: 'rect', w: 12, h: 12, color: '#ff0000' }] }] }).recipe as TileRecipe;
    const image = pictured(hexScene(letterMap(Array.from({ length: 11 }, () => 'a'.repeat(11)), { a: shroom })));
    let longest = 0;
    for (let y = 0; y < image.height; y++) {
      for (let x = 0, run = 0; x < image.width; x++) {
        run = colorAt(image, x, y)[0] > 150 ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
    }
    expect(longest).toBeGreaterThan(50);
    expect(longest).toBeLessThanOrEqual(66);
  });

  it('draws the lines between the cells, in the dark too, only where they are asked for', () => {
    const map = letterMap(['aaaa', 'aaaa', 'aaaa'], { a: flat('#80a060', 5) });
    const sight = new Set([...Array(12).keys()].filter(i => i % 4 < 3));
    const colors = ({ data }: Pixels) => new Set(Array.from({ length: data.length / 4 }, (_, i) => data.subarray(i * 4, i * 4 + 4).join()));
    expect(colors(pictured(hexScene(map))).size).toBe(1);
    expect(colors(painted(map)).size).toBe(2);

    const [plain, withLines] = [hexScene(seenAs(map, sight)), lined(map, sight)].map(pictured);
    const differing = Array.from({ length: plain.width * plain.height }, (_, i) => i)
      .filter(i => plain.data[i * 4] !== withLines.data[i * 4])
      .map(i => cellOfPixel(plain, CELL_SIDE, i % plain.width, Math.floor(i / plain.width))[0]);
    expect(new Set(differing)).toEqual(new Set([0, 1, 2, 3]));
    expect(differing.length).toBeLessThan(plain.width * plain.height / 10);
  });

  describe('at the edge of the map', () => {
    const COLORS = { a: '#336699', b: '#993333', c: '#339933', d: '#999933' };
    const tiles = Object.fromEntries(Object.entries(COLORS).map(([letter, base], i) => [letter, flat(base, i * 3)]));

    it.each([2, 3])('fills the gaps between the hexagons, each corner with the terrain of its cell, on %i rows', count => {
      const rows = ['accb', ...Array.from({ length: count - 2 }, () => 'cccc'), 'dcca'];
      const image = pictured(hexScene(letterMap(rows, tiles)));
      expect([image.width, image.height]).toEqual([4.5 * CELL_SIDE, (count + 0.5) * CELL_SIDE]);
      expect(Array.from({ length: image.width * image.height }, (_, i) => image.data[i * 4 + 3]).filter(alpha => alpha !== 255)).toEqual([]);
      const [right, bottom] = [image.width - 1, image.height - 1];
      const wrong: string[] = [];
      for (const [letter, x, y, dx, dy] of [['a', 0, 0, 1, 1], ['b', right, 0, -1, 1], ['d', 0, bottom, 1, -1], ['a', right, bottom, -1, -1]] as const) {
        for (let i = 0; i < 16; i++) {
          const [px, py] = [x + dx * (i % 4), y + dy * Math.floor(i / 4)];
          if (hexOf(colorAt(image, px, py)) !== COLORS[letter]) wrong.push(`${px},${py} is not ${letter}`);
        }
      }
      expect(wrong).toEqual([]);
    });

    it('dims the gap beside a marker in the dark no less than the ground nearer to it', () => {
      const map = letterMap(Array.from({ length: 5 }, () => 'aaaaa'), { a: flat('#c0c0c0', 5) }, [[0, 1], [4, 2]]);
      const sight = new Set([5, 14]);
      const image = pictured(hexScene(seenAs(map, sight)));
      const brightness = (x: number, y: number) => colorAt(image, x, y)[0];
      const [west, east] = [centerAt(0, 1), centerAt(4, 2)].map(({ x, y }) => [Math.floor(x * CELL_SIDE), Math.floor(y * CELL_SIDE)]);
      for (const past of [15, 18, 21]) {
        expect(brightness(west[0] - past, west[1])).toBeLessThanOrEqual(brightness(west[0] - 9, west[1]));
        expect(brightness(east[0] + past, east[1])).toBeLessThanOrEqual(brightness(east[0] + 9, east[1]));
      }
      expect(brightness(west[0], west[1])).toBeGreaterThan(100);
    });

    it('gives nothing away of a cell never seen', () => {
      const sight = new Set([...Array(36).keys()].filter(i => (i * 7) % 5 < 3));
      const pictures = ['g', 'm', 's'].map(hidden => {
        const rows = Array.from({ length: 6 }, (_, r) => Array.from({ length: 6 }, (_, c) => (sight.has(r * 6 + c) ? 'gfs'[(r + c) % 3] : hidden)).join(''));
        const map = letterMap(rows, { g: 'grass', f: 'forest', s: 'sea', m: 'mountain' });
        return painted(map, sight);
      });
      expect(pictures.slice(1).map(picture => firstDifference(picture, pictures[0]))).toEqual([null, null]);
    });
  });

  it('lays the higher terrain over the lower one, whichever is first in `looks`', () => {
    for (const [first, second] of [[2, 7], [7, 2]]) {
      const map = letterMap(['baba'], { a: flat('#112233', first), b: flat('#445566', second) });
      const image = painted(map);
      const [high, low]: [string, string] = first > second ? ['#112233', '#445566'] : ['#445566', '#112233'];
      const [highCell, lowCell]: [At, At] = first > second ? [[1, 0], [2, 0]] : [[2, 0], [1, 0]];
      const across = countIn(image, CELL_SIDE, lowCell, high);
      const back = countIn(image, CELL_SIDE, highCell, low);
      expect(across + countIn(image, CELL_SIDE, highCell, high)).toBeGreaterThan(back + countIn(image, CELL_SIDE, lowCell, low));
    }
  });

  it('shows a bank around a liquid another terrain lies over, and none between two liquids', () => {
    const land = flat('#445566', 5);
    const water = flat('#2f6f9f', 0, { liquid: true });
    const soil = '#7a4a34';
    const count = (map: HexMap) => countIn(painted(map), CELL_SIDE, [0, 0], soil);
    expect(count(letterMap(['ab'], { a: water, b: land }))).toBeGreaterThan(5);
    expect(count(letterMap(['ab'], { a: water, b: flat('#4a97c0', 1, { liquid: true }) }))).toBe(0);
    expect(count(letterMap(['ab'], { a: flat('#112233', 0), b: land }))).toBe(0);
  });

  it('lines a liquid with straight edges with stone, and foams in the colour of each liquid', () => {
    const land = flat('#445566', 5);
    const count = (base: string, edge: 'normal' | 'straight', color: string) => countIn(painted(letterMap(['bab'], { a: flat(base, 0, { liquid: true, edge }), b: land })), CELL_SIDE, [1, 0], color);
    const [soil, stone] = ['#7a4a34', '#7f7a73'];
    expect(count('#2f6f9f', 'normal', soil)).toBeGreaterThan(5);
    expect(count('#2f6f9f', 'normal', stone)).toBe(0);
    expect(count('#2f6f9f', 'straight', stone)).toBeGreaterThan(5);
    expect(count('#2f6f9f', 'straight', soil)).toBe(0);
    const foamOf = (base: string) => hexOf(lookOf(flat(base, 0, { liquid: true }), CELL_SIDE).bank.foam.map(Math.round));
    expect(foamOf('#2f6f9f')).not.toBe(foamOf('#c8401e'));
    for (const base of ['#2f6f9f', '#c8401e']) expect(count(base, 'normal', foamOf(base)), base).toBeGreaterThan(5);
  });

  it.each([['#2f6f9f', '#ffffff', 'lighter'], ['#cfe8f0', '#ffffff', 'darker'], ['#b0b4b8', '#506070', 'darker']])('foams on %s with waves of %s in a colour that shows, %s', (base, color, side) => {
    const { bank } = lookOf(flat(base, 0, { liquid: true, ground: { base, layers: [{ pattern: 'waves', color, size: 6, amount: 2 }] } }), CELL_SIDE);
    const over = lightness([...bank.foam]) - lightness(rgbOf(base));
    expect(side === 'lighter' ? over : -over).toBeGreaterThan(30);
  });

  describe('a strip that goes over water', () => {
    const PLANKS = '#c08040';
    const isWood = (color: string) => {
      const [red, green, blue] = rgbOf(color);
      return Math.abs(red / green - 1.5) < 0.12 && Math.abs(blue / green - 0.5) < 0.12;
    };
    /** How many pixels of each cell of the middle row are of planks. */
    const planksIn = (rows: readonly string[], strip: TileRecipe['strip']) => {
      const image = painted(letterMap(rows, { g: flat('#4a9a4a', 5), w: flat('#2f6f9f', 0, { liquid: true, edge: 'straight' }), l: flat('#2f6f9f', 0, { liquid: true }), p: flat('#808080', 3, { strip }) }));
      const at = Math.floor(rows.length / 2);
      const counts = Array.from(rows[at], () => 0);
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const [col, row] = cellOfPixel(image, CELL_SIDE, x, y);
          if (row === at && isWood(hexOf(colorAt(image, x, y)))) counts[col]++;
        }
      }
      return counts;
    };
    const RIVER = ['ggwgg', 'ggwgg', 'ppppp', 'ggwgg', 'ggwgg'];
    const LAKE = ['gglllgg', 'gglllgg', 'ppppppp', 'gglllgg', 'gglllgg'];

    it('has planks there and nowhere else', () => {
      const [west, by, over, beyond, east] = planksIn(RIVER, { width: 4, planks: PLANKS });
      expect([west, by, east]).toEqual([0, 0, 0]);
      // The river bends into the next cell, and the planks with it.
      expect(over).toBeGreaterThan(beyond);
    });

    it('has them all the way over a lake', () => {
      const [west, , ...rest] = planksIn(LAKE, { width: 4, planks: PLANKS });
      expect([west, rest[4]]).toEqual([0, 0]);
      for (const over of rest.slice(0, 3)) expect(over).toBeGreaterThan(CELL_SIDE * 3);
    });

    it('has them from one bank to the other over a river at a slant', () => {
      for (const rows of [['gwgggg', 'gwgggg', 'pppppp', 'ggwggg', 'ggwggg'], ['ggwggg', 'ggwggg', 'pppppp', 'gwgggg', 'gwgggg']]) {
        const counts = planksIn(rows.map(row => row.replaceAll('w', 'l')), { width: 4, planks: PLANKS });
        const straight = planksIn(['ggwggg', 'ggwggg', 'pppppp', 'ggwggg', 'ggwggg'].map(row => row.replaceAll('w', 'l')), { width: 4, planks: PLANKS });
        expect(counts.reduce((sum, count) => sum + count, 0)).toBeGreaterThan(straight.reduce((sum, count) => sum + count, 0));
      }
    });

    it('has them to its end where that is in the water, and none along a shore', () => {
      const [, , by, end] = planksIn(['gglllg', 'gglllg', 'ppppll', 'gglllg', 'gglllg'], { width: 4, planks: PLANKS });
      expect(Math.min(by, end)).toBeGreaterThan(CELL_SIDE * 2);
      expect(planksIn(['llllll', 'llllll', 'pppppp', 'gggggg', 'gggggg'], { width: 4, planks: PLANKS })).toEqual([0, 0, 0, 0, 0, 0]);
    });

    it('paints them in parts as at once', () => {
      const scene = hexScene(letterMap(['gwggll', 'gwggll', 'tttttt', 'ggwgtl', 'ggwggt'], { g: 'grass', w: 'river', l: 'lake', t: 'track' }));
      // Each piece by a painter of its own, which has looked for no water before.
      expect(differingPieces(box => scenePainter(scene)(box), piecesOf(wholeBox(scene), () => 700), pictured(scene))).toEqual([]);
    });

    it('keeps its own ground there without any', () => {
      expect(planksIn(RIVER, { width: 4 })).toEqual([0, 0, 0, 0, 0]);
    });
  });

  it('stands props on their terrain, over the next cells too, but not on the marker of a cell', () => {
    const tiles = { a: flat('#224422', 5, { props: [FLOWER] }), b: flat('#112233', 5) };
    const rows = ['bbbbb', 'baaab', 'bbbbb'];
    const image = painted(letterMap(rows, tiles));
    const pink = (picture: Pixels, cell: At) => countIn(picture, CELL_SIDE, cell, '#ff00ff');
    expect(pink(image, [2, 1])).toBeGreaterThan(50);

    const marked = painted(letterMap(rows, tiles, [[2, 1]]));
    expect(pink(marked, [2, 1])).toBeLessThan(pink(image, [2, 1]));
    const [x, y] = [3 * CELL_SIDE, 1.75 * CELL_SIDE];
    for (let j = -4; j <= 4; j++) {
      for (let i = -4; i <= 4; i++) expect(hexOf(colorAt(marked, x + i, y + j)), `${i},${j}`).not.toBe('#ff00ff');
    }
  });

  it('spreads props over the borders between cells of one terrain as thickly as over their middles', () => {
    const image = painted(letterMap(Array.from({ length: 12 }, () => 'a'.repeat(12)), { a: flat('#224422', 5, { props: [{ ...FLOWER, amount: 7 }] }) }));
    const [border, middle] = [{ pink: 0, all: 0 }, { pink: 0, all: 0 }];
    for (let y = 0; y < image.height; y++) {
      for (let x = 0; x < image.width; x++) {
        const cell = cellOfPixel(image, CELL_SIDE, x, y);
        if (Math.min(...cell) < 1 || Math.max(...cell) > 10) continue;
        const centre = centerAt(...cell);
        const share = hexDistance((x + 0.5) / CELL_SIDE - centre.x, (y + 0.5) / CELL_SIDE - centre.y) > -0.17 ? border : middle;
        share.all++;
        if (hexOf(colorAt(image, x, y)) === '#ff00ff') share.pink++;
      }
    }
    expect(border.pink / border.all / (middle.pink / middle.all)).toBeGreaterThan(0.8);
    expect(border.pink / border.all / (middle.pink / middle.all)).toBeLessThan(1.25);
  });

  it.each([
    ['all but a corner of', 'lower', 3, 0.02],
    ['all of', 'higher', 7, 0],
  ])('keeps %s the props of cells with no other of their terrain around them inside those cells, beside %s land', (_share, _land, height, most) => {
    const size = Array.from({ length: 12 }, (_, i) => i);
    const alone = size.flatMap(r => size.map((c): At => [c, r])).filter(([col, row]) => col % 3 === 1 && row % 3 === 1);
    const rows = size.map(r => size.map(c => (r % 3 === 1 && c % 3 === 1 ? 'a' : 'b')).join(''));
    const image = painted(letterMap(rows, { a: flat('#224422', 5, { props: [FLOWER] }), b: flat('#112233', height) }));
    const inside = alone.reduce((count, cell) => count + countIn(image, CELL_SIDE, cell, '#ff00ff'), 0);
    const pink = Array.from({ length: image.data.length / 4 }, (_, i) => hexOf([...image.data.subarray(i * 4, i * 4 + 3)])).filter(color => color === '#ff00ff').length;
    expect(inside).toBeGreaterThan(20 * alone.length);
    expect((pink - inside) / pink).toBeLessThanOrEqual(most);
  });

  it.each([
    ['due south', (r: number) => (r + 1) % 2 + 3, 3, 8],
    ['due south between higher land', (r: number) => (r + 1) % 2 + 3, 8, 3],
    ['at a slant', (r: number) => 1 + Math.floor(r / 2), 3, 8],
  ])('draws a road one cell wide %s without a break, about as wide everywhere', (_case, colOf, road, land) => {
    const rows = Array.from({ length: 11 }, (_, r) => Array.from({ length: 8 }, (_, c) => (c === colOf(r) ? 'r' : 'l')).join(''));
    const image = painted(letterMap(rows, { r: flat('#b58d5c', road), l: flat('#7c766f', land) }));
    const isRoad = (x: number, y: number) => {
      const [r, , b] = colorAt(image, x, y);
      return r - b > 25;
    };
    const widths: number[] = [];
    for (let y = 2 * CELL_SIDE; y < 9 * CELL_SIDE; y++) widths.push(Array.from({ length: image.width }, (_, x) => x).filter(x => isRoad(x, y)).length);
    expect(Math.min(...widths)).toBeGreaterThanOrEqual(CELL_SIDE / 2);
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(CELL_SIDE * 0.7);
  });

  it('draws every pattern and shape without a value out of range', () => {
    for (const pattern of TILE_PATTERNS) {
      const { recipe } = readTileRecipe({ ground: { base: '#000000', layers: [{ pattern, color: '#ffffff', size: 4, amount: 5 }] } });
      const light = [...paintSample(recipe as TileRecipe).data].filter((value, i) => i % 4 === 0 && value > 128).length;
      expect(light, pattern).toBeGreaterThan(3);
      expect(light, pattern).toBeLessThan(CELL_SIDE * CELL_SIDE);
    }
    for (const kind of ['rect', 'ellipse', 'dome', 'triangle', 'triangle_down', 'diamond', 'line', 'peak', 'mound']) {
      for (const glow of [false, true]) {
        const { recipe } = readTileRecipe({ ground: { base: '#000000' }, props: [{ amount: 9, width: 10, height: 10, shapes: [{ kind, x: 1, y: 1, w: 8, h: 8, color: '#ff0000', glow }] }] });
        const image = paintSample(recipe as TileRecipe);
        const red = Array.from({ length: CELL_SIDE * CELL_SIDE }, (_, i) => image.data[i * 4]).filter(value => value > 128).length;
        expect(red, `${kind} ${glow}`).toBeGreaterThan(8);
      }
    }
  });

  describe('under fog', () => {
    /** The cells seen: a blob in the middle of 9 × 9 cells. */
    const COLS = 9;
    const within = (reach: number) => new Set([...Array(81).keys()].filter(i => (i % COLS - 4) ** 2 + (Math.floor(i / COLS) - 4) ** 2 <= reach));
    const sight = within(5);
    const rowsWith = (hidden: string) => Array.from({ length: 9 }, (_, r) => Array.from({ length: COLS }, (_, c) => (sight.has(r * COLS + c) ? 'gwm'[(r + c) % 3] : hidden)).join(''));
    const tiles = { g: flat('#224422', 5, { props: [FLOWER] }), w: 'sea', m: 'mountain', f: 'forest', t: 'town', x: null } as const;

    it('gives nothing away of a cell never seen: neither its terrain nor a marker on it changes one pixel', () => {
      const base = painted(letterMap(rowsWith('g'), tiles), sight);
      for (const hidden of ['w', 'm', 'f', 't', 'x']) expect(firstDifference(painted(letterMap(rowsWith(hidden), tiles), sight), base), hidden).toBeNull();
      const outside = Array.from({ length: 81 }, (_, i) => i).filter(i => !sight.has(i)).map(i => atNumber(COLS, i));
      expect(firstDifference(painted(letterMap(rowsWith('f'), tiles, outside), sight), base)).toBeNull();
    });

    it('stands a settlement on land seen alone', () => {
      const rowsBeside = (hidden: string) => rowsWith(hidden).map((row, r) => [...row].map((id, c) => (sight.has(r * COLS + c) && (r + c) % 4 > 0 ? 't' : id)).join(''));
      const base = painted(letterMap(rowsBeside('g'), tiles), sight);
      for (const hidden of ['w', 'm', 'f', 't', 'x']) expect(firstDifference(painted(letterMap(rowsBeside(hidden), tiles), sight), base), hidden).toBeNull();
    });

    describe('gives nothing away of what lies beside tall mountains', () => {
      const size = 16;
      const isSeen = (c: number, r: number) => (c - 7) ** 2 + (r - 7) ** 2 <= 30;
      const seen = new Set([...Array(size * size).keys()].filter(i => isSeen(i % size, Math.floor(i / size))));
      const besideMountains = paintedOnce(hidden => new Land(lined(letterMap(Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => (isSeen(c, r) ? 'm' : hidden)).join('')), tiles), seen)));

      it.each(['g', 'w', 'x'])('they stand by what was seen alone, not by "%s"', hidden => {
        expect(firstDifference(besideMountains(hidden).picture, besideMountains('m').picture)).toBeNull();
      });
    });

    it('paints a cell never seen dark, and lets no prop stand into it', () => {
      const map = letterMap(Array.from({ length: 5 }, () => 'aaaaa'), { a: flat('#224422', 5, { props: [FLOWER] }) });
      const inside = ([col, row]: At) => Math.min(col, row) >= 1 && Math.max(col, row) <= 3;
      const middle = Array.from({ length: 25 }, (_, i) => atNumber(5, i)).filter(inside);
      const image = painted(map, new Set(middle.map(cell => numberOf(5, cell))));
      let pink = 0;
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const [r, g, b] = colorAt(image, x, y);
          if (inside(cellOfPixel(image, CELL_SIDE, x, y))) pink += r > 150 && g < 50 ? 1 : 0;
          else expect(Math.max(r, g, b), `${x},${y}`).toBeLessThan(50);
        }
      }
      expect(pink).toBeGreaterThan(20);
    });

    it('leaves the land away from the cells never seen as it is without them', () => {
      const map = letterMap(rowsWith('g'), { ...tiles, g: 'road', m: 'beach' });
      const inner = within(2);
      const [clear, foggy] = [painted(map), painted(map, within(11))];
      const isInner = (cell: At) => inner.has(numberOf(COLS, cell));
      const innerPixels = Array.from({ length: clear.width * clear.height }, (_, at) => at).filter(at => isInner(cellOfPixel(clear, CELL_SIDE, at % clear.width, Math.floor(at / clear.width))));
      expect(innerPixels.length).toBeGreaterThan(inner.size * CELL_SIDE * CELL_SIDE * 0.9);
      const [all, some] = [clear, foggy].map(pixelWords);
      expect(innerPixels.filter(at => some[at] !== all[at]).map(at => `${at % clear.width},${Math.floor(at / clear.width)}`)).toEqual([]);
    });

    it('fades the land into the dark over half a cell and more, whole at the first cell never seen', () => {
      const map = letterMap(Array.from({ length: 5 }, () => 'aaaaaa'), { a: flat('#80a060', 5) });
      const image = painted(map, new Set([...Array(30).keys()].filter(i => i % 6 < 3)));
      const border = 3 * CELL_SIDE;
      const lines = [0.75, 2.75, 4.75].map(y => Array.from({ length: 30 }, (_, i) => colorAt(image, border - 1 - i, y * CELL_SIDE)[1]));
      expect(Math.max(...lines.map(green => green[0]))).toBeLessThan(0xa0 * 0.15);
      expect(lines.flat().filter(value => value > 0xa0 * 0.15 && value < 0xa0 * 0.98).length / lines.length).toBeGreaterThan(CELL_SIDE * 0.35);
      expect(lines.map(green => green.at(-1))).toEqual([0xa0, 0xa0, 0xa0]);
    });

    it('keeps the middle of a cell with a marker clear, with the dark all around', () => {
      const map = letterMap(['aaa', 'aaa', 'aaa'], { a: flat('#80a060', 5) }, [[1, 1]]);
      const image = painted(map, new Set([numberOf(3, [1, 1])]));
      const green = (away: number) => colorAt(image, 2 * CELL_SIDE + away, 1.75 * CELL_SIDE)[1];
      expect([-4, 0, 3].map(green)).toEqual([0xa0, 0xa0, 0xa0]);
      expect(green(11)).toBeLessThan(0xa0 * 0.35);
    });
  });
});

describe('changedBox', () => {
  const tiles = { g: 'grass', w: 'sea', m: 'mountain' } as const;
  const SIDE = 18;
  const rows = Array.from({ length: SIDE }, (_, r) => Array.from({ length: SIDE }, (_, c) => 'gwm'[(r * 5 + c * 3) % 7 % 3]).join(''));
  const changedRows = ([col, row]: At, to: string) => rows.map((line, r) => (r === row ? line.slice(0, col) + to + line.slice(col + 1) : line));
  const WIDE = 26;
  const MID = WIDE / 2;
  const wide = Array.from({ length: WIDE }, () => 'm'.repeat(WIDE));
  const wideSight = new Set(Array(WIDE * WIDE).keys());
  const all = new Set(Array(SIDE * SIDE).keys());
  /** Wide mountains, at half the pixels a cell to paint all of their many cells in a quarter of the time. */
  const mountains = (map: HexMap, seen: Seen | null = null) => atSide(lined(map, seen), Object.values(tiles).map(id => recipeIn({}, id)), CELL_SIDE / 2);

  it.each([
    ['a terrain', () => [lined(letterMap(rows, tiles)), lined(letterMap(changedRows([8, 8], rows[8][8] === 'g' ? 'm' : 'g'), tiles))] as const],
    ['the sight of a cell', () => [lined(letterMap(rows, tiles), new Set([...all].filter(at => at !== numberOf(SIDE, [8, 8])))), lined(letterMap(rows, tiles), all)] as const],
    ['a cell inside wide mountains', () => [mountains(letterMap(wide, tiles)), mountains(letterMap(wide.map((row, r) => (r === MID ? row.slice(0, MID) + 'g' + row.slice(MID + 1) : row)), tiles))] as const],
    ['the sight of a cell inside wide mountains', () => [mountains(letterMap(wide, tiles), new Set([...wideSight].filter(at => at !== MID * WIDE + MID))), mountains(letterMap(wide, tiles), wideSight)] as const],
    ['a cell to keep clear inside wide mountains', () => [mountains(letterMap(wide, tiles)), mountains(letterMap(wide, tiles, [[MID, MID]]))] as const],
    ['a cell to keep clear', () => [lined(letterMap(rows, tiles), all), lined(letterMap(rows, tiles, [[8, 8], [9, 8], [8, 9], [9, 9]]), all)] as const],
  ])('holds every pixel that differs once %s changes, and not the whole picture', (_case, scenes) => {
    const [before, next] = scenes().map(scene => new Land(scene));
    const box = changedBetween(before, next);
    if (!box) throw new Error('nothing changed');
    const now = wholePicture(next);
    const { count, outside } = differencesOutside(box, wholePicture(before), now);
    expect(outside).toEqual([]);
    expect(count).toBeGreaterThan(0);
    expect((box.right - box.left) * (box.bottom - box.top)).toBeLessThan(now.width * now.height / 4);
  });

  it.each(['the sight of a cell', 'a cell to keep clear'])('holds every pixel that differs once %s changes inside mountains of full size', what => {
    const size = 16;
    const middle = numberOf(size, [8, 8]);
    const land = (changed: boolean) => {
      const seen = [...Array(size * size).keys()].filter(at => changed || what === 'a cell to keep clear' || at !== middle);
      const places: readonly At[] = changed && what === 'a cell to keep clear' ? [[8, 8]] : [];
      return new Land(lined(letterMap(Array.from({ length: size }, () => 'm'.repeat(size)), tiles, places), new Set(seen)));
    };
    const [before, next] = [land(false), land(true)];
    expect(before.scene.side).toBe(CELL_SIDE);
    const { count, outside } = differencesOutside(changedBetween(before, next)!, wholePicture(before), wholePicture(next));
    expect(outside).toEqual([]);
    expect(count).toBeGreaterThan(0);
  });

  it.each([83, 95, 110])('is of whole pixels that can be painted once one cell of a map %i cells a side changes', size => {
    const wide = Array.from({ length: size }, () => 'g'.repeat(size));
    const before = lined(letterMap(wide, tiles));
    expect(before.side).toBeLessThan(CELL_SIDE);
    for (const cell of [[0, 0], [39, 40], [size - 1, size - 1]] as const) {
      const next = lined(letterMap(wide.map((row, r) => (r === cell[1] ? row.slice(0, cell[0]) + 'm' + row.slice(cell[0] + 1) : row)), tiles));
      const box = boxBetween(before, next)!;
      expect(Object.values(box).every(Number.isInteger), cell.join()).toBe(true);
      expect(scenePainter(next)(box).data).toHaveLength((box.right - box.left) * (box.bottom - box.top) * 4);
    }
  });

  it('stays around the cells of a terrain whose density changes, not all of the land it is one piece with', () => {
    const wood = (density: 'normal' | 'dense') => lined(letterMap(Array.from({ length: 6 }, () => 'ff' + 'o'.repeat(18)), { f: { kind: 'forest', density }, o: { kind: 'forest', density: 'sparse' } }));
    const box = boxBetween(wood('normal'), wood('dense'))!;
    expect(box.left).toBe(0);
    expect(box.right).toBeLessThan(6 * CELL_SIDE);
  });

  it('holds all of a town that stands on land which looks another way', () => {
    const town = (tone: 'normal' | 'dark') => lined(letterMap(['wwwwwwwwwwww', 'gttttttttttt', 'wwwwwwwwwwww'], { w: 'sea', g: { kind: 'grass', tone }, t: 'town' }));
    const [before, next] = [town('normal'), town('dark')];
    expect(differencesOutside(boxBetween(before, next)!, pictured(before), pictured(next)).outside).toEqual([]);
  });

  it.each(Array.from({ length: 24 }, (_, i) => i))('holds every pixel that differs once cells or a look change on a map of terrains some of which have the same ground, map %i', seed => {
    let drawn = 0;
    const pick = <T>(list: readonly T[]): T => list[Math.floor(hash(seed, drawn++, 1) * list.length)];
    const [cols, count] = [12, 8];
    const numbers = (length: number) => Array.from({ length }, (_, i) => i);
    const densities = ['sparse', 'normal', 'dense'] as const;
    const kinds = ['grass', 'forest', 'mountain', 'town', 'river', 'road', 'wall', 'farmland', 'snow'] as const;
    const first = numbers(6).map(i => ({ kind: pick(i < 2 ? kinds.slice(0, 3) : kinds), density: pick(densities) }));
    const looks: readonly KindLook[] = [...first, { ...first[0], density: pick(densities) }, { ...first[1], density: pick(densities) }];
    const cells = numbers(cols * 10);
    const middles = numbers(12).map(() => ({ cell: pick(cells), look: pick(numbers(count)) }));
    const farOff = (a: number, b: number) => Math.hypot(a % cols - b % cols, Math.floor(a / cols) - Math.floor(b / cols));
    const dark = new Set(seed % 4 === 0 ? numbers(12).map(() => pick(cells)) : []);
    const map: HexMap = {
      cols,
      rows: 10,
      cells: cells.map(cell => (dark.has(cell) ? UNSEEN : middles.reduce((near, middle) => (farOff(middle.cell, cell) < farOff(near.cell, cell) ? middle : near)).look)),
      looks,
      keepClear: seed % 5 === 0 ? [pick(cells)] : [],
    };
    const [at, look] = [pick(cells), pick(numbers(count))];
    const change = pick([{ density: pick(densities) }, { tone: 'dark' }, { size: 'large' }] as const);
    const changed: HexMap = seed % 2 ? { ...map, cells: Array.from(map.cells, (of, cell) => (cell === at ? look : of)) } : { ...map, looks: looks.map((same, i) => (i === look ? { ...same, ...change } : same)) };
    const [before, next] = [map, changed].map(one => new Land(hexScene(one)));
    const box = changedBetween(before, next) ?? { left: 0, top: 0, right: 0, bottom: 0 };
    expect(differencesOutside(box, wholePicture(before), wholePicture(next)).outside).toEqual([]);
  });

  it('stays around a cell that changes away from the roads of a map, and holds all of a road that turns', () => {
    const land = (row: string) => new Land(lined(letterMap(['gggggggggggggggg', 'gggggggggggggggg', '================', 'gggggggggggggggg', 'gggggggggggggggg', 'gggggggggggggggg', row, 'gggggggggggggggg'], { g: 'grass', '=': 'road', d: 'desert' })));
    const box = changedBetween(land('gggggggggggggggg'), land('gggggggdgggggggg'))!;
    expect((box.right - box.left) / CELL_SIDE).toBeLessThan(7);
    expect(box.top / CELL_SIDE).toBeGreaterThan(2);
  });

  it('is nothing for a map that shows the same, a change in a cell never seen included', () => {
    const sight = new Set([...all].filter(at => at < 5 * SIDE));
    const before = lined(letterMap(rows, tiles), sight);
    expect(boxBetween(before, lined(letterMap(rows, tiles), sight))).toBeNull();
    expect(boxBetween(before, lined(letterMap(changedRows([9, 9], rows[9][9] === 'g' ? 'w' : 'g'), tiles), sight))).toBeNull();
  });

  it('reaches no further around land without mountains near it because the map has some elsewhere', () => {
    const plain = (lake: string, north: string) => lined(letterMap([...Array.from({ length: 4 }, () => north.repeat(30)), ...Array.from({ length: 26 }, (_, r) => (r === 14 ? 'g'.repeat(14) + lake + 'g'.repeat(15) : 'g'.repeat(30)))], tiles));
    const alone = boxBetween(plain('g', 'g'), plain('w', 'g'));
    expect(alone).not.toBeNull();
    expect(boxBetween(plain('g', 'm'), plain('w', 'm'))).toEqual(alone);
  });

  it('is the whole picture once the lines between the cells are turned on or off', () => {
    const map = letterMap(rows, tiles);
    expect(boxBetween(lined(map), hexScene(map))).toEqual(wholeBox(lined(map)));
  });

  it('is the whole picture for a map of another size, or once every terrain looks another way', () => {
    const before = lined(letterMap(rows, tiles));
    const larger = lined(letterMap([...rows, rows[0]], tiles));
    expect(boxBetween(before, larger)).toEqual(wholeBox(larger));
    const other = lined(letterMap(rows, { g: 'snow', w: 'lake', m: 'hills' }));
    expect(boxBetween(before, other)).toEqual(wholeBox(other));
  });
});

describe('pixelsPerCell', () => {
  it('gives a cell 24 pixels, and fewer on a map with too many of them', () => {
    expect(pixelsPerCell({ cols: 12, rows: 29 })).toBe(CELL_SIDE);
    for (const [cols, rows] of [[200, 200], [5000, 1], [1, 5000], [1000, 900]]) {
      const side = pixelsPerCell({ cols, rows });
      expect(side % 2).toBe(0);
      expect(side).toBeGreaterThanOrEqual(2);
      const [width, height] = [(cols + 0.5) * side, (rows + 0.5) * side];
      expect(width * height, `${cols} × ${rows}`).toBeLessThanOrEqual(4_000_000);
      expect(Math.max(width, height)).toBeLessThanOrEqual(16_384);
    }
  });
});

describe('recipeOf', () => {
  it('gives a terrain its own look, a built-in one by name, and without either its colour of the palette without a prop', () => {
    const own = flat('#010203', 3);
    const drawn = recipeOf(own);
    expect(drawn).toEqual(own);
    expect(recipeOf(own)).toBe(drawn);
    expect(recipeOf({ kind: 'forest' })).toBe(recipeIn({}, 'forest'));
    for (const look of [undefined, null, { kind: 'plain' }] as const) {
      const plain = recipeOf(look, {}, TERRAIN_PALETTE.length + 1);
      expect(plain.ground.base).toBe(TERRAIN_PALETTE[1]);
      expect(plain.props).toEqual([]);
    }
  });

  it('gives a large building of a kind its picture in the style, on the ground that the style has around one, the same each time', () => {
    const recipe = recipeOf({ kind: 'structure', building: 'temple' });
    const { props, ...around } = recipeIn({}, 'structure');
    expect(recipe).toMatchObject(around);
    expect(recipe.props).toHaveLength(1);
    expect(recipe.props[0].shapes).not.toEqual(props[0].shapes);
    expect(recipeOf({ kind: 'structure', building: 'temple' })).toBe(recipe);
    expect(recipeOf({ kind: 'structure', building: 'temple', style: 'eastern' }).props[0].shapes).not.toEqual(recipe.props[0].shapes);
    expect(recipeOf({ kind: 'structure', building: 'temple', size: 'large', tone: 'dark' })).toEqual({ ...recipe, size: 'large', tone: 'dark' });
    const bare = { ...recipeIn({}, 'structure'), props: [] };
    expect(recipeOf({ kind: 'structure', building: 'temple' }, { style: { structure: bare } })).toMatchObject({ ground: bare.ground, props: recipe.props.map(({ shapes }) => ({ shapes })) });
    expect(() => recipeOf({ kind: 'structure', building: 'pagoda' as never })).toThrow('"pagoda": No building has this name');
  });

  it('gives a prop that names its picture the shapes of it, and leaves the others as written', () => {
    const own = { ...flat('#010203', 3, { tone: 'dark' }), props: [FLOWER, { name: 'coral', amount: 3, part: 'bare_tree' }] } as const;
    const { props, ...rest } = recipeOf(own);
    expect(rest).toEqual({ height: 3, liquid: false, ground: { base: '#010203', layers: [] }, tone: 'dark' });
    expect(props).toEqual([FLOWER, { ...recipeIn({ style: 'gothic' }, 'grass').props[1], name: 'coral', amount: 3 }]);
  });

  it('lays what is changed of a look over it, and leaves the look itself as it is', () => {
    const look = { kind: 'forest', density: 'dense', size: 'normal', tone: 'dark' } as const;
    expect(recipeOf(look)).toEqual({ ...recipeIn({}, 'forest'), density: 'dense', tone: 'dark' });
    expect(recipeIn({}, 'forest')).not.toHaveProperty('density');
    expect(recipeOf({ kind: 'forest', density: 'normal', tone: 'normal' })).toBe(recipeIn({}, 'forest'));
    expect(recipeOf({ kind: 'plain', tone: 'dark' }, {}, 1)).toMatchObject({ ground: { base: TERRAIN_PALETTE[1] }, props: [], tone: 'dark' });
  });
});

describe('TERRAIN_PALETTE', () => {
  it('has at least ten colours, all different', () => {
    expect(TERRAIN_PALETTE.length).toBeGreaterThanOrEqual(10);
    expect(new Set(TERRAIN_PALETTE).size).toBe(TERRAIN_PALETTE.length);
  });
});

describe('paintSample', () => {
  it.each(MAP_SCALES.flatMap(scale => STYLE_IDS.map(style => [style, scale] as const)))('draws a full square that tells one look of the %s style from another on the map of a %s', (style, scale) => {
    const kinds = kindsAt(scale);
    const samples = kinds.map(id => paintSample(recipeIn({ style, scale }, id)));
    for (const { width, height, data } of samples) {
      expect([width, height]).toEqual([CELL_SIDE, CELL_SIDE]);
      expect(data.every((value, i) => i % 4 !== 3 || value === 255)).toBe(true);
    }
    expect(new Set(samples.map(({ data }) => data.join())).size).toBe(samples.length);
  });

  it.each(STYLE_IDS)('has a bridge of the %s style with the water behind it', style => {
    const { data } = paintSample(recipeIn({ style }, 'bridge'));
    const [red, , blue] = data;
    expect(blue - red).toBeGreaterThan(80);
  });

  it.each(STYLE_IDS)('has one of the villas of the %s style, as good as whole', style => {
    const recipe = recipeIn({ style }, 'villas');
    const [own, bare] = [recipe, { ...recipe, plots: undefined, props: [] }].map(paintSample);
    const others = Array.from({ length: CELL_SIDE * CELL_SIDE }, (_, i) => [0, 1, 2].some(at => own.data[i * 4 + at] !== bare.data[i * 4 + at])).filter(Boolean);
    expect(others.length).toBeGreaterThan(CELL_SIDE * CELL_SIDE / 2);
  });

  it.each(STYLE_IDS)('has the boat of a ferry of the %s style, whole and well to be seen', style => {
    const recipe = recipeIn({ style }, 'ferry');
    const [own, other] = [recipe, { ...recipe, ferry: { ...recipe.ferry!, color: '#ff00ff', trim: '#ff00ff', roof: '#ff00ff', sail: '#ff00ff', lamp: undefined, glass: undefined } }].map(paintSample);
    const isBoat = (x: number, y: number) => [0, 1, 2].some(i => own.data[(y * CELL_SIDE + x) * 4 + i] !== other.data[(y * CELL_SIDE + x) * 4 + i]);
    const all = Array.from({ length: CELL_SIDE * CELL_SIDE }, (_, i) => [i % CELL_SIDE, Math.floor(i / CELL_SIDE)] as const);
    expect(all.filter(([x, y]) => isBoat(x, y)).length).toBeGreaterThan(50);
    expect(all.filter(([x, y]) => (x === 0 || y === 0 || x === CELL_SIDE - 1 || y === CELL_SIDE - 1) && isBoat(x, y))).toEqual([]);
  });
});
