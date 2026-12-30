import { describe, expect, it } from 'vitest';
import { canvasOn, type Canvas, type Rock } from './climb-canvas.js';
import { Cover, stripOf } from './climb-strip.js';
import { bankOf, drawWater, shineOf } from './climb-water.js';
import { boxAlong, type Stop } from './climb-ways.js';
import { farFrom } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { widened, type Box } from './tile-box.js';
import { lookOf, type TileLook } from './tile-look.js';
import { colorOf, lightness, rgbOf, type Rgb } from './tile-pixels.js';

const BLUE = '#3060c0';
const water = lookOf({ height: 0, liquid: true, ground: { base: BLUE, layers: [] }, props: [] }, 24);
const colors = { color: '#808080', lit: '#c0c0c0', face: '#707070', dim: '#404040', line: '#202020' } as const;
const rock = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name, rgbOf(color)])) as unknown as Rock;

/** The stops of a water a cell long that begins at a point, in cells, and goes to the east; over into flat land with a weight of 0, by how far along it is. */
const stopsFrom = (x: number, weightAt: (share: number) => number) => Array.from({ length: 25 }, (_, k): Stop => ({ x: x + k / 24, y: 3, half: 0.22, weight: weightAt(k / 24), order: 0, turn: 0, isShaded: false, along: k / 24, buried: 0 }));
const strip = (x: number, side: number, weight = 1) => {
  const stops = stopsFrom(x, () => weight);
  return stripOf({ stops, box: boxAlong(stops), isMarked: false }, null, side);
};
const boxAround = (own: ReturnType<typeof strip>): Box => widened(own.box, { side: 10, up: 10, down: 10 });

/** What a canvas has at a pixel; null for nothing. */
const colorsOf = ({ pixels: { data } }: Canvas) => (at: number) => (data[at * 4 + 3] === 0 ? null : colorOf([...data.subarray(at * 4, at * 4 + 3)] as unknown as Rgb));

/** What is drawn of one of those among others, by column and row. */
function drawn(own: ReturnType<typeof strip>, others: readonly ReturnType<typeof strip>[], side: number, frame = 0) {
  const box = boxAround(own);
  const [to, cover] = [canvasOn(box, side), new Cover(box, [own])];
  drawWater(to, { water: cover, others: new Cover(box, others), look: water, rock, bank: null }, frame);
  return { width: to.pixels.width, height: to.pixels.height, colorAt: colorsOf(to), isWet: (at: number) => cover.isCovered(at) };
}
const cellsOf = ({ width, height }: { width: number; height: number }) => Array.from({ length: width * height }, (_, at) => at);

describe('a water between mountains', () => {
  it.each([24, 12])('is darkest right below the rocks north of it, and white here and there along the others, at %i pixels a cell', side => {
    const { width, height, colorAt, isWet } = drawn(strip(5, side), [], side);
    const wet = cellsOf({ width, height }).filter(isWet);
    const lightAt = (at: number) => lightness(rgbOf(colorAt(at)!));
    const plain = lightness(rgbOf(BLUE));
    const north = wet.filter(at => !isWet(at - width));
    const south = wet.filter(at => !isWet(at + width) && isWet(at - width) && isWet(at - 2 * width));
    expect(Math.min(north.length, south.length)).toBeGreaterThan(side / 2);
    expect(north.every(at => lightAt(at) < plain * 0.8)).toBe(true);
    const white = south.filter(at => lightAt(at) > plain * 1.2).length;
    expect([white > south.length * 0.4, white < south.length]).toEqual([true, true]);
  });

  it('has white waves here and there away from the rocks', () => {
    const { width, height, colorAt, isWet } = drawn(strip(5, 24), [], 24);
    const open = cellsOf({ width, height }).filter(at => isWet(at) && [-1, 1, width, -width, -2 * width].every(by => isWet(at + by)));
    const white = open.filter(at => lightness(rgbOf(colorAt(at)!)) > lightness(rgbOf(BLUE)) * 1.2).length;
    expect([white > 0, white < open.length * 0.4]).toEqual([true, true]);
  });

  it('has the next pixel in the shade too up close, but not from further away', () => {
    const second = (side: number) => {
      const { width, height, colorAt, isWet } = drawn(strip(5, side), [], side);
      return cellsOf({ width, height }).filter(at => isWet(at) && isWet(at - width) && !isWet(at - 2 * width) && isWet(at - 1) && isWet(at + 1) && isWet(at + width)).map(at => lightness(rgbOf(colorAt(at)!)));
    };
    const plain = lightness(rgbOf(BLUE));
    expect(second(24).every(light => light < plain * 0.95)).toBe(true);
    expect(second(12).every(light => light > plain * 0.98)).toBe(true);
  });

  it('has a dark line of rock right around it, the darkest above it, and nothing past that', () => {
    const { width, height, colorAt, isWet } = drawn(strip(5, 24), [], 24);
    for (const at of cellsOf({ width, height })) {
      if (isWet(at)) continue;
      const [below, beside] = [isWet(at + width), [at - width, at - 1, at + 1].some(isWet)];
      expect(colorAt(at)).toBe(below ? colors.line : beside ? colors.dim : null);
    }
  });

  it('has none where it goes over into flat land, nor the darkest shade or foam along that', () => {
    const { width, height, colorAt, isWet } = drawn(strip(5, 24, 0), [], 24);
    const all = cellsOf({ width, height });
    expect(all.filter(at => !isWet(at) && colorAt(at) !== null)).toEqual([]);
    const [north, south] = [-width, width].map(past => all.filter(at => isWet(at) && !isWet(at + past)).map(at => lightness(rgbOf(colorAt(at)!)) / lightness(rgbOf(BLUE))));
    expect(north.length).toBeGreaterThan(12);
    expect(Math.min(...north)).toBeGreaterThan(0.75);
    expect(south.filter(light => light > 1.2).length).toBeLessThan(south.length * 0.4);
  });

  it('goes on into another one without rock, shade or foam between them, and leaves the rock around that to be drawn with it', () => {
    const [own, other] = [strip(5, 24), strip(6, 24)];
    const [alone, together] = [[], [other]].map(others => drawn(own, others, 24));
    const box: Box = widened(own.box, { side: 10, up: 10, down: 10 });
    const next = new Cover(box, [other]);
    let some = 0;
    for (const at of cellsOf(alone)) {
      if (next.isCovered(at) && !together.isWet(at)) {
        expect(together.colorAt(at)).toBeNull();
        if (alone.colorAt(at) !== null) some++;
      }
      if (![at - alone.width, at, at + 1, at + alone.width, at - 1].some(together.isWet)) expect(together.colorAt(at)).toBeNull();
    }
    expect(some).toBeGreaterThan(5);
  });

  it.each([24, 12])('moves its waves and the white along its rocks another way in each later frame, but none of the rocks, at %i pixels a cell', side => {
    const own = strip(5, side);
    const frames = [0, 1, 2, 3].map(frame => drawn(own, [], side, frame));
    const [still] = frames;
    const pixels = cellsOf(still);
    const isByRock = (at: number) => [1, -1, still.width].some(by => !still.isWet(at + by));
    const moved = frames.slice(1).map(({ colorAt }) => pixels.filter(at => colorAt(at) !== still.colorAt(at)));
    expect(moved.flat().filter(at => !still.isWet(at))).toEqual([]);
    for (const some of moved) expect(some.some(isByRock)).toBe(true);
    expect(moved.flat().some(at => !isByRock(at))).toBe(true);
    expect(new Set(moved.map(String)).size).toBe(3);
  });
});

