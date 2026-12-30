import { describe, expect, it } from 'vitest';
import { MOUNTAINS_ROOM, type Host } from './climb-mountains.js';
import { ACROSS, turnAt } from './climb-ways.js';
import { cellIn, centerIn } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { scenesOf, type HexScene } from './hex-scene.js';
import { letterMap } from './testing/letter-map.js';
import { MOUNTAIN_LOOKS, climbsOf, overlap, partAround, plainHostsOf, wildMountains } from './testing/mountain-ways.js';
import { hash } from './tile-noise.js';
import { CELL_SIDE } from './tile-recipe.js';

const sceneOf = (rows: readonly string[]): HexScene => scenesOf(letterMap(rows, MOUNTAIN_LOOKS))(24);
const wildScene = (seed: number, cols = 40, rows = 34) => scenesOf(wildMountains(seed, cols, rows))(seed % 2 === 0 ? 24 : 12);
const cellsIn = (scene: HexScene) => Array.from(scene.terrain, (_, cell) => cell);

describe('the mountains by what climbs', () => {
  it('carry a way across the map at every other turn, cut along it, and stand before it at most of the rest', () => {
    const { mountains, ways } = climbsOf(sceneOf(Array.from({ length: 7 }, (_, row) => (row === 3 ? 'r' : 'm').repeat(40))));
    const hosts = Array.from({ length: 40 }, (_, col) => mountains.hostsOf(3 * 40 + col)).flat();
    const carriers = hosts.filter(host => host.cut);
    const spurs = hosts.filter(host => host.isSpur);
    expect(carriers.length).toBeGreaterThan(12);
    expect(spurs.length).toBeGreaterThan(9);
    expect(carriers.length + spurs.length).toBe(hosts.length);
    const stopAt = (x: number) => ways.linesNear({ west: x - 2, north: 3, east: x + 1, south: 3 }).flatMap(({ stops }) => stops).reduce((best, stop) => (Math.abs(stop.x - x) < Math.abs(best.x - x) ? stop : best));
    for (const { x, foot, height, order } of carriers) {
      const { y, half, order: way } = stopAt(x);
      expect(foot).toBeGreaterThan(y + half);
      expect(foot - height / CELL_SIDE).toBeLessThan(y - half);
      expect(order).toBeLessThan(way);
    }
    for (const { x, foot, height, order } of spurs) {
      const { y, order: way } = stopAt(x);
      expect(foot - height / CELL_SIDE).toBeLessThan(y);
      expect(order).toBeGreaterThan(way);
    }
  });

  it('carry a way down the map on both sides of it, where it goes to and fro', () => {
    const { mountains } = climbsOf(sceneOf(Array.from({ length: 40 }, () => 'mmmmrmmmm')));
    const cuts = Array.from({ length: 40 }, (_, row) => mountains.hostsOf(row * 9 + 4)).flat().flatMap(({ cut }) => (cut ? [Math.sign(cut.shift.x)] : []));
    expect([cuts.filter(to => to < 0).length > 8, cuts.filter(to => to > 0).length > 8]).toEqual([true, true]);
  });

  it('lie to both sides of a river, none of them cut', () => {
    const scene = sceneOf(Array.from({ length: 30 }, () => 'mmmwmmm'));
    const { mountains } = climbsOf(scene);
    const hosts = Array.from({ length: 30 }, (_, row) => mountains.hostsOf(row * 7 + 3)).flat();
    const { x } = centerIn(scene, 3);
    expect([hosts.filter(host => host.x < x).length > 8, hosts.filter(host => host.x > x).length > 8, hosts.some(({ cut }) => cut)]).toEqual([true, true, false]);
  });

  it('lie all along a river down the map, between its turns too, and differ from one river to the next', () => {
    const { ways, mountains } = climbsOf(sceneOf(Array.from({ length: 30 }, () => 'mmmwmmmmmmmwmmm')));
    const besideOf = (col: number) => Array.from({ length: 30 }, (_, row) => row * 15 + col).flatMap(cell => {
      const { stops } = ways.linesIn(cell)[0];
      return mountains.hostsOf(cell).map(host => ({ ...host, aside: host.x - stops.reduce((best, stop) => (Math.abs(stop.y - host.foot) < Math.abs(best.y - host.foot) ? stop : best)).x }));
    });
    const [one, other] = [3, 11].map(besideOf);
    for (const side of [-1, 1]) {
      const feet = one.filter(({ aside, height }) => aside * side > 0 && height >= 12).map(({ foot }) => foot).sort((a, b) => a - b);
      expect(Math.max(...feet.slice(1).map((foot, i) => foot - feet[i]))).toBeLessThan(1.6);
      expect([feet[0] < 1.6, feet[feet.length - 1] > 28.9]).toEqual([true, true]);
    }
    expect(one.filter(({ height }) => other.some(host => Math.abs(host.height - height) < 1e-9))).toEqual([]);
  });

  it('stand at the turns alone of a river across the map', () => {
    const { mountains } = climbsOf(sceneOf(Array.from({ length: 7 }, (_, row) => (row === 3 ? 'w' : 'm').repeat(40))));
    const feet = Array.from({ length: 40 }, (_, col) => mountains.hostsOf(3 * 40 + col)).flat().map(({ x }) => x);
    const turns = Array.from({ length: 40 }, (_, i) => turnAt(ACROSS, i).at);
    expect(feet.length).toBeGreaterThan(20);
    expect(feet.filter(x => turns.every(at => Math.abs(at - x) > 0.3))).toEqual([]);
  });

  it('are none where a way goes over a water or waters meet, and leave all of those, of bridges and of where one ends to be seen', () => {
    let [kept, hosts] = [0, 0];
    for (let seed = 80; seed < 88; seed++) {
      const scene = wildScene(seed);
      const { ways, mountains } = climbsOf(scene);
      for (const cell of cellsIn(scene)) {
        const lines = ways.linesIn(cell);
        if (lines.some(({ isBridge }) => isBridge) || (lines.length > 1 && lines.some(({ of }) => scene.looks[of].liquid))) expect(mountains.hostsOf(cell)).toEqual([]);
        for (const { x, foot, height, steep, order, cut } of mountains.hostsOf(cell)) {
          hosts++;
          const [aside, back] = cut ? [cut.shift.x / scene.side, cut.shift.y / scene.side] : [0, 0];
          for (const { isKept, stops } of ways.linesNear({ west: x - 5, north: foot - 5, east: x + 4, south: foot })) {
            if (!isKept) continue;
            for (const stop of stops.filter((at, i) => i % 2 === 0 && at.order < order)) {
              expect(overlap(x, foot, height, steep, stop), `${cell} of ${seed}`).toBeLessThan(1e-9);
              expect(overlap(x + aside, foot + back, height, steep, stop), `${cell} of ${seed}, past the way`).toBeLessThan(1e-9);
              kept++;
            }
          }
        }
      }
    }
    expect([hosts > 500, kept > 1000]).toEqual([true, true]);
  });

  it('carry the ways that meet in a cell: one is cut where they do, and more along those that run across the map', () => {
    const rows = ['mmmmmmmmm', 'mmmmmmmmm', 'mmmmmmmmm', 'rrrrrrrrr', 'mmmmrmmmm', 'mmmrmmmmm', 'mmmrmmmmm', 'mmmrmmmmm'];
    const scene = sceneOf(rows);
    const { ways, mountains } = climbsOf(scene);
    const fork = cellsIn(scene).find(cell => ways.linesIn(cell).length === 3)!;
    const hosts = mountains.hostsOf(fork);
    expect([hosts.length > 1, hosts.every(({ cut, isSpur }) => cut !== null && !isSpur)]).toEqual([true, true]);
    const [{ x }] = ways.linesIn(fork)[0].stops;
    expect(Math.min(...hosts.map(host => Math.abs(host.x - x)))).toBeLessThan(0.05);
  });

  it('have one that a water comes out from under, right behind where it does, or before it where it goes off up the map', () => {
    const springs = [['mmmmm', 'mmmmm', 'mmwmm', 'mmwmm', 'mmwmm', 'mmwmm', 'mmwmm'], ['mmwmm', 'mmwmm', 'mmwmm', 'mmwmm', 'mmmmm', 'mmmmm', 'mmmmm']].map((rows, i) => {
      const { ways, mountains } = climbsOf(sceneOf(rows));
      const cell = (i === 0 ? 2 : 3) * 5 + 2;
      const [{ stops: [stop] }] = ways.linesIn(cell);
      return mountains.hostsOf(cell).filter(({ x, foot }) => Math.abs(x - stop.x) < 0.01 && Math.abs(foot - stop.y) < 0.5).map(({ foot, isSpur, height }) => [foot - stop.y > 0.1, isSpur, height > 0]);
    });
    expect(springs).toEqual([[[false, false, true]], [[true, true, true]]]);
  });

  it('have their foot on mountains, and those of ways nothing over other land', () => {
    for (let seed = 90; seed < 94; seed++) {
      const scene = wildScene(seed);
      const { cells: { risen }, ways, mountains } = climbsOf(scene);
      const lookAt = (x: number, y: number) => risen.looks[risen.terrain[cellIn(risen, { x, y })]];
      for (const cell of cellsIn(scene)) {
        for (const { x, foot, height, cut } of mountains.hostsOf(cell)) {
          expect(lookAt(x, foot).growing.some(({ isPeak }) => isPeak)).toBe(true);
          if (scene.looks[ways.linesIn(cell)[0].of].liquid) continue;
          const top = { x: x + (cut?.shift.x ?? 0) / scene.side, y: foot + (cut?.shift.y ?? 0) / scene.side - height / CELL_SIDE };
          const at = cellIn(risen, top);
          if (at >= 0 && risen.terrain[at] !== UNSEEN) expect(lookAt(top.x, top.y).growing.some(({ isPeak }) => isPeak), `${cell} of ${seed}`).toBe(true);
        }
      }
    }
  });
});

