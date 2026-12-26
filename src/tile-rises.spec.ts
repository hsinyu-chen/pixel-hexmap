import { beforeAll, describe, expect, it } from 'vitest';
import { UNSEEN, type HexMap } from './hex-map.js';
import { Land } from './tile-land.js';
import { lookOf } from './tile-look.js';
import { hash } from './tile-noise.js';
import { landPainter, waterPainter } from './tile-paint.js';
import { rgbOf, type Pixels } from './tile-pixels.js';
import { CELL_SIDE, readTileRecipe, type TileRecipe } from './tile-recipe.js';
import { RISES } from './tile-rises.js';
import { hexScene, wholeBox, type HexScene } from './hex-scene.js';
import { drawSprite, type Sprite } from './tile-sprite.js';
import { SHADOW } from './tile-summits.js';
import { letterMap } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference, wholePicture } from './testing/picture-compare.js';

const readable = (raw: object) => readTileRecipe(raw).recipe as TileRecipe;
const GREEN = { base: '#30a030', layers: [] };
const MOUND = { width: 24, height: 7, amount: 4, grows: true, shapes: [{ kind: 'mound', w: 24, h: 7, color: '#40b040' }] };
const BLUE_PEAK = { width: 24, height: 15, amount: 6, grows: true, shapes: [{ kind: 'peak', w: 24, h: 15, color: '#2020c0', top: '#4040ff' }] };
const HILLS = readable({ height: 6, ground: GREEN, props: [MOUND] });
const HIGH_HILLS = readable({ height: 6, ground: GREEN, props: [BLUE_PEAK] });
const BLUE_MOUNTAINS = readable({ height: 8, ground: { base: '#707070' }, props: [BLUE_PEAK] });
const BLUE_WALL = readable({ height: 8, ground: { base: '#2020c0' }, strip: { width: 3, wall: { rises: 9, face: '#1010a0', edge: '#3030e0' } } });

/** The scene with nothing drawn of what grows by a rule that `isBare` holds for, everything else where it was. */
const without = (scene: HexScene, isBare: (rule: unknown) => boolean): HexScene => ({ ...scene, looks: scene.looks.map(look => ({ ...look, growing: look.growing.map(prop => (isBare(prop.rule) ? { ...prop, parts: [] } : prop)) })) });
const eachPixel = ({ width, data }: Pixels, visit: (at: number, x: number, y: number) => void) => {
  for (let at = 0; at < data.length / 4; at++) visit(at, at % width, Math.floor(at / width));
};
const isSame = (a: Pixels, b: Pixels, at: number) => [0, 1, 2].every(k => a.data[at * 4 + k] === b.data[at * 4 + k]);
const isBlue = ({ data }: Pixels, at: number) => data[at * 4 + 2] > data[at * 4 + 1] + 10;

