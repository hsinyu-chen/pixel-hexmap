import { describe, expect, it } from 'vitest';
import { ashen } from './library/ironfaith-ashes.js';
import { PLACE_KINDS, type PlaceKind } from './place-kinds.js';
import { drawPlace, outlined, ringsAround, ruinOf, silhouetteOf } from './place-sprites.js';
import { STYLE_IDS, type StyleId } from './styles.js';
import { BUILT_IN_LOOKS } from './testing/built-in-looks.js';
import { firstDifference, pixelWords } from './testing/picture-compare.js';
import { filterSprite } from './tile-filter.js';
import { lightness, rgbOf, type Rgb } from './tile-pixels.js';
import { TILE_LIMITS, type TilePicture } from './tile-recipe.js';
import { SHADOW_ALPHA, drawSprite, type Sprite } from './tile-sprite.js';

const MOST = { width: 32, height: 36 };
const GRASS = rgbOf('#5b8a45');
/** The kinds each style draws with buildings of its own. */
const OWN = (() => {
  const some = ['town', 'village', 'house', 'inn', 'shop', 'tower', 'factory', 'ruins'] as const;
  const most = [...some, 'castle', 'palace', 'temple'] as const;
  const all = [...most, 'mine'] as const;
  return {
    medieval: [], modern: some, eastern: most, xianxia: most, oasis: most, wasteland: most, gothic: most,
    steampunk: all, western: all, cyberpunk: all, space: all, colony: all, infernal: all,
    ironfaith: PLACE_KINDS,
  } satisfies Record<StyleId, readonly PlaceKind[]>;
})();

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
/** Where `change` draws outside the box of what is solid in `sprite`, `rim` wider at the sides and one pixel above and below; nowhere when it leaves it as it is. */
function strayOf(sprite: Sprite, change: (sprite: Sprite) => Sprite, rim = 0): string[] {
  const { pixels: { width, height, data } } = sprite;
  const changed = change(sprite).pixels;
  expect([changed.width, changed.height]).toEqual([width, height]);
  if (firstDifference(changed, sprite.pixels) === null) return [];
  const drawnIn = (of: Sprite['pixels']['data'], least: number) => Array.from({ length: width * height }, (_, at) => ({ x: at % width, y: Math.floor(at / width), alpha: of[at * 4 + 3] })).filter(({ alpha }) => alpha >= least);
  const solid = drawnIn(data, 200);
  const [xs, ys] = [solid.map(({ x }) => x), solid.map(({ y }) => y)];
  const [left, right, top, foot] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  return drawnIn(changed.data, 1).filter(({ x, y }) => x < left - rim || x > right + rim || y < top - 1 || y > foot + 1).map(({ x, y }) => `${x},${y}`);
}
/** `rows` of one colour, darker than any stone. */
const block = (rows: readonly string[]) => drawSprite({ width: rows[0].length, height: rows.length, shapes: [{ kind: 'pixels', x: 0, y: 0, rows, palette: { x: '#5a2020' } }] }, GRASS, 24);
const wall = (width: number, height: number) => Array<string>(height).fill('x'.repeat(width));
/** A wall two pixels thick around an opening. */
const frame = (width: number, height = width) => block([...wall(width + 4, 2), ...Array<string>(height).fill(`xx${'.'.repeat(width)}xx`), ...wall(width + 4, 2)]);
const differs = (a: Sprite, b: Sprite) => firstDifference(a.pixels, b.pixels) !== null;

describe.each(STYLE_IDS)('drawPlace in %s', style => {
  it('has a picture of every kind, within its size, in the middle and on its lower edge', () => {
    for (const kind of PLACE_KINDS) {
      const { width, height, left, right, top, bottom } = marginsOf(drawPlace(kind, style));
      expect(width, kind).toBeLessThanOrEqual(MOST.width);
      expect(height, kind).toBeLessThanOrEqual(MOST.height);
      expect(Math.min(left, top), kind).toBeGreaterThanOrEqual(0);
      expect(bottom, kind).toBe(0);
      expect(Math.abs(left - right), kind).toBeLessThanOrEqual(1);
    }
  });

  it('shows every kind by another picture', () => {
    const pictures = PLACE_KINDS.map(kind => pixelWords(drawPlace(kind, style).pixels).join());
    expect(new Set(pictures).size).toBe(PLACE_KINDS.length);
  });
});

