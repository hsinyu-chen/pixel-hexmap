import { describe, expect, it } from 'vitest';
import type { BridgeCell, BridgeWay } from './bridge-cells.js';
import { FAR_VIEWS } from './far-view.js';
import { besideIn, cellsIn, numberIn, pastSide, wholeOf } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { scenesOf, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { BRIDGE_LOOKS, bridgeAlong, inMountains, mapWithBridges, straightDown, straightOn, turning } from './testing/bridge-maps.js';
import { letterMap, seenAs } from './testing/letter-map.js';
import { MOUNTAIN_LOOKS, wildMountains } from './testing/mountain-ways.js';
import { pixelWords, wholePicture } from './testing/picture-compare.js';
import { partOf, roomOf } from './scene-part.js';
import { STYLE_IDS } from './styles.js';
import { changedBoxes, isSamePart } from './tile-change.js';
import { hash } from './tile-noise.js';
import { BRIDGE_ROOM, Land } from './tile-land.js';
import { readTileRecipe } from './tile-recipe.js';
import { waterPainter } from './tile-paint.js';

const LOOKS = { g: 'grass', m: 'mountain', c: 'city', r: 'river', w: 'wall', f: { kind: 'forest', above: 'clouds' }, s: { kind: 'snow', spill: 'far' }, l: 'lake' } as const;
const LETTERS = Object.keys(LOOKS);
const [COLS, ROWS] = [40, 26];

/** A map of patches of the looks. */
function patches(seed: number): string[] {
  const middles = Array.from({ length: 14 }, (_, i) => ({ x: hash(i, seed, 1) * COLS, y: hash(i, seed, 2) * ROWS, letter: LETTERS[Math.floor(hash(i, seed, 3) * LETTERS.length)] }));
  const farOff = (x: number, y: number) => (middle: { x: number; y: number }) => (middle.x - x) ** 2 + (middle.y - y) ** 2;
  return Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLS }, (_, x) => middles.reduce((best, middle) => (farOff(x, y)(middle) < farOff(x, y)(best) ? middle : best)).letter).join(''));
}

