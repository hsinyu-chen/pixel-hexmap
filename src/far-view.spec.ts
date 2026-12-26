import { describe, expect, it } from 'vitest';
import { CLOSE, FAR_VIEWS } from './far-view.js';
import type { HexMap } from './hex-map.js';
import { litScene, recipeOf, scenesOf, wholeBox } from './hex-scene.js';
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