describe('drawPlace', () => {
  it.each(STYLE_IDS)('draws in %s the kinds that go by the style as it builds, and the others alike in all', style => {
    const own = PLACE_KINDS.filter(kind => differs(drawPlace(kind, style), drawPlace(kind, 'medieval')));
    expect([...own].sort()).toEqual([...OWN[style]].sort());
  });

  it('keeps the hues of the shared pictures apart in the colours of ironfaith, all but gold duller than they were', () => {
    const ash = (color: string) => {
      const [shape] = ashen({ width: 1, height: 1, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: ['a'], palette: { a: color } }] }).shapes;
      return rgbOf(shape.kind === 'pixels' ? shape.palette['a'] : '');
    };
    const spanOf = (rgb: readonly number[]) => Math.max(...rgb) - Math.min(...rgb);
    const [red, gold, leaf, water, cream, grey] = ['#d8503c', '#ffd45a', '#76b84e', '#4c98cc', '#f0e2c4', '#9a9a9a'].map(ash);
    expect(red[0] - red[1]).toBeGreaterThan(60);
    expect(gold[0] - gold[2]).toBeGreaterThan(100);
    expect(leaf[1] - leaf[2]).toBeGreaterThan(15);
    expect(water[2] - water[0]).toBeGreaterThan(15);
    expect(cream[0] - cream[2]).toBeGreaterThan(20);
    expect(grey[2] - grey[0]).toBeGreaterThan(10);
    for (const color of ['#d8503c', '#76b84e', '#4c98cc']) expect(spanOf(ash(color)), color).toBeLessThan(spanOf(rgbOf(color)));
  });

  it('says which word it does not know', () => {
    expect(() => drawPlace('toString' as PlaceKind, 'medieval')).toThrow(/^"toString": No kind of place has this name; there are town, /);
    expect(() => drawPlace('town', 'toString' as StyleId)).toThrow(/^"toString": No style has this name; there are medieval, /);
  });

  it('has a town of its own in every style, higher than anything that stands on a terrain', () => {
    const towns = STYLE_IDS.map(style => drawPlace('town', style));
    expect(new Set(towns.map(({ pixels }) => pixelWords(pixels).join())).size).toBe(STYLE_IDS.length);
    for (const town of towns) expect(marginsOf(town).height).toBeGreaterThan(TILE_LIMITS.side + 6);
  });
});

describe.each([['ruinOf', ruinOf, 0], ['silhouetteOf', silhouetteOf, 1]] as const)('%s', (_, change, rim) => {
  it('gives another picture of the same size each time the same, and leaves the one it is given', () => {
    for (const style of STYLE_IDS) {
      for (const kind of PLACE_KINDS) {
        const sprite = drawPlace(kind, style);
        const [once, again] = [change(sprite), change(drawPlace(kind, style))];
        expect(once.rim).toBe(sprite.rim);
        expect([once.pixels.width, once.pixels.height], `${style} ${kind}`).toEqual([sprite.pixels.width, sprite.pixels.height]);
        expect(firstDifference(once.pixels, again.pixels), `${style} ${kind}`).toBeNull();
        expect(firstDifference(sprite.pixels, drawPlace(kind, style).pixels), `${style} ${kind}`).toBeNull();
        expect(differs(once, sprite), `${style} ${kind}`).toBe(true);
      }
    }
  });

  it('takes a picture of shapes as well, with the light around what glows', () => {
    const lamp = drawSprite({ width: 9, height: 14, shapes: [
      { kind: 'rect', x: 3, y: 5, w: 3, h: 9, color: '#8a6a4a', glow: false },
      { kind: 'ellipse', x: 1, y: 0, w: 7, h: 6, color: '#ffe08a', glow: true },
    ] }, GRASS, 24);
    expect(drawnOf(change(lamp)).length).toBeGreaterThan(40);
  });

  it('takes every built-in thing at every size, and draws nothing over its sides', () => {
    const things = new Set(BUILT_IN_LOOKS.flatMap(([, { props, strip, gate }]) => [...props, strip?.wall?.tower, gate?.across, gate?.down, gate?.slanted]));
    for (const thing of things) {
      if (thing) for (const side of [6, 8, 12, 16, 18, 24]) expect(strayOf(drawSprite(thing, GRASS, side), change, rim), `${JSON.stringify(thing).slice(0, 60)} at ${side}`).toEqual([]);
    }
  });
});

