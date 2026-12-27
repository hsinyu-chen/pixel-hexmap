import { describe, expect, it } from 'vitest';
import { CLOSE, FAR_VIEWS } from './far-view.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import { hexScene, litScene, recipeOf, scenesOf, wholeBox } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { letterMap, numberOf, seenBut, seenAs, type At } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference, wholePicture } from './testing/picture-compare.js';
import { Land } from './tile-land.js';
import { hash } from './tile-noise.js';
import { landPainter, mapPainter, piecesOf } from './tile-paint.js';

const LOOKS = {
  g: { kind: 'grass', above: 'clouds' }, f: 'forest', m: 'mountain', h: 'hills', a: 'farmland', s: 'sea', r: 'river', p: 'road', w: 'wall', d: 'gate', c: 'city', t: 'town',
  e: { kind: 'town', layout: 'each' }, i: { kind: 'city', layout: 'each' }, n: { kind: 'sea', style: 'cyberpunk' }, y: { kind: 'city', style: 'cyberpunk' },
} as const satisfies Readonly<Record<string, TerrainLook>>;
const FAR = FAR_VIEWS.slice(1).map(({ side, view }) => [side, view] as const);
const farLand = (map: HexMap, side: number) => new Land(scenesOf(map)(side, FAR.find(([own]) => own === side)![1]));

/** Something of all that is drawn otherwise far away, a part of it never seen. */
const ALL = [
  'gggmmmmmmhhffffffnnnn', 'ggmmmmmmmmhhfffffnnnn', 'ggmmmmmmmhhhffffrsnnn', 'gmmmmmmmhhffffffrssss', 'gggmmmhhhgffffrrrssss', 'gwwwwwwwwwdwwwwrwwwss', 'gwccccccccpccccryywss',
  'gwccccccccpccccryywss', 'gwcccctcccpccccryywss', 'gdppppppppppppppppdpp', 'gwccccccccpcciiriiwgg', 'gwccccccccpcciiriiwgg', 'gwwwwwwwwwdwwwwrwwwgg', 'geeeeegaaapaaaarrgggg', 'geeeeegaaapaaaaarggtg',
  'geeeeegaaapaaaaarrggg', 'ggttgggaaapggggggrrgg', 'ggggggggggpggggggggrr',
];
const HIDDEN: readonly At[] = [[4, 2], [5, 2], [5, 3], [2, 15], [2, 17], [3, 17], [20, 9]];
const all = { ...seenAs(letterMap(ALL, LOOKS, [[7, 14], [12, 3]]), seenBut(ALL, ...HIDDEN)) };

