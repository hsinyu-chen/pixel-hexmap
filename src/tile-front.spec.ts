import { describe, expect, it } from 'vitest';
import { BridgeCanvas } from './bridge-canvas.js';
import { centerIn } from './hex-layout.js';
import { hexScene, scenesOf, wholeBox } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { bridgeAlong, bridgeInMountains, straightDown, straightOn } from './testing/bridge-maps.js';
import { letterMap, seenAs, seenBut, type Seen } from './testing/letter-map.js';
import { climbsOf, wildWays } from './testing/mountain-ways.js';
import { differingPieces, pixelWords, wholePicture } from './testing/picture-compare.js';
import type { Box } from './tile-box.js';
import { Land } from './tile-land.js';
import { hash } from './tile-noise.js';
import { frontPainter, piecesOf } from './tile-paint.js';
import { emptyPixels, type Pixels } from './tile-pixels.js';
import { CELL_SIDE, readTileRecipe, type WrittenRecipe } from './tile-recipe.js';
import { boxOf } from './tile-relief.js';

const recipe = (raw: object): WrittenRecipe => readTileRecipe({ ground: { base: '#ffffff' }, ...raw }).recipe!;
const block = (width: number, height: number, color = '#804020') => ({ width, height, shapes: [{ kind: 'pixels', rows: Array<string>(height).fill('o'.repeat(width)), palette: { o: color } }] });
/** Things that stand each in their own way, in colours far from those of the ground. */
const THINGS = {
  props: { props: [{ ...block(6, 10), amount: 9 }] },
  'one to a cell': { props: [{ ...block(12, 16), amount: 9 }], layout: 'each', land: 'own' },
  'what grows': { props: [{ amount: 9, width: 24, height: 15, grows: true, shapes: [{ kind: 'peak', w: 24, h: 15, color: '#2020c0' }] }] },
  'a wall with towers': { strip: { width: 3, wall: { rises: 8, face: '#804020', tower: block(12, 18) } } },
};
const CLOUDS = { above: { kind: 'puffs', amount: 9, colors: ['#ff0000', '#c00000'] } };
const NAMES = Object.keys(THINGS) as (keyof typeof THINGS)[];
const [NORTH, SOUTH] = [-10_000, 10_000];

const ROWS = ['ggggggggg', 'gggtttggg', 'gggttttgg', 'ggttttggg', 'gggtttggg', 'ggggggggg', 'gttttttgg', 'ggggggggg'];
const landOf = (t: TerrainLook, seen: Seen | null = null) => new Land(hexScene(seenAs(letterMap(ROWS, { g: recipe({}), t }), seen)));
const frontOf = (land: Land, feet: number) => frontPainter(land)(wholeBox(land.scene), feet) ?? emptyPixels(1, 1);
/** The pixels that are hidden at all. */
const hiddenIn = (land: Land, feet: number): number[] => [...frontOf(land, feet).data.entries()].filter(([at, part]) => at % 4 === 3 && part > 0).map(([at]) => at >> 2);

