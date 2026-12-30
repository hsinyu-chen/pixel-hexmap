import { describe, expect, it } from 'vitest';
import { cellAt } from './hex-layout.js';
import type { TerrainLook } from './looks.js';
import { movingBox } from './tile-change.js';
import { Land } from './tile-land.js';
import { recipeIn } from './tile-library.js';
import { lookOf } from './tile-look.js';
import { landPainter, piecesOf, waterPainter } from './tile-paint.js';
import { PATTERN_COVERS } from './tile-patterns.js';
import type { Pixels } from './tile-pixels.js';
import { CELL_SIDE, type TileRecipe } from './tile-recipe.js';
import { hexScene, wholeBox, type PixelBox } from './hex-scene.js';
import { WATER_FRAMES } from './tile-water.js';
import { atNumber, letterMap, seenAs, type At, type Seen } from './testing/letter-map.js';
import { firstDifference, joinedPicture, pixelWords, wholePicture } from './testing/picture-compare.js';

type Tiles = Readonly<Record<string, TerrainLook>>;

const landOf = (rows: readonly string[], tiles: Tiles, sight: Seen | null = null, gridLines = false) => new Land(hexScene({ ...seenAs(letterMap(rows, tiles), sight), gridLines }));
const blank = (box: PixelBox): Pixels => ({ width: box.right - box.left, height: box.bottom - box.top, data: new Uint8ClampedArray((box.right - box.left) * (box.bottom - box.top) * 4) });

/** What each later frame changes of the whole picture of `land`. */
const movedIn = (land: Land) => waterPainter(land)(wholeBox(land.scene)) ?? Array.from({ length: WATER_FRAMES - 1 }, () => blank(wholeBox(land.scene)));
/** The indexes of the pixels any of `frames` has something at. */
function drawnAt(frames: readonly Pixels[]): number[] {
  const drawn = new Set<number>();
  for (const { data } of frames) {
    for (let at = 0; at < data.length / 4; at++) if (data[at * 4 + 3] > 0) drawn.add(at);
  }
  return [...drawn];
}
const cellOf = ({ width, height }: Pixels, at: number) => cellAt({ cols: width / CELL_SIDE - 0.5, rows: height / CELL_SIDE - 0.5 }, { x: (at % width + 0.5) / CELL_SIDE, y: (Math.floor(at / width) + 0.5) / CELL_SIDE })!;
const colorAt = ({ data }: Pixels, at: number) => data.subarray(at * 4, at * 4 + 3).join();

/** The ground of `recipe` over 8 × 8 cells in `frame`. */
function groundOf(recipe: TileRecipe, frame: number): string {
  const look = lookOf(recipe, CELL_SIDE);
  const side = 8 * CELL_SIDE;
  return Array.from({ length: side * side }, (_, at) => look.ground(at % side, Math.floor(at / side), frame).join()).join(' ');
}

describe('the waves of a terrain', () => {
  it.each(['sea', 'lake', 'river'] as const)('differ in each of the four frames of a %s, and after the last start over', kind => {
    const frames = [0, 1, 2, 3].map(frame => groundOf(recipeIn({}, kind), frame));
    expect(new Set(frames).size).toBe(4);
    expect(groundOf(recipeIn({}, kind), WATER_FRAMES) === frames[0]).toBe(true);
  });

  it.each([1, 2, 3, 6])('are about as many in every frame at size %i, the closest together included', size => {
    const side = 200;
    const isCrest = PATTERN_COVERS.waves(size, 0.4, 5);
    const [still, ...moved] = [0, 1, 2, 3].map(frame => Array.from({ length: side * side }, (_, at) => isCrest(at % side, Math.floor(at / side), frame)).filter(Boolean).length);
    for (const count of moved) expect(Math.abs(count / still - 1)).toBeLessThan(0.15);
  });

  it.each(['desert', 'snow'] as const)('stand still on %s, which is no liquid', kind => {
    for (const frame of [1, 2, 3]) expect(groundOf(recipeIn({}, kind), frame) === groundOf(recipeIn({}, kind), 0)).toBe(true);
  });
});