function boxesBetween(before: HexScene, next: HexScene): readonly PixelBox[] {
  const steps = changedBoxes(before, next);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** The pixels that differ between the whole pictures of two scenes, and those of them that are in none of the boxes. */
function differing(before: HexScene, next: HexScene): { readonly count: number; readonly outside: readonly (readonly [x: number, y: number])[] } {
  const boxes = boxesBetween(before, next);
  const [was, now] = [before, next].map(scene => wholePicture(new Land(scene)));
  const [old, words] = [was, now].map(pixelWords);
  const differ = [...words.keys()].filter(at => old[at] !== words[at]).map(at => [at % now.width, Math.floor(at / now.width)] as const);
  return { count: differ.length, outside: differ.filter(([x, y]) => boxes.every(({ left, top, right, bottom }) => x < left || x >= right || y < top || y >= bottom)) };
}

const areaOf = (boxes: readonly PixelBox[]) => boxes.reduce((sum, { left, top, right, bottom }) => sum + (right - left) * (bottom - top), 0);

describe('changedBoxes', () => {
  it.each([[12, 1], [12, 2], [12, 3], [12, 4], [2, 5], [6, 6]])('has every pixel that differs once a few cells of a map with cells %i pixels wide do: %i', (side, seed) => {
    const rows = patches(seed);
    const changed = Array.from({ length: 4 }, (_, i) => Math.floor(hash(i, seed, 4) * COLS * ROWS));
    const after = rows.map((row, y) => [...row].map((letter, x) => (changed.includes(y * COLS + x) ? LETTERS[(LETTERS.indexOf(letter) + 1 + seed % 3) % LETTERS.length] : letter)).join(''));
    const [before, next] = [rows, after].map(each => scenesOf(letterMap(each, LOOKS))(side));
    expect(differing(before, next).outside).toEqual([]);
  });

  it('has them where a road comes into sight in two places, one of them wide enough to be near the other', () => {
    const map = letterMap(['gggggggggggg', 'rrrrrrrrrrrr', 'gggggggggggg', 'gggggggggggg'], { g: 'grass', r: 'road' });
    const dark = [12 + 1, 12 + 9, 2 * 12 + 6];
    const [before, next] = [new Set(Array.from(map.cells, (_, cell) => cell).filter(cell => !dark.includes(cell))), null].map(seen => scenesOf(seenAs(map, seen))(12));
    const { count, outside } = differing(before, next);
    expect([count > 0, outside]).toEqual([true, []]);
  });

  const scenes = (...changes: readonly (readonly [x: number, y: number])[]) => {
    const rows = Array.from({ length: 60 }, () => 'g'.repeat(60));
    const withThem = (letter: string) => rows.map((row, y) => [...row].map((own, x) => (changes.some(([cx, cy]) => cx === x && cy === y) ? letter : own)).join(''));
    return [rows, withThem('l')].map(each => scenesOf(letterMap(each, LOOKS))(6));
  };

  it('has a box of its own for each of two cells far apart, and one for two beside each other', () => {
    const boxes = boxesBetween(...scenes([3, 3], [55, 56]) as [HexScene, HexScene]);
    expect(boxes).toHaveLength(2);
    expect(areaOf(boxes)).toBeLessThan((60 * 6) ** 2 / 20);
    expect(boxesBetween(...scenes([3, 3], [6, 5]) as [HexScene, HexScene])).toHaveLength(1);
  });

  it('has none for the same map, and a single one where cells changed all over', () => {
    expect(boxesBetween(...scenes() as [HexScene, HexScene])).toEqual([]);
    const all = Array.from({ length: 49 }, (_, i) => [i % 7 * 8 + 4, Math.floor(i / 7) * 8 + 4] as const);
    expect(boxesBetween(...scenes(...all) as [HexScene, HexScene])).toHaveLength(1);
  });
});

describe('changedBoxes of a map with ways and waters that climb', () => {
  const [cols, rows] = [30, 26];
  /** `map` with other terrains in some cells. */
  const withCells = (map: HexMap, changed: ReadonlyMap<number, number>): HexMap => ({ ...map, cells: Array.from(map.cells, (terrain, cell) => changed.get(cell) ?? terrain) });
  const between = (side: number, ...maps: readonly HexMap[]) => {
    const [before, next] = maps.map(map => scenesOf(map)(side));
    return differing(before, next);
  };

  it.each([[24, 21], [12, 22], [12, 23]])('have every pixel that differs once a cell becomes another, at %i pixels a cell: %i', (side, seed) => {
    const map = wildMountains(seed, cols, rows);
    const cell = 13 * cols + 15;
    for (const terrain of side === 24 ? [4] : [0, 3, 7]) expect(between(side, map, withCells(map, new Map([[cell, terrain]]))).outside).toEqual([]);
  });

  it('have every pixel that moves otherwise too', () => {
    const map = wildMountains(24, cols, rows);
    const river = Object.keys(MOUNTAIN_LOOKS).indexOf('w');
    const [before, next] = [map, withCells(map, new Map([[13 * cols + 15, river], [13 * cols + 16, river]]))].map(each => scenesOf(each)(12));
    const boxes = boxesBetween(before, next);
    const [was, now] = [before, next].map(scene => waterPainter(new Land(scene))(wholeBox(scene))!);
    const outside = now.flatMap((frame, i) => {
      const [old, words] = [was[i], frame].map(pixelWords);
      const differ = [...words.keys()].filter(at => old[at] !== words[at]);
      expect(differ.length).toBeGreaterThan(0);
      return differ.map(at => [at % frame.width, Math.floor(at / frame.width)]).filter(([x, y]) => boxes.every(({ left, top, right, bottom }) => x < left || x >= right || y < top || y >= bottom));
    });
    expect(outside).toEqual([]);
  });

  it('have it for each cell that comes into sight after another, along a road into the mountains and a river out of them', () => {
    const map = wildMountains(25, cols, rows);
    const letters = Object.keys(MOUNTAIN_LOOKS);
    const whole = withCells(map, new Map([...Array.from({ length: cols }, (_, col) => [13 * cols + col, letters.indexOf('r')] as const), ...Array.from({ length: rows }, (_, row) => [row * cols + 17, letters.indexOf('w')] as const)]));
    const seenFrom = (at: number) => seenAs(whole, new Set(Array.from(whole.cells, (_, cell) => cell).filter(cell => Math.max(Math.abs(cell % cols - at), Math.abs(Math.floor(cell / cols) - 13)) <= 4 || cell % cols < at)));
    for (let at = 9; at < 17; at++) {
      const { count, outside } = between(12, seenFrom(at), seenFrom(at + 1));
      expect([count > 0, outside]).toEqual([true, []]);
    }
  });

  it('have it where there are only rivers, and what changes is a mountain beside one', () => {
    const letters = Object.keys(MOUNTAIN_LOOKS);
    const map = letterMap(Array.from({ length: 20 }, (_, row) => (row === 10 ? 'w'.repeat(24) : 'm'.repeat(24))), MOUNTAIN_LOOKS);
    const [grass, high] = ['g', 'M'].map(letter => letters.indexOf(letter));
    const flat = withCells(map, new Map([[9 * 24 + 11, grass], [9 * 24 + 12, grass], [11 * 24 + 11, grass], [11 * 24 + 12, grass]]));
    const [climbs, level] = [map, flat].map(each => new Land(scenesOf(each)(12)).climbs!);
    expect([climbs, level].map(each => each.climbs(10 * 24 + 11))).toEqual([true, false]);
    for (const next of [flat, withCells(map, new Map([[11 * 24 + 12, high]])), withCells(map, new Map([[9 * 24 + 11, grass]]))]) {
      const { count, outside } = between(12, map, next);
      expect([count > 0, outside]).toEqual([true, []]);
    }
  });

  it('have the mountains that are lower or gone for a road that now runs behind them', () => {
    const letters = Object.keys(MOUNTAIN_LOOKS);
    const map = letterMap(Array.from({ length: 20 }, () => 'M'.repeat(24)), MOUNTAIN_LOOKS);
    const roads = withCells(map, new Map(Array.from({ length: 24 }, (_, col) => [10 * 24 + col, letters.indexOf('r')] as const)));
    const longer = withCells(map, new Map(Array.from({ length: 14 }, (_, col) => [10 * 24 + col, letters.indexOf('r')] as const)));
    for (const [before, next] of [[map, roads], [longer, roads]]) {
      const { count, outside } = between(12, before, next);
      expect([count > 500, outside]).toEqual([true, []]);
      const [was, now] = [before, next].map(each => new Land(scenesOf(each)(12)).relief!);
      const southOf = [11, 12].flatMap(row => Array.from({ length: 10 }, (_, col) => row * 24 + col + 14));
      const highest = (relief: typeof was) => Math.max(...southOf.flatMap(cell => relief.standingOn(cell)).map(({ height }) => height));
      expect(highest(now)).toBeLessThan(highest(was) * 0.8);
    }
  });
});

describe('isSamePart', () => {
  it('tells apart two parts with the same cells where the picture over a town that goes on past them has moved', () => {
    const { view } = FAR_VIEWS.find(({ side }) => side === 6)!;
    const townTo = (end: number) => scenesOf(letterMap(['ggggg'.repeat(12), Array.from({ length: 60 }, (_, x) => (x % 3 === 0 && x < end ? 't' : 'g')).join('')], { g: 'grass', t: 'town' }))(6, view);
    const [short, long] = [townTo(40), townTo(50)];
    const [middle, start] = [{ west: 12, north: 0, east: 32, south: 1 }, { west: 0, north: 0, east: 5, south: 1 }];
    expect([short, long].map(scene => partOf(scene, middle).marks.length)).toEqual([1, 1]);
    expect(isSamePart(partOf(short, middle), partOf(long, middle))).toBe(false);
    expect(isSamePart(partOf(short, start), partOf(long, start))).toBe(true);
  });
});

describe('changedBoxes on a map with bridges', () => {
  it.each(FAR_VIEWS.map(({ side }) => side))('has every pixel that differs once a cell on a bridge or near it does, with cells %i pixels wide', side => {
    let differ = 0;
    for (let i = 0; i < 12; i++) {
      const map = bridgeAlong([straightOn(9 + i, 0), straightDown(9 + i), turning(16 + i, i % 3, i)][i % 3], { kind: 'bridge', size: i % 2 ? 'large' : 'normal' }, { style: STYLE_IDS[i], shift: i % 7 });
      const bridge = Array.from(map.cells).flatMap((look, cell) => (look === 3 ? [cell] : []));
      const changed = bridge[Math.floor(hash(i, side, 31) * bridge.length)] + map.cols * Math.floor(hash(i, side, 32) * 5 - 2);
      const [before, next] = [map, { ...map, cells: Array.from(map.cells, (look, cell) => (cell === changed ? (look + 1 + i % 3) % 4 : look)) }].map(each => scenesOf(each)(side));
      const { count, outside } = differing(before, next);
      if (count > 0) differ++;
      expect(outside, `${i}`).toEqual([]);
    }
    expect(differ).toBeGreaterThan(6);
  }, 60_000);

  it.each(['city', 'forest'] as const)('has every pixel that differs of a %s that makes room for a bridge', shore => {
    for (let i = 0; i < 12; i++) {
      const map = bridgeAlong([straightOn(6, 0), straightOn(6, 1), straightDown(6)][i % 3], { kind: 'bridge', size: 'large' }, { style: STYLE_IDS[i], shore });
      const bridge = Array.from(map.cells).flatMap((look, cell) => (look === 3 ? [cell] : []));
      const other = bridge[i % 2 ? 0 : bridge.length - 1];
      const { count, outside } = differing(...([map, { ...map, cells: Array.from(map.cells, (look, cell) => (cell === other ? 1 : look)) }].map(each => scenesOf(each)(i % 4 ? 24 : 12)) as [HexScene, HexScene]));
      expect([count > 100, outside], `${i}`).toEqual([true, []]);
    }
  }, 60_000);

  it.each([24, 12, 6])('has every pixel that differs of a forest of a few cells beside a bridge once one more cell is or is not of it, with cells %i pixels wide', side => {
    let others = 0;
    for (const [i, way] of [straightOn(4, 0), straightOn(4, 1), straightDown(4)].entries()) {
      const map = bridgeAlong(way, { kind: 'bridge', size: 'large' }, { style: 'eastern' });
      const all = { ...map, looks: [...map.looks, { kind: 'forest', density: 'sparse', size: 'large' } as const] };
      const land = wholeOf(map);
      const end = Array.from(map.cells).lastIndexOf(3);
      const near = besideIn(land, end).flatMap(cell => [cell, ...besideIn(land, cell)]).filter((cell, at, cells) => map.cells[cell] === 0 && cells.indexOf(cell) === at);
      for (const first of near) for (const second of besideIn(land, first).filter(cell => map.cells[cell] === 0)) for (const third of besideIn(land, second).filter(cell => map.cells[cell] === 0 && cell !== first && (cell + i) % 3 === 0)) {
        const withForest = (...forest: readonly number[]) => scenesOf({ ...all, cells: Array.from(map.cells, (look, cell) => (forest.includes(cell) ? 4 : look)) })(side);
        const [before, next] = [withForest(first, second), withForest(first, second, third)];
        const [was, now] = [before, next].map(scene => [first, second].map(cell => new Land(scene).propsOf(cell).length).join());
        if (was !== now) others++;
        expect(differing(before, next).outside, `${i}: ${first}, ${second}, ${third}`).toEqual([]);
      }
    }
    expect(others).toBeGreaterThan(0);
  }, 60_000);

  it('has every pixel that differs of a strip of towers beside a bridge once it is a cell longer, and the first of them goes for that', () => {
    const towers: TerrainLook = readTileRecipe({ ground: { base: '#806040' }, props: [{ amount: 8, shapes: [{ kind: 'rect', w: 6, h: 24, color: '#c04040' }] }] }).recipe!;
    let gone = 0;
    for (const size of ['small', 'normal', 'large'] as const) for (const way of [straightOn(4, 0), straightOn(4, 1), straightDown(4)]) for (let side = 0; side < 6; side++) {
      const map = bridgeAlong(way, { kind: 'bridge', size });
      const land = wholeOf(map);
      const beside = new Set(Array.from(map.cells).flatMap((look, cell) => (look === 3 ? besideIn(land, cell) : [])));
      for (const first of [...beside].filter(cell => map.cells[cell] < 2)) {
        const strip = [first];
        while (strip.length < 5) strip.push(besideIn(land, strip[strip.length - 1])[side]);
        if (strip.some(cell => cell < 0 || map.cells[cell] > 1)) continue;
        const [before, next] = [4, 5].map(count => scenesOf({ ...map, looks: [...map.looks, towers], cells: Array.from(map.cells, (look, cell) => (strip.slice(0, count).includes(cell) ? 4 : look)) })(12, FAR_VIEWS[1].view));
        const [was, now] = [before, next].map(scene => new Land(scene).propsOf(first).length);
        if (was === now) continue;
        gone++;
        expect(differing(before, next).outside, `${size} ${side} ${strip.join()}`).toEqual([]);
      }
    }
    expect(gone).toBeGreaterThan(5);
  }, 60_000);

  it('has every pixel that differs of mountains that make room for a bridge, and of what climbs to it', () => {
    for (let i = 0; i < 12; i++) {
      const map = inMountains(bridgeAlong([straightOn(4 + i % 4, 0), straightOn(4 + i % 4, 1), straightDown(4 + i % 4)][i % 3], { kind: 'bridge', size: i % 2 ? 'large' : 'normal' }, { style: STYLE_IDS[i] }));
      const [other] = Array.from(map.cells).flatMap((look, cell) => (look === 3 ? [cell] : []));
      const { count, outside } = differing(...([map, { ...map, cells: Array.from(map.cells, (look, cell) => (cell === other ? 1 + i % 2 : look)) }].map(each => scenesOf(each)([24, 12, 6][i % 3])) as [HexScene, HexScene]));
      expect([count > 20, outside], `${i}`).toEqual([true, []]);
    }
  }, 60_000);

  it.each(['sea', 'city', 'forest'] as const)('has every pixel that differs where a bridge over a %s comes to turn past the hold at the end of a stretch', over => {
    for (let turn = 14; turn < 24; turn++) {
      const cells = (side: number) => {
        const all = Array<number>(60 * 30).fill(0);
        let [col, row] = [4, 4];
        for (let i = 0; i < 40; i++) {
          all[row * 60 + col] = 1;
          [col, row] = pastSide(col, row, i < turn ? 0 : side);
        }
        return all;
      };
      const [before, next] = [0, 1].map(side => scenesOf({ cols: 60, rows: 30, looks: [over, { kind: 'bridge', size: 'large' }], cells: cells(side) })(12));
      const { count, outside } = differing(before, next);
      expect([count > 0, outside.length]).toEqual([true, 0]);
    }
  }, 60_000);
});

describe('isSamePart on a map with bridges', () => {
  const [SIZE, BLOCK] = [160, 8];

  it('tells of a bridge that goes on another way outside of the part', () => {
    const [before, next] = ['wbbbbbbbbbbbbw', 'wbbbbbbbbbbbww'].map(row => partOf(scenesOf(letterMap(['w'.repeat(14), row, 'w'.repeat(14)], BRIDGE_LOOKS))(12), { west: 0, north: 0, east: 5, south: 2 }));
    expect([before.terrain, before.ground].map(cells => cells.join())).toEqual([next.terrain, next.ground].map(cells => cells.join()));
    expect([isSamePart(before, next), isSamePart(before, before)]).toEqual([false, true]);
    expect(boxesBetween(before, next).length).toBeGreaterThan(0);
  });

  /** What the bridges in the block at `west` and `north` are drawn by: which way they run, along all of the stretches in it or next to it and a little past the holds these end at. */
  function drawnBy(scene: HexScene, west: number, north: number): string {
    const all = new Map(scene.bridges.map(bridge => [bridge.cell, bridge]));
    const past = (from: BridgeCell, { side, cells, to }: BridgeWay) => {
      const run: string[] = [];
      let [at, by] = [from, side];
      for (let i = 0; i < cells + (to === 'hold' ? 5 : 0); i++) {
        at = all.get(besideIn(scene, at.cell)[by])!;
        run.push(`${at.isHold} ${by}`);
        by = at.ways.find(way => way.side !== (by + 3) % 6)!.side;
      }
      return `${side} ${cells} ${to}: ${run.join()}`;
    };
    return cellsIn(scene, { west: west - 2, north: north - 2, east: west + BLOCK + 1, south: north + BLOCK + 1 })
      .flatMap(cell => (all.has(cell) ? [`${cell} ${all.get(cell)!.isHold} ${all.get(cell)!.ways.map(way => past(all.get(cell)!, way)).join(' ')}`] : [])).join('\n');
  }

  it('takes the part around a block to tell that a bridge turns past the hold that a stretch in the block ends at', () => {
    const cols = 90;
    const at = { west: 24, north: 24 };
    /** A bridge from the south of the block on by `side`, which turns after `straight` cells. */
    const bridgeFrom = (off: number, side: number, straight: number) => {
      const cells = Array<number>(cols * 80).fill(0);
      let [col, row] = [at.west + off, at.north + BLOCK - 1];
      for (let i = 0; i < 42; i++) {
        cells[row * cols + col] = 1;
        [col, row] = pastSide(col, row, i < straight ? side : side + 1);
      }
      return scenesOf({ cols, rows: 80, looks: ['sea', 'bridge'], cells })(24);
    };
    const pairs = Array.from({ length: BLOCK }, (_, off) => [1, 2].flatMap(side => Array.from({ length: 10 }, (_, i) => [bridgeFrom(off, side, 42), bridgeFrom(off, side, 10 + i)] as const))).flat();
    const missed = (room: number) => pairs.filter(([before, next]) => {
      const [was, now] = [before, next].map(scene => partOf(scene, { west: at.west - room, north: at.north - room, east: at.west + BLOCK - 1 + room, south: at.north + BLOCK - 1 + room }));
      return isSamePart(was, now) && drawnBy(before, at.west, at.north) !== drawnBy(next, at.west, at.north);
    }).length;
    expect(missed(BRIDGE_ROOM)).toBe(0);
    expect(missed(10)).toBeGreaterThan(0);
  });

  it('has all that a block with bridges is drawn by, wherever a cell changes, and is the same far from that', () => {
    const map = mapWithBridges(6, SIZE, SIZE);
    const before = scenesOf(map)(24);
    const room = roomOf(before);
    let [others, bridges] = [0, 0];
    for (let i = 0; i < 10; i++) {
      const at = [0, 1].map(axis => 60 + Math.floor(hash(i, axis, 21) * 40));
      const changed = numberIn(before, at[0], at[1]);
      const next = scenesOf({ ...map, cells: Array.from(map.cells, (look, cell) => (cell === changed ? (look + 1 + i % 5) % map.looks.length : look)) })(24);
      for (let north = 0; north < SIZE; north += BLOCK) for (let west = 0; west < SIZE; west += BLOCK) {
        const [was, now] = [before, next].map(scene => partOf(scene, { west: west - room, north: north - room, east: west + BLOCK - 1 + room, south: north + BLOCK - 1 + room }));
        const off = Math.max(west - at[0], at[0] - west - BLOCK + 1, north - at[1], at[1] - north - BLOCK + 1);
        if (isSamePart(was, now)) {
          if (off > 2 * room) continue;
          const drawn = [before, next].map(scene => drawnBy(scene, west, north));
          expect(drawn[1], `${west}, ${north} with ${at.join()}`).toBe(drawn[0]);
          bridges += drawn[0] === '' ? 0 : 1;
        } else {
          others++;
          expect(off, `${west}, ${north} with ${at.join()}`).toBeLessThanOrEqual(2 * room);
        }
      }
    }
    expect([others > 10, bridges > 10]).toEqual([true, true]);
  }, 120_000);
});