describe('the bank of a water that comes in from flat land', () => {
  const own = strip(5, 24);
  const box = boxAround(own);
  const covers = { water: new Cover(box, [own]), others: new Cover(box, []) };
  const looks = [lookOf({ height: 2, liquid: false, ground: { base: '#40a040', layers: [] }, props: [] }, 24), water];
  /** That of the one above with land, or another terrain, all around it. */
  const bankIn = (weightAt: (share: number) => number, of = 0) => bankOf(canvasOn(box, 24), covers, stopsFrom(5, weightAt), 24, looks, () => of);

  it('is that of flat land at first, and there is less and less of it further in', () => {
    const to = canvasOn(box, 24);
    drawWater(to, { ...covers, look: water, rock, bank: bankIn(share => share) }, 0);
    const [colorAt, bare] = [colorsOf(to), drawn(own, [], 24).colorAt];
    const { width, height } = to.pixels;
    const wall = colorOf(water.bank.wall);
    const upper = cellsOf({ width, height }).filter(at => covers.water.isCovered(at) && !covers.water.isCovered(at - width)).map(at => ({ at, share: (box.left + at % width - 5 * 24) / 24 })).filter(({ share }) => share > 0 && share < 1);
    const [flat, steep] = [upper.filter(({ share }) => share < 0.2), upper.filter(({ share }) => share > 0.9)];
    expect([flat.length, steep.length].every(count => count > 1)).toBe(true);
    expect(flat.map(({ at }) => colorAt(at))).toEqual(flat.map(() => wall));
    expect(steep.map(({ at }) => colorAt(at))).toEqual(steep.map(({ at }) => bare(at)));
    const between = upper.filter(({ share }) => share > 0.4 && share < 0.7);
    expect(between.some(({ at }) => colorAt(at) !== wall && colorAt(at) !== bare(at))).toBe(true);
  });

  it('is none among the mountains alone, nor along another water or what is in the dark', () => {
    expect(bankIn(() => 1)).toBeNull();
    for (const of of [1, UNSEEN]) expect([...bankIn(() => 0, of)!.lip].every(lip => lip === Infinity)).toBe(true);
    expect(Math.min(...bankIn(() => 0)!.lip)).toBeLessThan(1);
  });
});

describe('how a water between mountains shines', () => {
  const own = strip(5, 24);
  const box = boxAround(own);
  const covers = { water: new Cover(box, [own]), others: new Cover(box, []) };
  const shineIn = (look: TileLook) => {
    const to = canvasOn(box, 24);
    shineOf(to, { ...covers, look, rock, bank: null });
    return to.pixels;
  };

  it('is all of it, with less and less on the rocks around it, as on the bank of one on flat land', () => {
    const { width, height, data } = shineIn({ ...water, shining: () => 1 });
    const pixels = cellsOf({ width, height });
    const pointOf = (at: number) => ({ x: at % width, y: Math.floor(at / width) });
    const wet = pixels.filter(at => covers.water.isCovered(at)).map(pointOf);
    /** How strongly the pixels shine that are more than `from` and at most `to` pixels off the water. */
    const strengthsAt = (from: number, to: number) => pixels.filter(at => {
      const far = Math.min(...wet.map(point => farFrom(point, pointOf(at))));
      return far > from && far <= to;
    }).map(at => data[at * 4 + 3]);
    const [own, first, next, past] = [strengthsAt(-1, 0), strengthsAt(0, 1), strengthsAt(1, 2), strengthsAt(4, Infinity)];
    expect(own.every(strength => strength === 255)).toBe(true);
    expect([Math.max(...first) < 255, Math.min(...first) > Math.max(...next), Math.min(...next) > 0]).toEqual([true, true, true]);
    expect(past.every(strength => strength === 0)).toBe(true);
  });

  it('is nothing where its look does not', () => {
    expect(shineIn(water).data.every(part => part === 0)).toBe(true);
  });
});