describe('other mountains', () => {
  it('can be as high as hides nothing that climbs', () => {
    let lower = 0;
    for (let seed = 100; seed < 104; seed++) {
      const { ways, mountains } = climbsOf(wildScene(seed));
      for (let at = 0; at < 400; at++) {
        const [x, foot, half, most] = [hash(at, 1, seed) * 40, hash(at, 2, seed) * 34, 0.4 + 0.5 * hash(at, 3, seed), 10 + 80 * hash(at, 4, seed)];
        const high = mountains.highestAt({ x, y: foot }, half, most);
        expect(high).toBeLessThanOrEqual(most);
        if (high < most) lower++;
        for (const { stops } of ways.linesNear({ west: x - 6, north: foot - 6, east: x + 5, south: foot })) {
          for (const stop of stops.filter((_, i) => i % 2 === 0)) expect(overlap(x, foot, high, half, stop)).toBeLessThan(1e-9);
        }
      }
    }
    expect(lower).toBeGreaterThan(400);
  });

  it('do not stand on what climbs nor on the mountains by it, but on those further off', () => {
    const { ways, mountains } = climbsOf(sceneOf(['mmmmmmmmmm', 'mmmmmmmmmm', 'mmmmmmmmmm', 'mmmmmmmmmm', 'mmmmmmmmmm', 'rrrrrrrrrr', 'mmmmmmmmmm', 'mmmmmmmmmm', 'mmmmmmmmmm']));
    const stops = Array.from({ length: 10 }, (_, col) => ways.linesIn(50 + col)).flat().flatMap(line => line.stops);
    expect(stops.every(stop => mountains.isTaken(stop))).toBe(true);
    const carrier = Array.from({ length: 10 }, (_, col) => mountains.hostsOf(50 + col)).flat().find(({ cut }) => cut) as Host;
    expect(mountains.isTaken({ x: carrier.x, y: carrier.foot - carrier.height / CELL_SIDE / 2 })).toBe(true);
    expect(Array.from({ length: 20 }, (_, i) => mountains.isTaken({ x: i / 2 + 0.3, y: 0.75 }))).toEqual(Array(20).fill(false));
  });
});

describe('a part of a map', () => {
  it('has the same mountains as all of the map, with as many cells around it as those go by, whichever is asked for first', () => {
    let some = 0;
    for (let seed = 110; seed < 116; seed++) {
      const whole = wildScene(seed, 56, 54);
      const [{ mountains }, { mountains: again }] = [climbsOf(whole), climbsOf(whole)];
      const all = cellsIn(whole).reverse().map(cell => plainHostsOf(again, cell)).reverse();
      for (const cell of cellsIn(whole).filter(at => all[at].length > 0 && hash(at, 5, seed) < 0.2)) {
        expect(plainHostsOf(mountains, cell)).toEqual(all[cell]);
        const [part, here] = partAround(whole, cell, MOUNTAINS_ROOM);
        expect(plainHostsOf(climbsOf(part).mountains, here), `${cell} of ${seed}`).toEqual(all[cell]);
        some++;
      }
    }
    expect(some).toBeGreaterThan(80);
  });
});
