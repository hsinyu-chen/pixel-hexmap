import { describe, expect, it } from 'vitest';
import { canvasOn, type Rock } from './climb-canvas.js';
import { Cover, stripOf } from './climb-strip.js';
import { drawWater } from './climb-water.js';
import { boxAlong, type Stop } from './climb-ways.js';
import { widened, type Box } from './tile-box.js';
import { lookOf } from './tile-look.js';
import { colorOf, lightness, rgbOf, type Rgb } from './tile-pixels.js';

const BLUE = '#3060c0';
const water = lookOf({ height: 0, liquid: true, ground: { base: BLUE, layers: [] }, props: [] }, 24);
const colors = { color: '#808080', lit: '#c0c0c0', face: '#707070', dim: '#404040', line: '#202020' } as const;
const rock = Object.fromEntries(Object.entries(colors).map(([name, color]) => [name, rgbOf(color)])) as unknown as Rock;

/** A water a cell long that begins at a point, in cells, and goes to the east; over into flat land with `weight` 0. */
const strip = (x: number, side: number, weight = 1) => {
  const stops = Array.from({ length: 25 }, (_, k): Stop => ({ x: x + k / 24, y: 3, half: 0.22, weight, order: 0, turn: 0, isShaded: false, buried: 0 }));
  return stripOf({ stops, box: boxAlong(stops) }, null, side);
};

/** What is drawn of one of those among others, by column and row; null where nothing is. */
function drawn(own: ReturnType<typeof strip>, others: readonly ReturnType<typeof strip>[], side: number) {
  const box: Box = widened(own.box, { side: 10, up: 10, down: 10 });
  const [to, cover] = [canvasOn(box, side), new Cover(box, [own])];
  drawWater(to, cover, new Cover(box, others), water, rock);
  const { pixels: { width, height, data } } = to;
  const colorAt = (at: number) => (data[at * 4 + 3] === 0 ? null : colorOf([...data.subarray(at * 4, at * 4 + 3)] as unknown as Rgb));
  return { width, height, colorAt, isWet: (at: number) => cover.isCovered(at) };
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
});