describe('mounds', () => {
  it('are drawn on their own land alone, and over nothing that stands on another', () => {
    const rows = ['.............', '.mmmhhhhhhh..', '.mmmhhhhhhhh.', '.mmhhrhhhhhh.', '..mmhrhhwwwww', '.hhhhrhhhhhh.', '.hhhhhrrrrrrr', '...h...hhhh..', '.h...h..hh.h.', '.............'];
    const sceneOf = (hills: TileRecipe) => hexScene(letterMap(rows, { '.': 'grass', h: hills, m: BLUE_MOUNTAINS, r: 'road', w: BLUE_WALL }));
    const scene = sceneOf(HILLS);
    const land = new Land(scene);
    const isMound = (rule: unknown) => rule === RISES.mound;
    const [drawn, bare, onRed] = [scene, without(scene, isMound), without(sceneOf({ ...HILLS, ground: { base: '#a03030', layers: [] } }), isMound)].map(some => wholePicture(new Land(some)));
    // The foot of a mountain lets what is behind it show.
    const isHidden = (at: number) => isBlue(bare, at) && isSame(bare, onRed, at);
    const wrong: string[] = [];
    let [changed, slopes] = [0, 0];
    eachPixel(drawn, (at, x, y) => {
      const isHills = land.terrainAt(x, y) === 1;
      if (isHills && isHidden(at)) slopes++;
      if (isSame(drawn, bare, at)) return;
      changed++;
      if (!isHills || isHidden(at)) wrong.push(`${x},${y}`);
    });
    expect(wrong).toEqual([]);
    expect(changed).toBeGreaterThan(5_000);
    expect(slopes).toBeGreaterThan(100);
  });

  it('and mountains on one piece of land rise by the cell they stand in, and hide each other', () => {
    const rows = Array.from({ length: 14 }, (_, r) => Array.from({ length: 18 }, (_, c) => ((r + (c >> 3)) % 8 < 4 ? 'h' : 'm')).join(''));
    const scene = hexScene(letterMap(rows, { h: HILLS, m: HIGH_HILLS }));
    const land = new Land(scene);
    expect(new Set(scene.land).size).toBe(1);
    const heights = [0, 1].map(terrain => [...scene.terrain].flatMap((of, cell) => (of === terrain ? land.relief!.standingOn(cell) : [])).map(({ prop, height }) => {
      expect(prop.rule).toBe(terrain === 0 ? RISES.mound : RISES.peak);
      return height;
    }));
    expect(Math.max(...heights[0])).toBeLessThanOrEqual(28);
    expect(Math.max(...heights[1])).toBeGreaterThan(40);
    const [drawn, bare] = [scene, without(scene, rule => rule === RISES.mound)].map(some => wholePicture(new Land(some)));
    let hidden = 0;
    eachPixel(drawn, at => {
      if (isBlue(bare, at) && !isSame(drawn, bare, at)) hidden++;
    });
    expect(hidden).toBeGreaterThan(200);
  });

  it('grow as the first shape of a prop that rises, and as mountains without one', () => {
    const [mound, peak, dome] = [MOUND.shapes[0], BLUE_PEAK.shapes[0], { kind: 'dome', w: 24, h: 7, color: '#40b040' }];
    const ruleOf = (...shapes: object[]) => lookOf(readable({ ground: GREEN, props: [{ ...MOUND, shapes }] }), CELL_SIDE).growing[0].rule;
    expect([ruleOf(mound, peak), ruleOf(dome, mound), ruleOf(peak, mound), ruleOf(dome)]).toEqual([RISES.mound, RISES.mound, RISES.peak, RISES.peak]);
  });

  it('keep off a marker, of which a cell by itself is as good as bare', () => {
    const rows = ['ggggg', 'gghgg', 'ggggg'];
    const pictures = [[], [[2, 1] as const]].map(places => wholePicture(new Land(hexScene(letterMap(rows, { g: 'grass', h: HILLS }, places)))));
    const flat = wholePicture(new Land(without(hexScene(letterMap(rows, { g: 'grass', h: HILLS })), () => true)));
    const [free, marked] = pictures.map(picture => differencesOutside({ left: 0, top: 0, right: 0, bottom: 0 }, flat, picture).count);
    expect(free).toBeGreaterThan(200);
    expect(marked).toBeLessThan(free / 4);
  });

  describe('that stand at one size', () => {
    const picture = { width: 24, height: 10, shapes: [{ kind: 'mound', x: 0, y: 0, w: 24, h: 10, color: '#40b040' }] } as const;
    /** The alpha values of the rows of a sprite in its middle column, from its top. */
    const middle = ({ width, height, data }: Pixels) => Array.from({ length: height }, (_, y) => data[(y * width + (width >> 1)) * 4 + 3]).filter(alpha => alpha > 0);

    it('fade into the ground at their foot, without a line and without a shadow', () => {
      const { pixels } = drawSprite(picture, rgbOf(GREEN.base), CELL_SIDE);
      const alphas = middle(pixels);
      expect(alphas).toHaveLength(10);
      expect(alphas.slice(1, 5)).toEqual([255, 255, 255, 255]);
      expect(alphas.slice(6)).toEqual([...alphas.slice(6)].sort((a, b) => b - a));
      expect(alphas[9]).toBeLessThan(90);
      const shadows: number[] = [];
      eachPixel(pixels, at => {
        if (pixels.data[at * 4 + 3] > 0 && SHADOW.every((part, k) => pixels.data[at * 4 + k] === part)) shadows.push(at);
      });
      expect(shadows).toEqual([]);
    });

    it.each([['written so', 2, 'normal'], ['written as 3 and drawn small', 3, 'small']] as const)('cast no shadow when they are 2 pixels high, %s', (_case, h, size) => {
      const { props } = lookOf(readable({ ground: GREEN, size, props: [{ width: 24, height: 12, shapes: [{ kind: 'mound', y: 12 - h, w: 24, h, color: '#40b040' }] }] }), CELL_SIDE);
      const alphas = middle(props[0].sprite.pixels);
      expect(alphas).toHaveLength(2);
      expect(alphas[1]).toBeLessThan(255);
    });

    it('leave what they are drawn over whole, and its shadow', () => {
      const box = { kind: 'rect', x: 4, y: 2, w: 16, h: 8, color: '#c02020', glow: false } as const;
      const [over, alone] = [[box, picture.shapes[0]], [box]].map(shapes => drawSprite({ ...picture, shapes }, rgbOf(GREEN.base), CELL_SIDE));
      const holes: string[] = [];
      eachPixel(over.pixels, (at, x, y) => {
        const [i, j] = [x - over.rim - box.x, y - over.rim - box.y];
        if (i >= 0 && j >= 0 && i < box.w && j < box.h && over.pixels.data[at * 4 + 3] < 255) holes.push(`${i},${j}`);
      });
      expect(holes).toEqual([]);
      const foot = ({ pixels }: Sprite) => middle(pixels).at(-1);
      expect(foot(over)).toBe(foot(alone));
    });

    it('are drawn so in towers and in gates', () => {
      const { tower } = lookOf(readable({ ground: GREEN, strip: { width: 3, wall: { tower: picture } } }), CELL_SIDE).band!.wall!;
      const { gate } = lookOf(readable({ ground: GREEN, gate: { across: picture } }), CELL_SIDE);
      const { pixels } = drawSprite(picture, rgbOf(GREEN.base), CELL_SIDE);
      for (const drawn of [tower!, gate!.across]) expect(firstDifference(drawn.sprite.pixels, pixels)).toBeNull();
    });
  });
});