describe('a map from far away', () => {
  it('has its looks made ready once for each view, others than close by', () => {
    const sceneAt = scenesOf(all);
    const [, view] = FAR[1];
    expect(sceneAt(6, view).looks[0]).toBe(sceneAt(6, { ...view }).looks[0]);
    expect(sceneAt(6, view).looks[0]).not.toBe(sceneAt(6).looks[0]);
    expect(sceneAt(6)).toEqual({ ...sceneAt(6, CLOSE) });
  });

  it.each(FAR)('is the same in pieces of any size as at once, with its lights and its dark, at %i pixels a cell', (side, view) => {
    const scene = litScene(scenesOf(all)(side, view));
    const whole = wholeBox(scene);
    const once = mapPainter(new Land(scene))(whole);
    for (const guide of ['picture', 'lights', 'shining', 'unseen'] as const) {
      const paint = mapPainter(new Land(scene));
      const picture = once[guide];
      expect(picture, guide).not.toBeNull();
      const empty = { ...picture!, data: new Uint8ClampedArray(picture!.data.length) };
      const pieces = [...piecesOf(whole, () => 700)].reverse();
      expect(differingPieces(box => paint(box)[guide] ?? { ...empty, width: box.right - box.left, height: box.bottom - box.top, data: new Uint8ClampedArray((box.right - box.left) * (box.bottom - box.top) * 4) }, pieces, picture!), guide).toEqual([]);
    }
  });

  it('is the same in strips a pixel high where the houses of a city stand by themselves, off the middle of their cells', () => {
    const city = recipeOf('city');
    // Without lights, which would reach further than the houses.
    const looks = { p: 'road', c: { ...city, props: [], buildings: { ...city.buildings!, windows: undefined, shines: undefined } } } as const;
    const rows = (seed: number) => Array.from({ length: 14 }, (_, row) => Array.from({ length: 20 }, (_, col) => (hash(col, row, seed) < 0.28 ? 'c' : 'p')).join(''));
    for (let seed = 0; seed < 30; seed++) {
      const land = farLand(letterMap(rows(seed), looks), 2);
      const { right, bottom } = wholeBox(land.scene);
      const strips = Array.from({ length: bottom }, (_, top) => ({ left: 0, top, right, bottom: top + 1 }));
      expect(differingPieces(landPainter(land), strips, wholePicture(land)), String(seed)).toEqual([]);
    }
  });

  it.each(FAR)('differs only in the part that is found once a cell changes, at %i pixels a cell', side => {
    let before = farLand(all, side);
    let old = wholePicture(before);
    for (const [at, letter] of [[[2, 13], 'g'], [[3, 16], 'g'], [[8, 7], 'g'], [[12, 1], 'm'], [[14, 9], 't'], [[4, 14], 'a']] as const) {
      const cells = Array.from(before.scene.terrain);
      cells[numberOf(all.cols, at)] = Object.keys(LOOKS).indexOf(letter);
      const next = farLand({ ...all, cells }, side);
      const box = changedBetween(before, next)!;
      const now = wholePicture(farLand({ ...all, cells }, side));
      expect(differencesOutside(box, old, now).outside, letter).toEqual([]);
      expect(firstDifference(wholePicture(next), now), letter).toBeNull();
      [before, old] = [next, now];
    }
  });

  it('has fewer and larger things that cover about as much of the land', () => {
    const map = letterMap(Array.from({ length: 60 }, () => 'f'.repeat(60)), LOOKS);
    const near = new Land(scenesOf(map)(24));
    const treesOf = (land: Land) => Array.from({ length: 3600 }, (_, cell) => land.propsOf(cell)).flat();
    const covered = (land: Land) => treesOf(land).reduce((sum, { prop: { width, height } }) => sum + width * height, 0);
    for (const [side, view] of FAR) {
      const far = farLand(map, side);
      expect(treesOf(far).length * view.grows ** 2 / treesOf(near).length).toBeCloseTo(1, 0);
      expect(covered(far) / covered(near)).toBeGreaterThan(0.8);
      expect(covered(far) / covered(near)).toBeLessThan(1.25);
    }
  });

  it('has mountains that are larger too, but far less so than trees', () => {
    const map = letterMap(Array.from({ length: 6 }, () => 'mmmfff'), LOOKS);
    const sizesOf = ({ looks }: ReturnType<typeof hexScene>) => [looks.find(({ growing }) => growing.length > 0)!.growing[0].tallest, looks.find(({ props }) => props.length > 0)!.props[0].width] as const;
    const [peak, tree] = sizesOf(scenesOf(map)(24));
    let before = 1;
    for (const [side, view] of FAR) {
      const [farPeak, farTree] = sizesOf(scenesOf(map)(side, view));
      expect(farPeak / peak).toBeGreaterThan(before);
      expect(farPeak / peak).toBeLessThan(farTree / tree);
      before = farPeak / peak;
    }
  });

  it.each<[string, (land: Land, cell: number) => readonly unknown[]]>([
    ['e', (land, cell) => land.propsOf(cell)],
    ['i', (land, cell) => land.city!.housesOf(cell)],
  ])('leaves one house in every few cells that have one each close by: %s', (letter, housesOf) => {
    const map = letterMap(Array.from({ length: 20 }, () => letter.repeat(20)), LOOKS);
    for (const [side, view] of FAR) {
      const land = farLand(map, side);
      const count = Array.from({ length: 400 }, (_, cell) => housesOf(land, cell)).flat().length;
      const most = view.grows < 2 ? 400 : 400 / view.grows ** 2;
      expect(count / most).toBeGreaterThan(0.7);
      expect(count / most).toBeLessThan(view.grows < 2 ? 1.01 : 1.7);
    }
  });

  it('leaves the house of a cell that is alone', () => {
    const map = letterMap(['ggggggg', 'ggegggg', 'ggggggg'], LOOKS);
    expect(FAR.map(([side]) => farLand(map, side).propsOf(9).length)).toEqual([1, 1, 1, 1]);
  });

  it('has nothing in the sky from where that would only be in the way', () => {
    expect(FAR.map(([side]) => farLand(all, side).sky !== null)).toEqual([true, false, false, false]);
  });
});

