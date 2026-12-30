import { describe, expect, it } from 'vitest';
import { ACROSS, DOWN, WAYS_ROOM, turnAt, turnFrom, turnsIn, waveAt, type Line, type Stop } from './climb-ways.js';
import { SIDES, besideIn, centerIn, farFrom, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { scenesOf, type HexScene } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { letterMap } from './testing/letter-map.js';
import { MOUNTAIN_LOOKS, climbsOf, partAround, wildMountains } from './testing/mountain-ways.js';

const KS = Array.from({ length: 400 }, (_, i) => i - 200);

describe.each([['across', ACROSS], ['down', DOWN]] as const)('the turns of ways %s the map', (_name, along) => {
  it('come one after another, to one side and then to the other, none of them slight', () => {
    for (const k of KS) {
      const [turn, next] = [turnAt(along, k), turnAt(along, k + 1)];
      expect(next.at - turn.at).toBeGreaterThan(along.every / 2);
      expect(Math.sign(next.value)).toBe(-Math.sign(turn.value));
      expect(Math.abs(turn.value)).toBeGreaterThanOrEqual(0.75);
      expect(Math.abs(turn.value)).toBeLessThanOrEqual(1);
    }
  });

  it('are found from anywhere', () => {
    for (const k of KS) {
      const { at } = turnAt(along, k);
      expect([at - 0.01, at, at + 0.01].map(from => turnFrom(along, from).k)).toEqual([k, k, k + 1]);
    }
  });

  it('are each in one cell of a row, wherever the first of its cells is', () => {
    for (const first of [-90.25, 0.5, 0.75, 1]) {
      const inCells = Array.from({ length: 180 }, (_, i) => turnsIn(along, first + i)).flat();
      expect(inCells.map(({ k }) => k)).toEqual(inCells.map((_, i) => inCells[0].k + i));
      expect(inCells.length).toBeGreaterThan(180 / along.every - 2);
      expect(inCells[0]).toEqual(turnFrom(along, first - 0.5));
    }
  });

  it('are the farthest off the line, which the way goes along smoothly between them', () => {
    for (const k of KS) {
      const [from, to] = [turnAt(along, k), turnAt(along, k + 1)];
      expect(waveAt(along, from.at)).toBeCloseTo(from.value, 9);
      const waves = Array.from({ length: 41 }, (_, i) => waveAt(along, from.at + (to.at - from.at) * i / 40));
      const steps = waves.slice(1).map((wave, i) => (wave - waves[i]) * Math.sign(to.value));
      expect(Math.min(...steps)).toBeGreaterThan(0);
      expect(Math.max(...steps)).toBeLessThan(0.1);
      expect(Math.max(steps[0], steps[39])).toBeLessThan(0.01);
    }
  });
});

const sceneOf = (rows: readonly string[], looks = MOUNTAIN_LOOKS): HexScene => scenesOf(letterMap(rows, looks))(24);
/** The lines through each cell that climbs. */
function linesOf(scene: HexScene): ReadonlyMap<number, readonly Line[]> {
  const { ways } = climbsOf(scene);
  return new Map(Array.from(scene.terrain, (_, cell) => [cell, ways.linesIn(cell)] as const).filter(([, lines]) => lines.length > 0));
}
const endsOf = ({ stops }: Line) => [stops[0], stops[stops.length - 1]];
/** Where what climbs goes by a point of its line. */
const bentFrom = ({ x, y }: MapPoint): MapPoint => ({ x: x + waveAt(DOWN, y) * 0.3, y: y + waveAt(ACROSS, x) * 0.22 });
/** How far off the middle of its cell a line begins at most that does not come in from a side of that, in cells. */
const IN_CELL = 0.4;
const isAt = (at: number) => (stop: Stop) => Math.abs(stop.x - at) < 0.1;

describe('what runs through the cells that climb', () => {
  it('goes on from the same point in the next one, as wide there, or a way as it lies on flat land into that', () => {
    const met = { ways: 0, waters: 0, flat: 0 };
    for (const seed of [40, 41, 42, 43, 44, 45, 46, 47, 58, 71, 76]) {
      const scene = scenesOf(wildMountains(seed, 40, 34))(seed % 2 === 0 ? 24 : 12);
      const lines = linesOf(scene);
      const isLiquid = ({ of }: Line) => scene.looks[of].liquid;
      for (const [cell, own] of lines) {
        const beside = besideIn(scene, cell);
        const middle = centerIn(scene, cell);
        for (const line of own) {
          for (const end of endsOf(line).filter(stop => farFrom(stop, bentFrom(middle)) > IN_CELL)) {
            const offs = SIDES.map(([dx, dy]) => {
              const past = { x: middle.x + dx / 2, y: middle.y + dy / 2 };
              return Math.min(farFrom(end, past), farFrom(end, bentFrom(past)));
            });
            const side = offs.indexOf(Math.min(...offs));
            const [name, next] = [`${cell} of ${seed}, side ${side}`, lines.get(beside[side])];
            if (next?.some(other => other.of === line.of || (isLiquid(other) && isLiquid(line)))) {
              const there = next.flatMap(other => endsOf(other).map(stop => ({ ...stop, of: other.of }))).filter(stop => farFrom(stop, end) < 1e-9);
              expect(there.length, name).toBeGreaterThan(0);
              const same = there.filter(({ of }) => of === line.of);
              expect(same.map(({ half }) => half), name).toEqual(same.map(() => end.half));
              met[isLiquid(line) ? 'waters' : 'ways']++;
            } else if (!next && !isLiquid(line) && beside.every(at => at >= 0 && scene.terrain[at] !== UNSEEN)) {
              expect(end.half, name).toBe(scene.looks[line.of].band?.half);
              met.flat++;
            }
          }
        }
      }
    }
    expect(Math.min(...Object.values(met))).toBeGreaterThan(100);
  });

  it('bends as the map has it there, up and down across it and to either side down it, and never far', () => {
    const across = linesOf(sceneOf(Array.from({ length: 5 }, (_, row) => (row === 2 ? 'r' : 'm').repeat(24))));
    const level = [...across.values()].flat().flatMap(({ stops }) => stops).map(({ y }) => y - 2.75);
    expect([Math.min(...level) < -0.16, Math.max(...level) > 0.16, Math.max(...level.map(Math.abs)) <= 0.22]).toEqual([true, true, true]);
    const scene = sceneOf(Array.from({ length: 24 }, () => 'mmmrmmm'));
    const down = linesOf(scene);
    const aside = [...down].flatMap(([cell, lines]) => lines.flatMap(({ stops }) => stops.map(({ x }) => x - centerIn(scene, cell).x)));
    expect([Math.min(...aside) < -0.3, Math.max(...aside) > 0.3, Math.max(...aside.map(Math.abs)) < 0.6]).toEqual([true, true, true]);
    expect([...down.values()].every(([line]) => !line.isLevel && !line.isKept)).toBe(true);
  });

  it('goes over the edge of the map as wide as it is, a water too', () => {
    const halves = (letter: string) => [...linesOf(sceneOf(Array.from({ length: 7 }, (_, row) => (row === 3 ? letter : 'm').repeat(12)))).values()].flat().map(line => endsOf(line).map(({ half }) => half));
    expect(halves('r')).toEqual(Array(12).fill([0.15 * 1.05, 0.15 * 1.05]));
    expect(halves('w')[0][1]).toBeCloseTo(0.38 + (0.22 - 0.38) * (0.5 - 0.35) / 1.4, 9);
  });

  it('is buried where it ends among mountains, but neither beside other land nor where it joins another way', () => {
    const buriedIn = (rows: readonly string[], cell: number) => linesOf(sceneOf(rows)).get(cell)?.map(line => endsOf(line).map(({ buried }) => buried));
    expect(buriedIn(['mmmmmm', 'mmmmmm', 'mmrrrr', 'mmmmmm', 'mmmmmm'], 14)).toEqual([[1, 0]]);
    expect(buriedIn(['mmmmmm', 'mmmmmm', 'mgrrrr', 'mmmmmm', 'mmmmmm'], 14)).toEqual([[0, 0]]);
    expect(buriedIn(['mmmmmm', 'mmmmmm', 'rrrrrr', 'mmtmmm', 'mmtmmm'], 14)?.flat()).not.toContain(1);
  });

  it('ends short of the middle of a narrower way that it joins, so that none of it is seen past that', () => {
    const wide: TerrainLook = { ground: { base: '#806040', layers: [] }, height: 3, liquid: false, strip: { width: 9 }, climb: 'natural', props: [] };
    const scene = sceneOf(['mmmmmm', 'mmmmmm', 'rrrrrr', 'mmpmmm', 'mmpmmm'], { ...MOUNTAIN_LOOKS, p: wide });
    const [[joining, narrow]] = [...linesOf(scene).values()].filter(lines => lines.length > 1);
    const nearest = Math.min(...narrow.stops.map(stop => farFrom(stop, joining.stops[0])));
    expect([scene.looks[joining.of].base, nearest > 0.1, nearest < 0.35]).toEqual([[128, 96, 64], true, true]);
  });

  it('is not buried where it ends at a river between the mountains, by what is not seen or at the edge of the map', () => {
    const buriedIn = (rows: readonly string[], cell: number) => linesOf(sceneOf(rows)).get(cell)?.map(line => endsOf(line).map(({ buried }) => buried));
    expect(buriedIn(['mmmmmm', 'mmmmmm', 'mmrrrr', 'mwmmmm', 'wwmmmm'], 14)).toEqual([[0, 0]]);
    expect(buriedIn(['mmmmmm', 'm.mmmm', 'mmrrrr', 'mmmmmm', 'mmmmmm'], 14)).toEqual([[0, 0]]);
    expect(buriedIn(['mmmmmm', 'mmmmmm', 'rrrmmm', 'mmmmmm', 'mmmmmm'], 12)?.flat()).not.toContain(1);
  });

  it('runs on one mountain in a cell where a way of another kind joins it, also on its way down the map', () => {
    const rows = ['mmmmmmm', 'mmmrmmm', 'mmmrmmm', 'mmmrttm', 'mmmrmmm', 'mmmrmmm', 'mmmmmmm'];
    const lines = linesOf(sceneOf(rows)).get(3 * 7 + 3)!;
    expect(lines.map(({ of, isLevel }) => [of, isLevel])).toEqual([[6, true], [4, true]]);
    expect(new Set(lines.flatMap(({ stops }) => stops.map(({ order }) => order))).size).toBe(1);
  });

  it('is narrow where a water comes out between the rocks', () => {
    const [[spring]] = [linesOf(sceneOf(['mmmmmm', 'mmmmmm', 'mmwwww', 'mmmmmm', 'mmmmmm'])).get(14)!];
    expect(spring.stops[0].half).toBeLessThan(0.05);
    expect(spring.stops.every(({ half }, i) => i === 0 || half > spring.stops[i - 1].half)).toBe(true);
  });

  it('goes on as a water into what is not seen, as over the edge of the map', () => {
    const [[water]] = [linesOf(sceneOf(['mmmmmm', 'mmmmmm', '..wwww', 'mmmmmm', 'mmmmmm'])).get(14)!];
    expect([water.stops[0].half > 0.2, water.stops.some(({ buried }) => buried > 0)]).toEqual([true, false]);
    expect(Math.abs(endsOf(water)[1].x - endsOf(water)[0].x)).toBeCloseTo(1, 9);
  });

  it('turns as a water into what is not seen, the straightest way where there are more', () => {
    const sidesOut = (rows: readonly string[], cell: number) => {
      const scene = sceneOf(rows);
      const [line] = linesOf(scene).get(cell)!;
      expect(line.stops.some(({ buried }) => buried > 0)).toBe(false);
      const middle = centerIn(scene, cell);
      const ways = SIDES.map(([dx, dy]) => bentFrom({ x: middle.x + dx / 2, y: middle.y + dy / 2 }));
      return endsOf(line).map(end => ways.findIndex(way => farFrom(way, end) < 1e-9)).sort();
    };
    const sideTo = (east: number, south: number) => SIDES.findIndex(([dx, dy]) => Math.sign(dx) === east && Math.sign(dy) === south);
    const [west, southEast, northEast] = [sideTo(-1, 0), sideTo(1, 1), sideTo(1, -1)];
    expect(sidesOut(['mmmmmm', 'mmmmmm', 'wwwmmm', 'mm.mmm', 'mmmmmm'], 14)).toEqual([west, southEast].sort());
    expect(sidesOut(['mmmmmm', 'mm.mmm', 'wwwmmm', 'mmmmmm', 'mmmmmm'], 14)).toEqual([west, northEast].sort());
    expect(sidesOut(['mmmmmm', 'm..mmm', 'wwwmmm', 'mmmmmm', 'mmmmmm'], 14)).toEqual([west, northEast].sort());
    expect(sidesOut(['mmmmmm', 'mm.mmm', 'wwwmmm', 'mm.mmm', 'mmmmmm'], 14)).toEqual([west, northEast].sort());
  });

  it('is kept in sight where ways meet, where one ends and on a bridge', () => {
    const keptIn = (rows: readonly string[], cell: number) => linesOf(sceneOf(rows)).get(cell)?.map(({ isKept, isBridge }) => [isKept, isBridge]);
    expect(keptIn(['mmmmmm', 'rrrrrr', 'mmmmmm'], 8)).toEqual([[false, false]]);
    expect(keptIn(['mmmmmm', 'mrrrrr', 'mmmmmm'], 7)).toEqual([[true, false]]);
    expect(keptIn(['mmmmmm', 'rrrrrr', 'mmrmmm', 'mmrmmm'], 7)).toEqual([[true, false], [true, false], [true, false]]);
    expect(keptIn(['mmwmm', 'mmwmm', 'rrrrr', 'mmwmm', 'mmwmm'], 12)).toEqual([[false, false], [true, true]]);
  });

  it('is the way of a look that climbs, also behind one with the same ground that does not', () => {
    const looks = { m: MOUNTAIN_LOOKS['m'], s: MOUNTAIN_LOOKS['s'], r: MOUNTAIN_LOOKS['r'] };
    const lines = linesOf(sceneOf(['mmmmmm', 'rrrrrr', 'mmmmmm'], looks));
    expect([...lines].map(([cell, own]) => [cell, own.length, own[0].of])).toEqual([6, 7, 8, 9, 10, 11].map(cell => [cell, 1, 1]));
  });

  it('goes under another way to each cell of its own beside that, also where two of those touch', () => {
    const lines = linesOf(sceneOf(['mmmmmmm', 'mmmmmmm', 'mmmrrmm', 'mmmtmmm', 'mmmrmmm', 'mmmrmmm', 'mmmmmmm']));
    const waysOf = (cell: number) => (lines.get(cell) ?? []).filter(({ of }) => of === 4);
    const under = waysOf(3 * 7 + 3).flatMap(endsOf);
    for (const cell of [2 * 7 + 3, 2 * 7 + 4, 4 * 7 + 3]) expect(waysOf(cell).flatMap(endsOf).some(end => under.some(other => farFrom(end, other) < 1e-9))).toBe(true);
  });

  it('is nothing where a wall goes through, which it meets as wide as on flat land', () => {
    const scene = sceneOf(['mmxmm', 'rrrrr', 'mmmxm']);
    const lines = linesOf(scene);
    expect(lines.has(7)).toBe(false);
    for (const [cell, x] of [[6, 2.5], [8, 3.5]]) {
      expect(lines.get(cell)?.flatMap(endsOf).find(isAt(x))).toMatchObject({ y: expect.closeTo(1.75, 9), half: scene.looks[4].band?.half });
    }
  });

  it('has the water under the western one of two ways that lie side by side in it', () => {
    const lines = linesOf(sceneOf(['mmmmwmm', 'mmmwmmm', 'rrrrrrr', 'mmmwmmm', 'mmmmwmm']));
    const wet = [...lines].filter(([, own]) => own.length > 1).map(([cell]) => cell);
    expect(wet).toEqual([17]);
  });
});

describe('a part of a map', () => {
  it('has the same run through a cell as all of the map, with as many cells around it as that goes by', () => {
    let some = 0;
    for (let seed = 60; seed < 68; seed++) {
      const whole = scenesOf(wildMountains(seed, 48, 46))(24);
      const lines = linesOf(whole);
      for (const cell of [...lines.keys()].filter((_, i) => i % 4 === 0)) {
        const [part, here] = partAround(whole, cell, WAYS_ROOM);
        expect(climbsOf(part).ways.linesIn(here), `${cell} of ${seed}`).toEqual(lines.get(cell));
        some++;
      }
    }
    expect(some).toBeGreaterThan(80);
  });
});

describe('the way that somebody is on', () => {
  const scene = sceneOf(['mmmmmmmmmm', 'mmmmrmmmmm', 'mmmmrmmmmm', 'rrrrrrrrrr', 'mmmmmmmmmm', 'mmmmmmmmmm', 'wwwwwwwwww', 'mmmmmmmmmm']);
  const { ways } = climbsOf(scene);

  it('is the nearest one, by the mountain that it runs on there', () => {
    const orders = new Set<number>();
    for (const { of, stops } of [...linesOf(scene).values()].flat()) {
      if (scene.looks[of].liquid) continue;
      for (const stop of stops) {
        const order = ways.orderAt(stop)!;
        // Where two meet either is under the feet.
        const under = ways.linesNear({ west: stop.x - 2, north: stop.y - 2, east: stop.x + 2, south: stop.y + 2 }).flatMap(line => line.stops).filter(other => farFrom(other, stop) < 1e-9).map(other => other.order);
        expect(under).toContain(order);
        orders.add(order);
      }
    }
    expect(orders.size).toBeGreaterThan(2);
  });

  it('is the one through the cell for somebody anywhere else in that', () => {
    const middle = centerIn(scene, 3 * 10 + 7);
    const aside = [0.4, -0.4].map(y => ({ x: middle.x, y: middle.y + y }));
    expect(aside.map(point => ways.isWayAt(point))).toEqual([false, false]);
    expect(aside.map(point => ways.orderAt(point))).toEqual([middle.y + 1, middle.y + 1]);
  });

  it('is none in a cell without a way that nothing bends into, on a water and off the map', () => {
    const points = [centerIn(scene, 4 * 10 + 7), centerIn(scene, 6 * 10 + 5), { x: -3, y: 3 }];
    expect(points.map(point => ways.orderAt(point))).toEqual([null, null, null]);
  });
});

describe('a way that comes to a bridge', () => {
  const looks = { ...MOUNTAIN_LOOKS, b: 'bridge' as const };
  const cases = [
    ['across the map', ['mmmwmmm', 'mmmwmmm', 'rrrbrrr', 'mmmwmmm', 'mmmwmmm']],
    ['down the map', ['mmmrmmm', 'mmmrmmm', 'mmmrmmm', 'mmmrmmm', 'wwwbwww', 'mmmrmmm', 'mmmrmmm', 'mmmrmmm']],
  ] as const;

  it.each(cases)('goes over into it straight and as wide as on flat land: %s', (_, rows) => {
    const scene = sceneOf(rows, looks);
    const [{ cell }] = scene.bridges;
    const [bridge, lines] = [centerIn(scene, cell), linesOf(scene)];
    const ends = besideIn(scene, cell).flatMap(at => (lines.get(at) ?? []).filter(({ of }) => !scene.looks[of].liquid).map(line => ({ at, line })));
    expect(ends.length).toBe(2);
    for (const { at, line } of ends) {
      const { x, y } = centerIn(scene, at);
      const end = endsOf(line).find(({ weight }) => weight === 0)!;
      expect(farFrom(end, { x: (x + bridge.x) / 2, y: (y + bridge.y) / 2 })).toBeLessThan(1e-9);
      expect(end.half).toBe(scene.looks[line.of].band!.half);
    }
  });

  it.each(cases)('comes before that in the order from north to south, and so does all of it behind the towers: %s', (_, rows) => {
    const scene = sceneOf(rows, looks);
    const [{ cell }] = scene.bridges;
    const { x, y } = centerIn(scene, cell);
    for (const [at, lines] of linesOf(scene)) {
      const middle = centerIn(scene, at);
      const isNear = Math.abs(middle.x - x) <= 1 && middle.y > y - 3.5 && middle.y < y + 1.5;
      if (isNear) for (const { stops } of lines) expect(Math.max(...stops.map(({ order }) => order))).toBeLessThan(y - 0.5);
    }
  });
});