describe('any map with hills, mountains, markers, water and cells never seen', () => {
  const [cols, rows] = [16, 13];
  const looks: HexMap['looks'] = ['hills', { kind: 'hills', density: 'dense', size: 'large' }, 'mountain', HILLS, HIGH_HILLS, 'grass', 'lake', 'town', 'road', 'wall'];
  /** Patches of the looks along the rows, mostly of those that rise, and with every other `seed` some cells never seen and markers. */
  function mapOf(seed: number): HexMap {
    const chance = (cell: number, salt: number) => hash(cell, seed, salt);
    const cells: number[] = [];
    for (let cell = 0; cell < cols * rows; cell++) {
      const from = chance(cell, 2) < 0.5 ? cell - 1 : cell - cols;
      cells.push(from >= 0 && chance(cell, 1) < 0.75 ? cells[from] : Math.floor(chance(cell, 3) * (chance(cell, 4) < 0.6 ? 5 : looks.length)));
    }
    const isFoggy = seed % 2 === 1;
    return { cols, rows, looks, cells: cells.map((look, cell) => (isFoggy && chance(cell, 5) < 0.12 ? UNSEEN : look)), keepClear: isFoggy ? [40, 100] : [] };
  }
  /** `map` with one or two cells beside each other changed. */
  function changedMap(map: HexMap, seed: number): HexMap {
    const cells = Array.from(map.cells);
    const at = Math.floor(hash(seed, 1, 6) * (cells.length - 1));
    cells[at] = Math.floor(hash(seed, 2, 6) * (looks.length + 1)) - 1;
    if (seed % 3 === 0) cells[at + 1] = 0;
    return { ...map, cells };
  }

  const SEEDS = Array.from({ length: 16 }, (_, seed) => seed);
  const PART = { left: 100, top: 70, right: 231, bottom: 201 };
  let drawn: readonly { readonly before: Land; readonly next: Land; readonly old: Pixels; readonly now: Pixels }[];
  beforeAll(() => {
    drawn = SEEDS.map(seed => {
      const map = mapOf(seed);
      const [before, next] = [map, changedMap(map, seed)].map(some => new Land(hexScene(some)));
      return { before, next, old: wholePicture(before), now: wholePicture(next) };
    });
  }, 60_000);

  it('is repainted wherever a changed cell changes it', () => {
    const missed = drawn.flatMap(({ before, next, old, now }, seed) => {
      const { outside } = differencesOutside(changedBetween(before, next) ?? { left: 0, top: 0, right: 0, bottom: 0 }, old, now);
      return outside.length > 0 ? [`${seed}: ${outside.length} from ${outside[0]}`] : [];
    });
    expect(missed).toEqual([]);
  });

  it('is the same in a part painted by itself as in the whole', () => {
    expect(drawn.flatMap(({ next, now }) => differingPieces(landPainter(new Land(next.scene)), [PART], now))).toEqual([]);
  });

  it('has the same moving water in a part painted by itself as in the whole', () => {
    let moving = 0;
    for (const { next } of drawn.slice(0, 6)) {
      const [whole, part] = [waterPainter(next)(wholeBox(next.scene)), waterPainter(new Land(next.scene))(PART)];
      if (!whole || !part) continue;
      moving++;
      whole.forEach((frame, i) => expect(differingPieces(() => part[i], [PART], frame)).toEqual([]));
    }
    expect(moving).toBeGreaterThan(2);
  });
});