describe('waterPainter', () => {
  const COAST = ['ssssssss', 'ssssssss', 'sssgggss', 'ssssgsss', 'ssssssss'];

  it('changes the water in each later frame another way, and nothing of the land', () => {
    const land = landOf(COAST, { s: 'sea', g: 'snow' });
    const moved = movedIn(land);
    expect(moved).toHaveLength(3);
    expect(new Set(moved.map(({ data }) => data.join())).size).toBe(3);
    const still = wholePicture(land);
    for (const frame of moved) {
      const drawn = drawnAt([frame]);
      expect(drawn.length).toBeGreaterThan(200);
      expect(drawn.filter(at => colorAt(frame, at) === colorAt(still, at))).toEqual([]);
    }
    const snow = movedIn(landOf(COAST.map(row => row.replaceAll('s', 'd')), { d: 'desert', g: 'snow' }));
    expect(drawnAt(snow)).toEqual([]);
  });

  it('moves in the colours the terrain has, its tone included', () => {
    const rows = Array.from({ length: 5 }, () => 'sssss');
    for (const tone of ['normal', 'cold'] as const) {
      const land = landOf(rows, { s: { kind: 'sea', tone } });
      const still = wholePicture(land);
      const colors = new Set(Array.from({ length: still.data.length / 4 }, (_, at) => colorAt(still, at)));
      const moved = movedIn(land);
      expect(moved.flatMap(frame => drawnAt([frame]).map(at => colorAt(frame, at))).filter(color => !colors.has(color))).toEqual([]);
      expect(drawnAt(moved).length).toBeGreaterThan(100);
    }
  });

  it('changes nothing where a mountain stands before the water', () => {
    const rows = Array.from({ length: 10 }, (_, r) => (r < 3 ? 's' : 'm').repeat(9));
    const sea = recipeIn({}, 'sea');
    const mountain: TileRecipe = { ...recipeIn({}, 'mountain'), size: 'large' };
    const bare = { ...mountain, props: [] };
    const red = { ...sea, ground: { base: '#aa2020', layers: [] } };
    const lands = [{ s: sea, m: mountain }, { s: red, m: mountain }, { s: sea, m: bare }].map(tiles => landOf(rows, tiles));
    const [land, , withoutPeaks] = lands;
    const box = movingBox(land)!;
    expect(movingBox(withoutPeaks)).toEqual(box);
    const [still, stillOnRed, flat] = lands.map(of => pixelWords(landPainter(of)(box)));
    const isPeak = (at: number) => still[at] === stillOnRed[at] && still[at] !== flat[at];
    expect(drawnAt(waterPainter(withoutPeaks)(box)!).filter(isPeak).length).toBeGreaterThan(10);
    const moved = drawnAt(waterPainter(land)(box)!);
    expect(moved.filter(isPeak)).toEqual([]);
    expect(moved.length).toBeGreaterThan(200);
  });

  describe('between mountains', () => {
    const river: TileRecipe = { ...recipeIn({}, 'river'), climb: 'natural' };
    const rows = Array.from({ length: 9 }, (_, r) => (r === 4 ? 'w' : 'm').repeat(12));
    const land = landOf(rows, { w: river, m: 'mountain' });

    it('moves a river about as much as on flat land, and nothing else, not what stands before it either', () => {
      expect(land.climbs?.climbs(4 * 12 + 5)).toBe(true);
      const red = { ...river, ground: { base: '#aa2020', layers: [] } };
      const [between, flat] = (['mountain', 'grass'] as const).map(m => {
        const [own, onRed] = [river, red].map(w => landOf(rows, { w, m }));
        const [still, stillOnRed] = [own, onRed].map(of => pixelWords(wholePicture(of)));
        const shown = new Set([...still.keys()].filter(at => still[at] !== stillOnRed[at]));
        const moved = movedIn(own).map(frame => drawnAt([frame]));
        return { outside: moved.flat().filter(at => !shown.has(at)), shares: moved.map(({ length }) => length / shown.size) };
      });
      expect(between.outside).toEqual([]);
      between.shares.forEach((share, i) => expect([share > flat.shares[i] / 2, share < flat.shares[i] * 2]).toEqual([true, true]));
    });

    it('has a box that holds all that moves, and paints the same in pieces', () => {
      const box = movingBox(land)!;
      const all = movedIn(land);
      const { width } = all[0];
      expect(drawnAt(all).filter(at => at % width < box.left || at % width >= box.right || at < box.top * width || at >= box.bottom * width)).toEqual([]);
      expect(box.bottom - box.top).toBeLessThan(4 * CELL_SIDE);
      const paint = waterPainter(land);
      const painted = [...piecesOf(box, () => 1_700)].map(piece => (paint(piece) ?? []).map(part => ({ ...part, left: piece.left, top: piece.top })));
      all.forEach((frame, i) => expect(firstDifference(joinedPicture(frame, painted.flatMap(frames => frames.slice(i, i + 1))), frame), `frame ${i + 1}`).toBeNull());
    });
  });

  it('moves lava without waves along its banks only, and not at all without a bank', () => {
    const lava: TileRecipe = { height: 0, liquid: true, ground: { base: '#802010', layers: [{ pattern: 'cracks', color: '#ffb030', size: 6, amount: 5 }] }, props: [] };
    const rows = Array.from({ length: 9 }, (_, r) => 'l'.repeat(9).split('').map((lava, c) => (r === 4 && c === 4 ? 'g' : lava)).join(''));
    const land = landOf(rows, { l: lava, g: 'grass' });
    const moved = movedIn(land);
    const cells = drawnAt(moved).map(at => cellOf(moved[0], at));
    expect(cells.length).toBeGreaterThan(30);
    expect(cells.filter(cell => Math.abs(cell % 9 - 4) > 1 || Math.abs(Math.floor(cell / 9) - 4) > 1)).toEqual([]);
    expect(movingBox(landOf(rows.map(row => row.replace('g', 'l')), { l: lava }))).toBeNull();
  });

  describe('under fog', () => {
    const SIZE = 9;
    const isSeen = ([col, row]: At) => (col - 4) ** 2 + (row - 4) ** 2 <= 8;
    const sight = new Set([...Array(SIZE * SIZE).keys()].filter(i => isSeen(atNumber(SIZE, i))));
    const rowsWith = (hidden: string) => Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => (isSeen([c, r]) ? 's' : hidden)).join(''));
    const tiles: Tiles = { s: 'sea', g: 'grass', m: 'mountain' };

    it('moves the water of the cells ever seen alone', () => {
      const moved = movedIn(landOf(rowsWith('s'), tiles, sight, true));
      const cells = new Set(drawnAt(moved).map(pixel => cellOf(moved[0], pixel)));
      expect(cells.size).toBeGreaterThan(8);
      expect([...cells].filter(cell => !sight.has(cell))).toEqual([]);
    });

    it('gives nothing away of a cell never seen', () => {
      const lands = ['s', 'g', 'm'].map(hidden => landOf(rowsWith(hidden), tiles, sight));
      const [first, ...others] = lands.map(land => ({ box: movingBox(land), frames: movedIn(land).map(({ data }) => data.join()) }));
      for (const other of others) expect(other.box).toEqual(first.box);
      for (const other of others) expect(other.frames.every((frame, i) => frame === first.frames[i])).toBe(true);
    });

    it('moves within its box where one cell alone was seen, at the edge of the map too', () => {
      const size = 4;
      for (let cell = 0; cell < size * size; cell++) {
        const land = landOf(Array.from({ length: size }, () => 's'.repeat(size)), tiles, new Set([cell]));
        const [box, whole] = [movingBox(land)!, wholeBox(land.scene)];
        const { width } = movedIn(land)[0];
        const outside = drawnAt(movedIn(land)).filter(at => at % width < box.left || at % width >= box.right || at < box.top * width || at >= box.bottom * width);
        expect(outside, `cell ${cell}`).toEqual([]);
        expect(box.left >= 0 && box.top >= 0 && box.right <= whole.right && box.bottom <= whole.bottom).toBe(true);
      }
    });

    it('has no part that moves where no water was seen', () => {
      const land = landOf(rowsWith('s'), tiles, new Set());
      expect(movingBox(land)).toBeNull();
      expect(waterPainter(land)(wholeBox(land.scene))).toBeNull();
    });
  });

  it('paints the same piece by piece as at once, in a box that holds all that moves', () => {
    const rows = ['gggggggggggg', 'gggssgmmmmgg', 'ggsssgmmmmgg', 'gggssmmmmmgg', 'gggggmmmmmgg', 'gggggggggggg', 'gggggggggggg', 'gggggggggggg'];
    const land = landOf(rows, { s: 'sea', g: 'grass', m: 'mountain' });
    const box = movingBox(land)!;
    const whole = wholeBox(land.scene);
    expect((box.right - box.left) * (box.bottom - box.top)).toBeLessThan(whole.right * whole.bottom / 2);
    const all = movedIn(land);
    const paint = waterPainter(land);
    const painted = [...piecesOf(box, () => 1_700)].map(piece => (paint(piece) ?? []).map(part => ({ ...part, left: piece.left, top: piece.top })));
    all.forEach((frame, i) => expect(firstDifference(joinedPicture(frame, painted.flatMap(frames => frames.slice(i, i + 1))), frame), `frame ${i + 1}`).toBeNull());
  });
});
