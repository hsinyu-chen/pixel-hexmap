import { describe, expect, it } from 'vitest';
import { PLACE_KINDS, type PlaceKind } from './place-kinds.js';
import { drawPlace, ruinOf, silhouetteOf } from './place-sprites.js';
import { firstDifference, pixelWords } from './testing/picture-compare.js';
import { lightness, rgbOf } from './tile-pixels.js';
import { TILE_LIMITS } from './tile-recipe.js';
import { TILE_SET_IDS, type TileSetId } from './tile-sets.js';
import { drawSprite, type Sprite } from './tile-sprite.js';

const MOST = { width: 32, height: 36 };
/** The kinds a style draws with buildings of its own where it has some. */
const STYLED = ['town', 'village', 'house', 'shop', 'inn', 'castle', 'palace', 'temple', 'tower', 'factory', 'mine', 'ruins'] as const satisfies readonly PlaceKind[];

/** The colours of the pixels of `sprite` that are drawn, not its shadow, each with where it is on the canvas inside the rim. */
function drawnOf({ pixels: { width, height, data }, rim }: Sprite) {
  return Array.from({ length: width * height }, (_, at) => ({ x: at % width - rim, y: Math.floor(at / width) - rim, color: [...data.subarray(at * 4, at * 4 + 4)] }))
    .filter(({ color }) => color[3] === 255);
}

/** How far what is drawn is from each edge of its canvas. */
function marginsOf(sprite: Sprite) {
  const points = drawnOf(sprite);
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  const [width, height] = [sprite.pixels.width - 2 * sprite.rim, sprite.pixels.height - 2 * sprite.rim];
  return { width, height, left: Math.min(...xs), right: width - 1 - Math.max(...xs), top: Math.min(...ys), bottom: height - 1 - Math.max(...ys) };
}

const lightnessesOf = (sprite: Sprite) => drawnOf(sprite).map(({ color: [r, g, b] }) => lightness([r, g, b]));
const mean = (values: readonly number[]) => values.reduce((total, value) => total + value, 0) / values.length;
const differs = (a: Sprite, b: Sprite) => firstDifference(a.pixels, b.pixels) !== null;

describe.each(TILE_SET_IDS)('drawPlace in %s', set => {
  it('has a picture of every kind, within its size, in the middle and on its lower edge', () => {
    for (const kind of PLACE_KINDS) {
      const { width, height, left, right, top, bottom } = marginsOf(drawPlace(kind, set));
      expect(width, kind).toBeLessThanOrEqual(MOST.width);
      expect(height, kind).toBeLessThanOrEqual(MOST.height);
      expect(Math.min(left, top), kind).toBeGreaterThanOrEqual(0);
      expect(bottom, kind).toBe(0);
      expect(Math.abs(left - right), kind).toBeLessThanOrEqual(1);
    }
  });

  it('shows every kind by another picture', () => {
    const pictures = PLACE_KINDS.map(kind => pixelWords(drawPlace(kind, set).pixels).join());
    expect(new Set(pictures).size).toBe(PLACE_KINDS.length);
  });
});

describe('drawPlace', () => {
  it('draws the kinds that go by the style as it builds, and the others alike in all', () => {
    const own = (set: TileSetId) => PLACE_KINDS.filter(kind => differs(drawPlace(kind, set), drawPlace(kind, 'medieval')));
    for (const set of TILE_SET_IDS.filter(set => set !== 'medieval')) {
      expect(own(set), set).toEqual(expect.arrayContaining(['town', 'village', 'house', 'shop', 'inn', 'tower', 'factory', 'ruins']));
      expect(own(set).filter(kind => !STYLED.some(styled => styled === kind)), set).toEqual([]);
    }
    for (const set of TILE_SET_IDS.filter(set => set !== 'medieval' && set !== 'modern')) {
      expect(own(set), set).toEqual(expect.arrayContaining(['castle', 'palace', 'temple']));
    }
  });

  it('has a town of its own in every style, higher than anything that stands on a terrain', () => {
    const towns = TILE_SET_IDS.map(set => drawPlace('town', set));
    expect(new Set(towns.map(({ pixels }) => pixelWords(pixels).join())).size).toBe(TILE_SET_IDS.length);
    for (const town of towns) expect(marginsOf(town).height).toBeGreaterThan(TILE_LIMITS.side + 6);
  });
});