describe('ruinOf', () => {
  it('gives a picture back as it is where nothing in it is solid', () => {
    const empty = drawSprite({ width: 8, height: 8, shapes: [] }, GRASS, 24);
    expect(firstDifference(ruinOf(empty).pixels, empty.pixels)).toBeNull();
    const pale = drawSprite({ width: 4, height: 3, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: ['x..x', '.x..', 'x..x'], palette: { x: '#5a2020' } }] }, GRASS, 8);
    expect(Math.max(...pale.pixels.data.filter((_, at) => at % 4 === 3))).toBeGreaterThan(0);
    expect(firstDifference(ruinOf(pale).pixels, pale.pixels)).toBeNull();
  });

  it('takes a picture of a single row, and one shrunk until its canvas has no row below it', () => {
    for (const width of [1, 5, 12, 24]) expect(strayOf(block(wall(width, 1)), ruinOf), String(width)).toEqual([]);
    const ball: TilePicture = { width: 9, height: 9, shapes: [{ kind: 'ellipse', x: 0, y: 0, w: 9, h: 9, color: '#a08060', glow: false }] };
    for (const side of [6, 8]) expect(strayOf(drawSprite(ball, GRASS, side), ruinOf), String(side)).toEqual([]);
  });

  it('lays no rubble beside a narrow picture', () => {
    for (let width = 1; width <= 10; width++) for (const height of [3, 12, 22, 30]) expect(strayOf(block(wall(width, height)), ruinOf), `${width} × ${height}`).toEqual([]);
    const lamp = drawSprite({ width: 3, height: 22, shapes: [
      { kind: 'rect', x: 1, y: 2, w: 1, h: 20, color: '#404048', glow: false },
      { kind: 'rect', x: 0, y: 0, w: 3, h: 3, color: '#ffe08a', glow: true },
    ] }, GRASS, 24);
    expect(strayOf(lamp, ruinOf)).toEqual([]);
  });

  it('lays rubble at both ends of the foot, and a shadow under it', () => {
    const [width, height] = [30, 26];
    const { pixels, rim } = ruinOf(block(wall(width, height)));
    const stones = drawnOf({ pixels, rim }).filter(({ color: [r, g, b] }) => lightness([r, g, b]) > 90);
    expect(stones.some(({ x }) => x < 9)).toBe(true);
    expect(stones.some(({ x }) => x >= width - 9)).toBe(true);
    for (const { x, y } of stones) expect(y, `${x},${y}`).toBeGreaterThanOrEqual(height - 6);
    const below = Array.from({ length: width }, (_, x) => pixels.data[((height + rim) * pixels.width + x + rim) * 4 + 3]);
    const foot = Array.from({ length: width }, (_, x) => pixels.data[((height - 1 + rim) * pixels.width + x + rim) * 4 + 3]);
    expect(below).toEqual(foot.map(alpha => alpha > 0 ? SHADOW_ALPHA : 0));
    expect(Math.max(...below)).toBe(SHADOW_ALPHA);
  });

  it('is black along the break and scorched below it', () => {
    const ruin = drawnOf(ruinOf(block(wall(30, 26))));
    const downTo = (from: number, to: number) => mean(Array.from({ length: 30 }, (_, x) => ruin.filter(at => at.x === x).sort((a, b) => a.y - b.y).slice(from, to))
      .flat().map(({ color: [r, g, b] }) => lightness([r, g, b])));
    expect(downTo(0, 1)).toBeLessThan(downTo(1, 3) * 0.7);
    expect(downTo(1, 3)).toBeLessThan(downTo(9, 14) * 0.9);
  });

  it('drops the small pieces that nothing holds, and keeps what touches at a corner', () => {
    const none = '.'.repeat(24);
    const high = (rows: readonly string[]) => drawnOf(ruinOf(block([...rows, ...wall(24, 14)]))).filter(({ y }) => y < rows.length - 1).length;
    expect(high(['...xx...................', '...xx...................', none, none, none, none, none, none])).toBe(0);
    const strut = Array.from({ length: 10 }, (_, y) => `xx${'.'.repeat(y + 3)}x${'.'.repeat(16 - y)}xx`);
    const frame = drawnOf(ruinOf(block([...wall(24, 5), ...strut, ...wall(24, 14)])));
    for (let y = 0; y < 10; y++) expect(frame.some(at => at.x === y + 5 && at.y === y + 5), String(y)).toBe(true);
    const between = drawnOf(ruinOf(drawPlace('ruins', 'cyberpunk'))).filter(({ x, y }) => x >= 14 && x <= 15 && y >= 19 && y <= 20);
    expect(between).toEqual([]);
  });

  it('breaks a picture along the top, darkens it and keeps it on its lower edge', () => {
    for (const style of STYLE_IDS) {
      for (const kind of OWN.infernal) {
        const [whole, ruin] = [drawPlace(kind, style), ruinOf(drawPlace(kind, style))];
        const { height } = marginsOf(whole);
        const upper = (sprite: Sprite) => drawnOf(sprite).filter(({ y }) => y < height / 2);
        const stillThere = new Set(upper(ruin).map(({ x, y }) => `${x},${y}`));
        const light = (points: ReturnType<typeof drawnOf>) => mean(points.map(({ color: [r, g, b] }) => lightness([r, g, b])));
        expect(stillThere.size, `${style} ${kind}`).toBeLessThan(upper(whole).length);
        expect(light(upper(ruin)), `${style} ${kind}`).toBeLessThan(light(upper(whole).filter(({ x, y }) => stillThere.has(`${x},${y}`))));
        expect(drawnOf(ruin).length, `${style} ${kind}`).toBeGreaterThan(drawnOf(whole).length * 0.6);
        expect(marginsOf(ruin).bottom, `${style} ${kind}`).toBe(0);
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

describe('ringsAround', () => {
  it('gives the pixels one, two and more steps off what is solid, outside of the picture too', () => {
    const { pixels, rim } = block(wall(3, 2));
    const rings = ringsAround({ pixels, rim }, 4);
    expect(rings.map(ring => ring.length)).toEqual([10, 14, 18, 22]);
    const beyond = (at: number, length: number) => Math.max(rim - at, 0, at - (rim + length - 1));
    rings.forEach((ring, i) => {
      for (const { x, y } of ring) expect(beyond(x, 3) + beyond(y, 2), `${x},${y}`).toBe(i + 1);
    });
    expect(Math.min(...rings[3].map(({ x }) => x))).toBe(rim - 4);
  });

  it('has a gap inside a picture ringed only where more of it stays open than the rings take', () => {
    const inside = (width: number, count: number, height = width) => {
      const { pixels, rim } = frame(width, height);
      return ringsAround({ pixels, rim }, count).flat().filter(({ x, y }) => x >= rim && y >= rim && x < rim + width + 4 && y < rim + height + 4).length;
    };
    expect([6, 7].map(open => inside(open, 1))).toEqual([0, 24]);
    expect([13, 14].map(open => inside(open, 2))).toEqual([0, 2 * 48]);
    // A ring takes 24 of 6 × 8 pixels, which is half of them, and 26 of 7 × 8.
    expect([6, 7].map(width => inside(width, 1, 8))).toEqual([0, 26]);
  });

  it('always goes around the outside, however many rings there are', () => {
    for (const style of STYLE_IDS) {
      for (const kind of PLACE_KINDS) {
        const sprite = drawPlace(kind, style);
        const solid = drawnOf(sprite).map(({ x, y }) => ({ x: x + sprite.rim, y: y + sprite.rim }));
        const [top, left] = [Math.min(...solid.map(({ y }) => y)), Math.min(...solid.map(({ x }) => x))];
        for (const count of [3, 4]) {
          const rings = ringsAround(sprite, count).map(ring => new Set(ring.map(({ x, y }) => `${x},${y}`)));
          // Nothing solid is nearer to what lies straight over the highest pixels, or straight beside the leftmost ones.
          const missing = rings.flatMap((ring, i) => [
            ...solid.filter(({ y }) => y === top).map(({ x }) => `${x},${top - i - 1}`),
            ...solid.filter(({ x }) => x === left).map(({ y }) => `${left - i - 1},${y}`),
          ].filter(at => !ring.has(at)));
          expect(missing, `${style} ${kind}, ${count} rings`).toEqual([]);
        }
      }
    }
  });

  it('has nothing to ring where nothing is solid, and no rings where none are asked for', () => {
    expect(ringsAround(drawSprite({ width: 8, height: 8, shapes: [] }, GRASS, 24), 2)).toEqual([[], []]);
    expect(ringsAround(block(wall(3, 3)), 0)).toEqual([]);
  });
});

describe('outlined', () => {
  const [INNER, OUTER]: readonly Rgb[] = [[250, 240, 10], [20, 10, 240]];
  const colorAt = ({ pixels: { width, data } }: Sprite, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];

  it('lays the colours around every picture from the inside out, and leaves what is solid in it', () => {
    for (const style of STYLE_IDS) {
      for (const kind of PLACE_KINDS) {
        const sprite = drawPlace(kind, style);
        const edged = outlined(sprite, INNER, OUTER);
        expect([edged.pixels.width, edged.pixels.height, edged.rim], `${style} ${kind}`).toEqual([sprite.pixels.width + 4, sprite.pixels.height + 4, sprite.rim + 2]);
        const changed = drawnOf(sprite).filter(({ x, y, color }) => String(colorAt(edged, x + edged.rim, y + edged.rim)) !== String(color));
        expect(changed, `${style} ${kind}`).toEqual([]);
        const [inner, outer] = [INNER, OUTER].map(rgb => drawnOf(edged).filter(({ color }) => String(color) === String([...rgb, 255])).map(({ x, y }) => `${x},${y}`));
        const expected = ringsAround(sprite, 2).map(ring => ring.map(({ x, y }) => `${x - sprite.rim},${y - sprite.rim}`));
        expect([inner.sort(), outer.sort()], `${style} ${kind}`).toEqual(expected.map(ring => ring.sort()));
        expect(firstDifference(sprite.pixels, drawPlace(kind, style).pixels), `${style} ${kind}`).toBeNull();
      }
    }
  });

  it('leaves the gaps of a lattice open', () => {
    for (const style of ['colony', 'wasteland'] as const) {
      const tower = drawPlace('tower', style);
      const edged = outlined(tower, INNER, INNER, OUTER);
      const { width, height } = marginsOf(tower);
      const inner = drawnOf(edged).filter(({ color }) => String(color) === String([...INNER, 255]));
      const middle = inner.filter(({ x, y }) => x > width * 0.35 && x < width * 0.65 && y > height * 0.6 && y < height * 0.8);
      expect(middle, style).toEqual([]);
    }
  });

  it('gives the same picture where there is no colour', () => {
    const town = drawPlace('town', 'medieval');
    expect(firstDifference(outlined(town).pixels, town.pixels)).toBeNull();
    expect(outlined(town).rim).toBe(town.rim);
  });
});

describe('what shines on a picture', () => {
  const lamp = drawSprite({ width: 7, height: 7, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: [...wall(7, 3), 'xxxyxxx', ...wall(7, 3)], palette: { x: '#5a2020', y: '#404040' }, shines: { y: '#ffd060' } }] }, GRASS, 24);
  const night = [{ color: '#000000', opacity: 1, lights: 1 }];

  it('stays in its place inside an edge, which keeps its colour once it is put around afterwards', () => {
    const colorsAt = (sprite: Sprite, x: number, y: number) => [...sprite.pixels.data.subarray(((y + sprite.rim) * sprite.pixels.width + x + sprite.rim) * 4, ((y + sprite.rim) * sprite.pixels.width + x + sprite.rim) * 4 + 4)];
    const [before, after] = [filterSprite(outlined(lamp, [255, 255, 255]), night), outlined(filterSprite(lamp, night), [255, 255, 255])];
    for (const sprite of [before, after]) expect(colorsAt(sprite, 3, 3)).toEqual([255, 208, 96, 255]);
    expect(colorsAt(before, 3, -2).slice(0, 3)).toEqual([0, 0, 0]);
    expect(drawnOf(after).filter(({ color }) => color[0] === 255 && color[2] === 255).length).toBeGreaterThan(20);
  });

  it('is gone from ruins and from a dark shape', () => {
    expect(lamp.light).toBeDefined();
    for (const change of [ruinOf, silhouetteOf]) expect(change(lamp)).not.toHaveProperty('light');
  });
});

describe('silhouetteOf', () => {
  it('has its rim in a picture that fills its canvas for the most part', () => {
    const { pixels, rim } = silhouetteOf(block(wall(13, 8)));
    const isPale = ([r, g, b]: readonly number[]) => lightness([r, g, b]) > 200;
    expect(drawnOf({ pixels, rim }).filter(({ color }) => isPale(color))).toHaveLength(2 * (13 + 8));
  });

  it('has its rim only inside a picture that has no room around it', () => {
    const rows = ['xxx...', 'xxx...', 'xxx...', '......', '......'];
    const pixels = { width: 6, height: 5, data: new Uint8ClampedArray(rows.join('').split('').flatMap(dot => (dot === 'x' ? [90, 32, 32, 255] : [0, 0, 0, 0]))) };
    const drawn = drawnOf(silhouetteOf({ pixels, rim: 0 }));
    const shown = rows.map((row, y) => [...row].map((_, x) => {
      const at = drawn.find(dot => dot.x === x && dot.y === y);
      return at ? (at.color[0] > 200 ? 'o' : 'x') : '.';
    }).join(''));
    expect(shown).toEqual(['xxxo..', 'xxxo..', 'xxxo..', 'ooo...', '......']);
  });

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

  it('leaves a slit open that only the rim would fill', () => {
    const { pixels, rim } = silhouetteOf(drawPlace('factory', 'modern'));
    for (let y = 9; y < 17; y++) expect([5, 6].map(x => pixels.data[((y + rim) * pixels.width + x + rim) * 4 + 3]), String(y)).toEqual([0, 0]);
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