describe('the pictures over towns', () => {
  const marksOf = (map: HexMap, side = 2) => farLand(map, side).scene.marks.map(({ key, x, foot, prop }) => ({ key, x, y: foot - prop.height / 2 }));
  const TOWNS = ['gggggggggggg', 'gttgggggggty', 'gggtgggggggg', 'gggggggggggg', 'gggggggggggg', 'gggggggggggg', 'gggggggtgggg'];

  it('is one for the towns up to three cells apart, in their middle, larger from three cells on and in the style of the first', () => {
    const marks = marksOf(letterMap(TOWNS, LOOKS));
    expect(marks.map(({ key }) => key)).toEqual(['small medieval', 'large medieval', 'small medieval']);
    expect(marksOf({ ...letterMap(['gy'], LOOKS), style: 'gothic' }).map(({ key }) => key)).toEqual(['small cyberpunk']);
    expect(marks[2].y).toBeCloseTo(6.75);
  });

  it('is not over a city as large as anybody sees it by itself', () => {
    const city = { ...letterMap(Array.from({ length: 20 }, () => 't'.repeat(20)), LOOKS), style: 'modern' } as const;
    expect(FAR.map(([side]) => marksOf(city, side).map(({ key }) => key))).toEqual([[], [], [], ['large modern']]);
  });

  it('is not where it would cover a cell kept clear, on the town or beside it', () => {
    const rows = Array.from({ length: 30 }, (_, row) => (row === 15 ? `${'g'.repeat(15)}t${'g'.repeat(14)}` : 'g'.repeat(30)));
    const beside = ([col, row]: At) => FAR.map(([side]) => marksOf(letterMap(rows, LOOKS, [[col, row]]), side).length);
    expect(beside([15, 15])).toEqual([0, 0, 0, 0]);
    expect(beside([19, 15])).toEqual([0, 1, 0, 0]);
    expect(beside([21, 15])).toEqual([0, 1, 1, 0]);
    expect(beside([29, 15])).toEqual([0, 1, 1, 1]);
  });

  it('is found to go where a recipe that looks the same comes in place of the name', () => {
    const [named, own] = (['town', recipeOf('town')] as const).map(look => farLand(letterMap(['ggggg', 'ggtgg', 'ggggg'], { g: 'grass', t: look }), 2));
    expect([named.scene.marks.length, own.scene.marks.length]).toEqual([1, 0]);
    expect(differencesOutside(changedBetween(named, own)!, wholePicture(named), wholePicture(own)).outside).toEqual([]);
    expect(changedBetween(named, named)).toBeNull();
  });

  it('is there from far away alone, over the built-in towns of a map of settlements that were ever seen', () => {
    const map = letterMap(TOWNS, LOOKS);
    expect(FAR.map(([side]) => marksOf(map, side).length)).toEqual([0, 3, 3, 3]);
    expect(hexScene(map).marks).toEqual([]);
    expect(marksOf({ ...map, scale: 'village' })).toEqual([]);
    expect(marksOf({ ...map, cells: Array.from(map.cells, () => UNSEEN) })).toEqual([]);
    expect(marksOf(letterMap(['o'], { o: { ground: { base: '#808080', layers: [] }, props: [], height: 1, liquid: false } }))).toEqual([]);
  });

  it('is whole over cells never seen, which are as dark as ever around it', () => {
    const rows = Array.from({ length: 24 }, () => 'g'.repeat(24));
    rows[12] = `${'g'.repeat(12)}t${'g'.repeat(11)}`;
    const shown = (map: HexMap) => {
      const land = farLand(map, 2);
      return { land, ...mapPainter(land)(wholeBox(land.scene)) };
    };
    const map = letterMap(rows, LOOKS);
    const alone = shown(seenAs(map, new Set([12 * 24 + 12])));
    const open = shown(map);
    const [{ prop: { sprite: { pixels } }, x, foot, prop }] = alone.land.scene.marks;
    const [left, top] = [Math.round(x * 2 - pixels.width / 2), Math.round((foot - prop.height) * 2 - 2)];
    let solid = 0;
    for (let i = 0; i < pixels.width * pixels.height; i++) {
      if (pixels.data[i * 4 + 3] < 255) continue;
      const at = ((top + Math.floor(i / pixels.width)) * open.picture.width + left + i % pixels.width) * 4;
      expect([...alone.picture.data.subarray(at, at + 3)]).toEqual([...open.picture.data.subarray(at, at + 3)]);
      expect(alone.unseen!.data[at + 3]).toBe(0);
      solid++;
    }
    expect(solid).toBeGreaterThan(200);
    expect(alone.unseen!.data[3]).toBe(255);
  });
});