describe.each([['ruinOf', ruinOf], ['silhouetteOf', silhouetteOf]] as const)('%s', (_, change) => {
  it('gives another picture of the same size each time the same, and leaves the one it is given', () => {
    for (const set of TILE_SET_IDS) {
      for (const kind of PLACE_KINDS) {
        const sprite = drawPlace(kind, set);
        const [once, again] = [change(sprite), change(drawPlace(kind, set))];
        expect(once.rim).toBe(sprite.rim);
        expect([once.pixels.width, once.pixels.height], `${set} ${kind}`).toEqual([sprite.pixels.width, sprite.pixels.height]);
        expect(firstDifference(once.pixels, again.pixels), `${set} ${kind}`).toBeNull();
        expect(firstDifference(sprite.pixels, drawPlace(kind, set).pixels), `${set} ${kind}`).toBeNull();
        expect(differs(once, sprite), `${set} ${kind}`).toBe(true);
      }
    }
  });

  it('takes a picture of shapes as well, with the light around what glows', () => {
    const lamp = drawSprite({ width: 9, height: 14, shapes: [
      { kind: 'rect', x: 3, y: 5, w: 3, h: 9, color: '#8a6a4a', glow: false },
      { kind: 'ellipse', x: 1, y: 0, w: 7, h: 6, color: '#ffe08a', glow: true },
    ] }, rgbOf('#5b8a45'), 24);
    expect(drawnOf(change(lamp)).length).toBeGreaterThan(40);
  });
});

describe('ruinOf', () => {
  it('breaks a picture along the top, darkens it and keeps it on its lower edge', () => {
    for (const set of TILE_SET_IDS) {
      for (const kind of STYLED) {
        const [whole, ruin] = [drawPlace(kind, set), ruinOf(drawPlace(kind, set))];
        const { height } = marginsOf(whole);
        const upper = (sprite: Sprite) => drawnOf(sprite).filter(({ y }) => y < height / 2);
        const stillThere = new Set(upper(ruin).map(({ x, y }) => `${x},${y}`));
        const light = (points: ReturnType<typeof drawnOf>) => mean(points.map(({ color: [r, g, b] }) => lightness([r, g, b])));
        expect(stillThere.size, `${set} ${kind}`).toBeLessThan(upper(whole).length);
        expect(light(upper(ruin)), `${set} ${kind}`).toBeLessThan(light(upper(whole).filter(({ x, y }) => stillThere.has(`${x},${y}`))));
        expect(drawnOf(ruin).length, `${set} ${kind}`).toBeGreaterThan(drawnOf(whole).length * 0.6);
        expect(marginsOf(ruin).bottom, `${set} ${kind}`).toBe(0);
      }
    }
  });

  it('leaves a good part of what stands alone at the top, and a low part in one piece', () => {
    const laboratory = drawPlace('laboratory', 'medieval');
    const { width, height } = marginsOf(laboratory);
    const ruin = ruinOf(laboratory);
    const above = (sprite: Sprite) => drawnOf(sprite).filter(({ y }) => y < height / 3).length;
    expect(above(ruin)).toBeGreaterThan(above(laboratory) * 0.4);
    const columns = new Set(drawnOf(ruin).filter(({ y }) => y === Math.round(height * 0.6)).map(({ x }) => x));
    expect(columns.size).toBeGreaterThan(width * 0.9);
  });
});

describe('silhouetteOf', () => {
  it('is two dark tones, both of them there, inside a pale rim', () => {
    for (const kind of PLACE_KINDS) {
      const silhouette = silhouetteOf(drawPlace(kind, 'medieval'));
      const tones = [...new Set(lightnessesOf(silhouette))].sort((a, b) => a - b);
      expect(tones, kind).toHaveLength(3);
      expect(tones[1], kind).toBeLessThan(90);
      expect(tones[2], kind).toBeGreaterThan(200);
      expect(mean(lightnessesOf(silhouette)), kind).toBeLessThan(120);
    }
  });

  it('leaves the gaps of a lattice open: its rows have the rim of its two sides and no more', () => {
    const tower = drawPlace('tower', 'wasteland');
    const { height } = marginsOf(tower);
    const rim = drawnOf(silhouetteOf(tower)).filter(({ color: [r, g, b] }) => lightness([r, g, b]) > 200);
    for (let row = Math.ceil(height * 0.6); row < height - 2; row++) expect(rim.filter(({ y }) => y === row).length, String(row)).toBeLessThanOrEqual(4);
  });

  it('keeps the opening of a cave darker than the rock around it', () => {
    const cave = drawPlace('cave', 'medieval');
    const { width, height } = marginsOf(cave);
    const toneAt = (x: number, y: number) => {
      const { pixels, rim } = silhouetteOf(cave);
      const at = ((y + rim) * pixels.width + x + rim) * 4;
      return lightness([pixels.data[at], pixels.data[at + 1], pixels.data[at + 2]]);
    };
    expect(toneAt(width >> 1, height - 6)).toBeLessThan(toneAt(width >> 1, 4));
  });
});