describe('what is in front', () => {
  it.each(NAMES)('is all that stands for feet north of it, and nothing for feet south of it: %s', name => {
    const land = landOf(recipe(THINGS[name]));
    const { width, height, data } = wholePicture(land);
    const colored = Array.from({ length: width * height }, (_, at) => at).filter(at => Math.abs(data[at * 4] - data[at * 4 + 2]) > 50);
    const front = new Set(hiddenIn(land, NORTH));
    expect(colored.length).toBeGreaterThan(200);
    expect(colored.filter(at => !front.has(at))).toEqual([]);
    expect(frontPainter(land)(wholeBox(land.scene), SOUTH)).toBeNull();
  });

  it('is not what has its foot in the same row of pixels', () => {
    const land = landOf(recipe(THINGS['one to a cell']));
    const feet = [...land.scene.terrain.keys()].flatMap(cell => land.propsOf(cell)).map(({ foot }) => Math.round(foot * CELL_SIDE));
    const last = Math.max(...feet);
    expect(feet.length).toBeGreaterThan(5);
    expect(hiddenIn(land, last)).toEqual([]);
    expect(hiddenIn(land, last - 0.5).length).toBeGreaterThan(100);
  });

  it('is always what floats, as strongly as it hides the land', () => {
    const land = landOf(recipe(CLOUDS));
    const { data } = frontOf(land, SOUTH);
    const shares = new Set(data.filter((_, at) => at % 4 === 3));
    expect(shares.size).toBeGreaterThan(2);
    expect(Math.max(...shares)).toBeLessThan(255);
    expect(data).toEqual(frontOf(land, NORTH).data);
  });

  describe('among mountains with ways and waters', () => {
    /** The mountains around a cell that come after `order` from north to south, each as the box it is drawn in, in pixels. */
    const mountainsAfter = (land: Land, order: number) => {
      const { side } = land.scene;
      return [...land.scene.terrain.keys()].flatMap(cell => land.relief!.standingOn(cell)).filter(grown => grown.order > order).map(grown => boxOf(grown, side)).map(({ left, top, right, bottom }) => ({ left: left * side, top: top * side, right: right * side, bottom: bottom * side }));
    };
    const isIn = (x: number, y: number) => ({ left, top, right, bottom }: Box) => x + 1 > left && x < right && y + 1 > top && y < bottom;

    it('is no way and no water, wherever the feet are', () => {
      const land = new Land(scenesOf(wildWays(61, '#d02020', 24, 20))(24));
      const { width } = wholePicture(land);
      const mountains = mountainsAfter(land, -Infinity);
      const front = new Set(hiddenIn(land, NORTH));
      const [ways, waters] = [false, true].map(isWater => [...land.scene.terrain.keys()].filter(cell => land.climbs!.climbs(cell) && land.scene.looks[land.scene.ground[cell]].liquid === isWater));
      for (const cells of [ways, waters]) {
        const drawn = cells.flatMap(cell => land.climbs!.piecesIn(cell, wholeBox(land.scene))).flatMap(({ pixels, left, top }) => (
          Array.from({ length: pixels.width * pixels.height }, (_, at) => at).filter(at => pixels.data[at * 4 + 3] === 255).map(at => [left + at % pixels.width, top + Math.floor(at / pixels.width)] as const)
        )).filter(([x, y]) => x >= 0 && y >= 0 && x < width && !mountains.some(isIn(x, y)));
        expect(drawn.length).toBeGreaterThan(20);
        expect(drawn.filter(([x, y]) => front.has(y * width + x))).toEqual([]);
      }
    });

    it.each([24, 12])('are for somebody on a way only those that hide the way itself there, in each of its cells, at %i pixels a cell', side => {
      const [red, green] = ['#d02020', '#20d020'].map(color => new Land(scenesOf(wildWays(62, color))(side)));
      const [some, others] = [red, green].map(wholePicture);
      const [a, b] = [some, others].map(pixelWords);
      const { ways } = climbsOf(red.scene);
      const paint = frontPainter(red);
      const [hidden, seen, cells] = [new Set<string>(), new Set<string>(), new Set<number>()];
      for (const cell of red.scene.terrain.keys()) {
        for (const { of, stops } of ways.linesIn(cell)) {
          if (red.scene.looks[of].liquid) continue;
          for (const { x, y } of stops.filter((_, i) => i % 4 === 2)) {
            const [px, py] = [Math.floor(x * side), Math.floor(y * side)];
            if (red.cellAt(px, py) < 0) continue;
            const order = red.climbs!.orderAt({ x, y })!;
            const box = { left: px - side / 3, top: py - side, right: px + side / 3 + 1, bottom: py + 1 };
            const front = paint(box, y * side, order);
            const alphaAt = (i: number, j: number) => front?.data[((j - box.top) * front.width + i - box.left) * 4 + 3] ?? 0;
            const mountains = front ? mountainsAfter(red, order) : [];
            for (let j = box.top; j < box.bottom; j++) for (let i = box.left; i < box.right; i++) if (alphaAt(i, j) > 0) expect(mountains.some(isIn(i, j)), `${i},${j} for ${x},${y}`).toBe(true);
            cells.add(cell);
            // Where the way can be seen it has two colours.
            const isSeen = a[py * some.width + px] !== b[py * some.width + px];
            if (alphaAt(px, py) === 255) hidden.add(`${px},${py}`);
            if (isSeen) seen.add(`${px},${py}`);
          }
        }
      }
      expect([...hidden].filter(at => seen.has(at))).toEqual([]);
      expect([cells.size > 100, hidden.size > 10, seen.size > 200]).toEqual([true, true, true]);
    });

    it('is a mountain also where a way runs over it, for somebody behind that', () => {
      const lands = ['#d02020', '#20d020'].map(color => new Land(scenesOf(wildWays(61, color, 24, 20))(24)));
      const [some, others] = lands.map(land => pixelWords(wholePicture(land)));
      // Where a way can be seen it has two colours.
      expect(hiddenIn(lands[0], NORTH).filter(at => some[at] !== others[at]).length).toBeGreaterThan(200);
    });

    it('is for somebody on a way nothing that comes before that in the order from north to south, also with its foot further south than theirs', () => {
      const rows = Array.from({ length: 24 }, (_, row) => Array.from({ length: 28 }, (_, col) => (col % 7 === 3 || row % 6 === 2 ? 'r' : hash(col, row, 3) < 0.35 ? 't' : 'm')).join(''));
      const lands = ['#d02020', '#20d020'].map(color => new Land(scenesOf(letterMap(rows, {
        m: 'mountain', t: recipe({ props: [{ ...block(24, 24, color), amount: 9 }], layout: 'each', land: 'own' }), r: { kind: 'road', climb: 'natural' },
      }))(24)));
      const [land] = lands;
      const { width } = wholePicture(land);
      const [some, others] = lands.map(one => pixelWords(wholePicture(one)));
      const things = [...land.scene.terrain.keys()].flatMap(cell => land.propsOf(cell)).map(({ x, foot }) => ({ foot, left: Math.round(x * 24) - 12, bottom: Math.round(foot * 24) }));
      const { ways } = climbsOf(land.scene);
      const paint = frontPainter(land);
      const shares: number[] = [];
      for (const { x, y } of [...land.scene.terrain.keys()].flatMap(cell => ways.linesIn(cell)).flatMap(({ stops }) => stops)) {
        const [px, py] = [Math.floor(x * 24), Math.floor(y * 24)];
        if (land.cellAt(px, py) < 0) continue;
        const box = { left: Math.max(0, px - 8), top: Math.max(0, py - 24), right: Math.min(width, px + 9), bottom: py + 1 };
        const order = land.climbs!.orderAt({ x, y })!;
        const further = things.filter(({ foot }) => foot > y && foot <= order);
        const front = paint(box, y * 24, order);
        for (let j = box.top; j < box.bottom; j++) {
          for (let i = box.left; i < box.right; i++) {
            // Where a thing can be seen it has two colours.
            if (some[j * width + i] === others[j * width + i] || !further.some(({ left, bottom }) => i >= left && i < left + 24 && j >= bottom - 24 && j < bottom)) continue;
            shares.push(front?.data[((j - box.top) * front.width + i - box.left) * 4 + 3] ?? 0);
          }
        }
      }
      expect(shares.length).toBeGreaterThan(200);
      expect(new Set(shares)).toEqual(new Set([0]));
    });
  });

  describe('on a bridge and beside it', () => {
    /** One whose deck is green, whose railings are red and whose sides are blue. */
    const PAINTED = recipe({ bridge: { normal: { form: 'beams', color: '#0000ff', trim: '#ff0000', planks: '#00ff00' } } });
    const WAYS = { 'across the map': straightOn(8, 0), 'down to the east': straightOn(8, 1), 'straight down': straightDown(8) };
    /** What there is of the bridge in the box around somebody at a point, by its colour and by whether it hides them. */
    const seenAt = (land: Land, picture: Pixels, x: number, y: number) => {
      const [px, py] = [Math.floor(x * CELL_SIDE), Math.floor(y * CELL_SIDE)];
      const box = { left: px - 5, top: py - 24, right: px + 5, bottom: py };
      const front = frontPainter(land)(box, y * CELL_SIDE, land.wayAt({ x, y }));
      const found = { deck: 0, rail: 0, side: 0, hiddenDeck: 0, hiddenRail: 0, hiddenSide: 0 };
      for (let j = box.top; j < box.bottom; j++) for (let i = box.left; i < box.right; i++) {
        const [r, g, b] = picture.data.subarray((j * picture.width + i) * 4);
        const of = g > 2 * Math.max(r, b) ? 'deck' : r > 2 * Math.max(g, b) ? 'rail' : b > 2 * Math.max(r, g) ? 'side' : null;
        if (!of) continue;
        found[of]++;
        if (front?.data[((j - box.top) * front.width + i - box.left) * 4 + 3] === 255) found[({ deck: 'hiddenDeck', rail: 'hiddenRail', side: 'hiddenSide' } as const)[of]]++;
      }
      return found;
    };
    const cases = Object.entries(WAYS).map(([name, sides]) => {
      const land = new Land(scenesOf(bridgeAlong(sides, PAINTED))(CELL_SIDE));
      return { name, land, picture: wholePicture(land), middles: land.scene.bridges.slice(1, -1).map(({ cell }) => centerIn(land.scene, cell)) };
    });

    it.each(cases)('are the railings to the south, and never the bridge itself, for somebody on it: $name', ({ name, land, picture, middles }) => {
      const found = middles.map(({ x, y }) => ({ way: land.wayAt({ x, y }), ...seenAt(land, picture, x, y) }));
      expect(found.map(({ way, hiddenDeck, hiddenSide }) => [way, hiddenDeck, hiddenSide])).toEqual(found.map(() => ['bridge', 0, 0]));
      expect(Math.min(...found.map(({ deck }) => deck))).toBeGreaterThan(10);
      if (name === 'across the map') for (const { rail, hiddenRail } of found) expect([hiddenRail >= 10, hiddenRail < rail]).toEqual([true, true]);
    });

    it('is the same railing wherever across the bridge they are', () => {
      const [{ land, middles: [{ x, y }] }] = cases;
      const box = { left: Math.floor(x * CELL_SIDE) - 5, top: 0, right: Math.floor(x * CELL_SIDE) + 5, bottom: Math.floor((y + 1) * CELL_SIDE) };
      const hidden = Array.from({ length: 8 }, (_, i) => y * CELL_SIDE + i - 4).map(feet => frontPainter(land)(box, feet, 'bridge')!.data.join());
      expect(new Set(hidden).size).toBe(1);
    });

    it('is all of the bridge for somebody north of it, and nothing of it for somebody south of it', () => {
      const [{ land, picture, middles }] = cases;
      for (const { x, y } of middles) {
        const [north, south] = [-0.3, 0.45].map(off => ({ way: land.wayAt({ x, y: y + off }), ...seenAt(land, picture, x, y + off) }));
        expect([north.way, north.hiddenDeck, north.hiddenRail]).toEqual([null, north.deck, north.rail]);
        expect(north.deck).toBeGreaterThan(20);
        expect([south.way, south.hiddenDeck, south.hiddenRail, south.hiddenSide]).toEqual([null, 0, 0, 0]);
        expect(south.side).toBeGreaterThan(10);
      }
    });

    it('is on the bridge also right before it, where its first cell begins, and not further off on the way or beside it', () => {
      const [{ land }] = cases;
      const [{ cell }] = land.scene.bridges;
      const { x, y } = centerIn(land.scene, cell);
      expect([-0.6, -0.9, -1.5].map(off => land.wayAt({ x: x + off, y }))).toEqual(['bridge', 'bridge', null]);
      expect(land.wayAt({ x: x - 0.9, y: y - 0.4 })).toBeNull();
    });

    it('is nothing further north than somebody on a way in the mountains south of one', () => {
      const land = new Land(scenesOf(bridgeInMountains('r', 1, false, { kind: 'bridge', size: 'large' }))(CELL_SIDE));
      const [{ cell }] = land.scene.bridges;
      const { x, y } = centerIn(land.scene, cell);
      let onWay = 0;
      for (let down = 0.9; down < 3; down += 0.1) for (let aside = -0.6; aside < 0.7; aside += 0.1) {
        const at = { x: x + aside, y: y + down };
        const way = land.wayAt(at);
        if (!land.climbs!.isWayAt(at) || typeof way !== 'number') continue;
        onWay++;
        const [px, feet] = [Math.floor(at.x * CELL_SIDE), at.y * CELL_SIDE];
        const box = { left: px - 5, top: Math.floor(feet) - 12, right: px + 5, bottom: Math.floor(feet) };
        const [hidden, unhidden] = [way, null].map(on => frontPainter(land)(box, feet, on)?.data);
        // On the way no more is in front than where there is none.
        for (let i = 3; hidden && i < hidden.length; i += 4) expect(hidden[i]).toBeLessThanOrEqual(unhidden?.[i] ?? 0);
      }
      expect(onWay).toBeGreaterThan(20);
    });

    it('is no shade on the bridge itself', () => {
      const canvas = new BridgeCanvas(0, 4, 4);
      canvas.start(0);
      canvas.on(2, true);
      for (const x of [0, 1]) canvas.put(x, 1, [10, 20, 30]);
      canvas.on(3, false);
      canvas.put(0, 1, [0, 0, 0], 0.22);
      canvas.put(1, 1, [0, 0, 0], 0.6);
      canvas.put(2, 1, [0, 0, 0], 0.22);
      const { decks, rows } = canvas.cutStanding()!;
      expect([[...decks], [...rows]]).toEqual([[1, 0, 0], [1, 2, 2]]);
    });

    it('is the same in pieces as at once', () => {
      const [{ land, middles: [{ y }] }] = cases;
      const paint = frontPainter(land);
      const whole = wholeBox(land.scene);
      for (const onWay of ['bridge', null] as const) expect(differingPieces(piece => paint(piece, y * CELL_SIDE, onWay) ?? emptyPixels(piece.right - piece.left, piece.bottom - piece.top), piecesOf(whole, () => 48 * 13), paint(whole, y * CELL_SIDE, onWay)!)).toEqual([]);
    });
  });

  it('is nowhere in the dark of a cell never seen', () => {
    const land = landOf(recipe({ ...THINGS.props, ...CLOUDS }), seenBut(ROWS, [4, 2], [3, 3]));
    const { width } = wholePicture(land);
    const cells = new Set(hiddenIn(land, NORTH).map(at => land.cellAt(at % width, Math.floor(at / width))));
    expect(cells.size).toBeGreaterThan(8);
    expect([2 * 9 + 4, 3 * 9 + 3].filter(cell => cells.has(cell))).toEqual([]);
  });

  it.each(NAMES)('is the same in pieces as at once, clouds over it: %s', name => {
    const land = landOf(recipe({ ...THINGS[name], ...CLOUDS }));
    const whole = wholeBox(land.scene);
    for (const feet of [NORTH, 70]) {
      const paint = frontPainter(land);
      expect(differingPieces(piece => paint(piece, feet) ?? emptyPixels(piece.right - piece.left, piece.bottom - piece.top), piecesOf(whole, () => 48 * 13), paint(whole, feet)!)).toEqual([]);
    }
  });
});
