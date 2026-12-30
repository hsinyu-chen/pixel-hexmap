import { describe, expect, it } from 'vitest';
import { BridgeWalk, StretchLine, footprintOf, type StretchCells } from './bridge-line.js';
import { farFrom } from './hex-layout.js';
import { scenesOf, type HexScene } from './hex-scene.js';
import { bridgeAlong, straightDown, straightOn, turning } from './testing/bridge-maps.js';
import { CELL_SIDE } from './tile-terms.js';

const sceneOf = (sides: readonly number[], shift = 0) => scenesOf(bridgeAlong(sides, 'bridge', { shift }))(CELL_SIDE);
const pointAt = (line: StretchLine, at: number) => { const { x, y } = line.at(at); return { x, y }; };

/** The stretches of the one bridge of a scene, each once. */
function stretchesOf(scene: HexScene): readonly StretchCells[] {
  const walk = new BridgeWalk(scene, scene.bridges);
  return [...new Map(scene.bridges.flatMap(({ cell }) => walk.stretchesIn(cell)).map(stretch => [JSON.stringify(stretch), stretch])).values()];
}
const WAYS = [...[0, 1, 2].map(side => straightOn(26, side)), straightDown(26), ...[1, 2, 3, 4, 5, 6].map(seed => turning(26, seed % 3, seed))];

describe('BridgeWalk', () => {
  it('parts a bridge at its holds, each of which has what stands there in one of the two stretches that it is in', () => {
    for (const [i, sides] of WAYS.entries()) {
      const scene = sceneOf(sides, i % 7);
      const stretches = stretchesOf(scene);
      const holds = scene.bridges.filter(({ isHold }) => isHold);
      expect(holds.length).toBeGreaterThan(0);
      expect(stretches.length).toBe(holds.length + 1);
      for (const { cell } of holds) {
        const at = stretches.flatMap(({ steps, ends, hasHold }) => [[steps[0], ends[0], hasHold[0]], [steps[steps.length - 1], ends[1], hasHold[1]]] as const).filter(([step, end]) => step.cell === cell && end === 'hold');
        expect(at.map(([, , has]) => has).sort()).toEqual([false, true]);
      }
    }
  });

  it('gives a stretch the same from any of its cells, with its head to the west, and to the north where it goes straight down, whichever end of the bridge comes first', () => {
    for (const sides of WAYS) {
      for (const run of [sides, [...sides].reverse().map(side => (side + 3) % 6)]) {
        const scene = sceneOf(run);
        for (const stretch of stretchesOf(scene)) {
          const line = new StretchLine(scene, stretch);
          const [head, tail] = [line.at(0), line.at(line.length)];
          expect((tail.x - head.x) + (tail.y - head.y) * 0.27).toBeGreaterThan(0.1);
          if (sides === WAYS[3]) expect(tail.y).toBeGreaterThan(head.y);
          if (sides === WAYS[2]) expect(tail.x).toBeGreaterThan(head.x);
          for (const { cell } of stretch.steps.slice(1, -1)) expect(new BridgeWalk(scene, scene.bridges).stretchesIn(cell)).toEqual([stretch]);
        }
      }
    }
  });

  it('ends where a part of a map ends, whatever the list says is past that', () => {
    const scene = sceneOf(straightOn(26, 0));
    const [stretch] = new BridgeWalk(scene, scene.bridges.slice(0, 3)).stretchesIn(scene.bridges[1].cell);
    expect([stretch.steps.length, stretch.ends]).toEqual([3, ['shore', 'open']]);
  });
});

describe('StretchLine', () => {
  it('has the side that one sees to the south, and always the same one of a bridge straight down the map', () => {
    for (const sides of WAYS) {
      const scene = sceneOf(sides);
      for (const stretch of stretchesOf(scene)) {
        const line = new StretchLine(scene, stretch);
        for (let at = 0; at <= line.length; at += 6) {
          const { x, y } = line.at(at);
          const [sideX, sideY] = line.beside(at, 12);
          if (sides === WAYS[3]) expect(sideX).toBeLessThan(x);
          else if (sides.every(side => side === sides[0])) expect(sideY).toBeGreaterThan(y);
        }
      }
    }
  });

  it('goes on past a hold as the next stretch does', () => {
    const scene = sceneOf(turning(26, 0, 3));
    const lines = stretchesOf(scene).map(stretch => new StretchLine(scene, stretch));
    let met = 0;
    for (const a of lines) for (const b of lines) {
      if (a === b || farFrom(pointAt(a, a.length), pointAt(b, 0)) > 1e-9) continue;
      met++;
      for (const past of [10, 40, 90]) expect(farFrom(pointAt(a, a.length + past), pointAt(b, past))).toBeLessThan(1e-9);
      expect(a.steepness(a.length - 120, a.length + 120)).toBeCloseTo(b.steepness(-120, 120));
    }
    expect(met).toBeGreaterThan(0);
  });
});

describe('footprintOf', () => {
  it('has the nearest place of the line for every pixel near it, and none for the others', () => {
    const scene = sceneOf(turning(12, 1, 5));
    const [stretch] = stretchesOf(scene);
    const line = new StretchLine(scene, stretch);
    const { west, north, width, ats, offs } = footprintOf(line, stretch.ends, CELL_SIDE, 1, 14);
    let near = 0;
    ats.forEach((at, i) => { if (offs[i] < Infinity) expect(at > 0 && at < line.length).toBe(true); });
    for (let i = 0; i < ats.length; i += 37) {
      const pixel = { x: (west + i % width + 0.5) / CELL_SIDE, y: (north + Math.floor(i / width) + 0.5) / CELL_SIDE };
      const places = Array.from({ length: Math.ceil(line.length) * 2 }, (_, half) => half / 2);
      const far = Math.min(...places.map(at => farFrom(pointAt(line, at), pixel))) * CELL_SIDE;
      if (offs[i] === Infinity) continue;
      near++;
      expect(Math.abs(Math.abs(offs[i]) - far)).toBeLessThan(0.3);
      const [x, y] = line.beside(ats[i], offs[i]);
      expect(farFrom({ x, y }, pixel) * CELL_SIDE).toBeLessThan(5);
    }
    expect(near).toBeGreaterThan(50);
  });
});
