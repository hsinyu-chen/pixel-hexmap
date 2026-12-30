import { describe, expect, it } from 'vitest';
import { BridgeWalk, StretchLine, type StretchEnd } from './bridge-line.js';
import { partsOf } from './bridge-parts.js';
import { RULES } from './bridge-rules.js';
import type { Site, Solid, Spot } from './bridge-site.js';
import { HALF, Stretch, reachOf, type BridgeColors } from './bridge-stretch.js';
import { scenesOf } from './hex-scene.js';
import { bridgeAlong, straightDown, straightOn } from './testing/bridge-maps.js';
import type { Rgb } from './tile-pixels.js';
import { CELL_SIDE } from './tile-terms.js';

const [LIGHT, BODY, DARK, OTHER]: readonly Rgb[] = [[250, 250, 250], [150, 150, 150], [50, 50, 50], [0, 0, 0]];
const COLORS: BridgeColors = { body: BODY, light: LIGHT, dark: DARK, outline: OTHER, trim: OTHER, trimDark: OTHER, roof: OTHER, under: OTHER, low: OTHER, shines: null, lamp: null, inlay: null };
const SHINE: Rgb = [0, 250, 250];

/** What a large bridge of a style puts up in its first stretch, which ends as `ends` says. */
function putUp(style: 'modern' | 'cyberpunk', sides: readonly number[], ends?: readonly [StretchEnd, StretchEnd], shines: Rgb | null = null) {
  const scene = scenesOf(bridgeAlong(sides, { kind: 'bridge', size: 'large' }, { style }))(CELL_SIDE);
  const [found] = new BridgeWalk(scene, scene.bridges).stretchesIn(scene.bridges[0].cell);
  const cells = { ...found, ends: ends ?? found.ends };
  const line = new StretchLine(scene, cells);
  const look = scene.looks[3].bridge!;
  const rule = RULES[look.form](look);
  const stretch = new Stretch(line, cells, reachOf(line, cells.ends, 'large', at => at > 20 && at < line.length - 20), rule.shape, { ...COLORS, shines }, 1);
  const [solids, lines]: [Solid[], (readonly [Spot, Spot])[]] = [[], []];
  const site: Site = {
    stretch, look, parts: partsOf(look, CELL_SIDE, 1), half: HALF.large, facingAt: at => line.facingAt(at), isStraightAt: () => true, isKeptClear: () => false,
    put: () => undefined, build: solid => solids.push(solid), line: (from, to) => lines.push([from, to]),
  };
  const built = rule.build(stretch);
  built.furnish!(site);
  for (const [end, at] of [stretch.from, stretch.to].entries()) if (cells.ends[end] === 'hold') built.hold!(site, at);
  return { stretch, line, built, solids, lines, legs: solids.filter(({ middle }) => Math.abs(middle ?? 0) > HALF.large && Math.abs(middle ?? 0) < HALF.large + 2) };
}

describe('a hanging bridge', () => {
  it.each([['shore', 'shore'], ['open', 'shore'], ['shore', 'water'], ['open', 'open']] as const)('has a pylon wherever its cables go up to: from %s to %s', (...ends) => {
    const { lines, legs, built, stretch } = putUp('modern', straightOn(10, 0), ends);
    expect(lines.length).toBeGreaterThan(10);
    for (const [[at]] of lines) expect(legs.filter(({ from, to }) => at > from && at < to)).toHaveLength(2);
    for (const { from, to } of legs) expect(built.side((from + to) / 2, 1, stretch.deckAt((from + to) / 2))).not.toBeNull();
  });

  it.each([['straight down', straightDown(10)], ['to the east', straightOn(10, 1)], ['to the west', straightOn(10, 2)]])('has both legs of its pylons down to a block in the water, in the light but for an edge to the east: %s', (_, sides) => {
    const { legs, line, built, stretch } = putUp('cyberpunk', sides);
    expect(legs.length).toBeGreaterThan(3);
    for (const { from, to, low, middle, half, face } of legs) {
      const at = (from + to) / 2;
      expect(low).toBe(1);
      expect(built.foot!(at, 1, 1.5, stretch.deckAt(at), Math.sign(middle!))).not.toBeNull();
      const places = [-1, 0, 1].map(end => middle! + end * (half - 0.2)).map(off => ({ x: line.beside(at, off)[0], color: face(at, off, 12) })).sort((a, b) => a.x - b.x);
      expect(places.map(({ color }) => color)).toEqual([LIGHT, LIGHT, DARK]);
    }
  });

  it.each([['straight down', straightDown(10)], ['across the map', straightOn(10, 0)]])('shines at the tops of its pylons: %s', (_, sides) => {
    const { legs } = putUp('cyberpunk', sides, undefined, SHINE);
    expect(legs.length).toBeGreaterThan(3);
    for (const { from, to, middle, high, face } of legs) {
      const at = (from + to) / 2;
      expect(face(at, middle!, high(at, middle!) - 2)).toEqual(SHINE);
      expect(face(at, middle!, high(at, middle!) - 6)).not.toEqual(SHINE);
    }
  });
});
