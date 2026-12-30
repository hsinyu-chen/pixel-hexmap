import { describe, expect, it } from 'vitest';
import { BRIDGE_ROOM } from './bridge-cells.js';
import { FAR_VIEWS } from './far-view.js';
import { cellsIn, colIn, numberIn, rowIn, type MapPart } from './hex-layout.js';
import { GROUND_ROOM, scenesOf, scenesOfPart, terrainsOf, wholeBox, type HexScene } from './hex-scene.js';
import { BRIDGE_LOOKS, mapWithBridges } from './testing/bridge-maps.js';
import { letterMap } from './testing/letter-map.js';
import { differingPieces, wholePicture } from './testing/picture-compare.js';
import { partOf } from './scene-part.js';
import { Land } from './tile-land.js';
import { landPainter, piecesOf } from './tile-paint.js';

const LETTERS = Object.keys(BRIDGE_LOOKS);

/** What `of` has in the cells of a map, by the letters of its looks. */
const lettersOf = (scene: HexScene, of: 'terrain' | 'land' | 'ground' | 'under') => Array.from({ length: scene.rows }, (_, row) => Array.from(scene[of].subarray(row * scene.cols, (row + 1) * scene.cols), index => LETTERS[index] ?? '?').join(''));
const groundIn = (...rows: readonly string[]) => lettersOf(scenesOf(letterMap(rows, BRIDGE_LOOKS))(24), 'ground');

describe('what goes on under a bridge', () => {
  it('is the water that it crosses, on the map as a bridge still', () => {
    const scene = scenesOf(letterMap(['ggwwgg', 'ggwwgg', 'rrbbrr', 'ggwwgg', 'ggwwgg'], BRIDGE_LOOKS))(24);
    expect(lettersOf(scene, 'terrain')[2]).toBe('rrbbrr');
    for (const of of ['land', 'ground', 'under'] as const) expect(lettersOf(scene, of)[2]).toBe('rrwwrr');
    expect(scene.bridges.map(({ cell }) => cell)).toEqual([14, 15]);
  });

  it('is the water in a cell that has it on most sides, and the land at the shore in one that has it on few', () => {
    expect(groundIn('gsssg', 'gsssg', 'gbbbg', 'gsssg', 'gsssg')[2]).toBe('gsssg');
    expect(groundIn('ggggsss', 'ggggsss', 'gbbbbbg', 'ggggsss', 'ggggsss')[2]).toMatch(/^ggg[gs]ssg$/);
  });

  it('is the river that goes on under bridges beside each other', () => {
    expect(groundIn('ggrrg', 'wwbbw', 'ggrrg')[1]).toBe('wwwww');
    expect(groundIn('ggggg', 'wwbbw', 'ggggg')[1]).toBe('wwwww');
    expect(groundIn('gggggg', 'wwbbbw', 'gggggg')[1]).toBe('wwwwww');
    expect(groundIn('ttwtt', 'ttbtt', 'ttbtt', 'ttwtt').map(row => row[2]).join('')).toBe('wwww');
    // Out by a slanted side.
    expect(groundIn('ggggwg', 'wwbbgg', 'gggggg')[1]).toBe('wwwwgg');
    expect(groundIn('ggrrgg', 'wwbbww', 'wwbbww', 'ggrrgg').slice(1, 3)).toEqual(['wwwwww', 'wwwwww']);
  });

  it('is the land of a bridge along a shore, and of one that goes on over land between two waters', () => {
    expect(groundIn('ssss', 'gbbg', 'gggg')[1]).toBe('gggg');
    expect(groundIn('ssssggggssss', 'sbbbbbbbbbbs', 'sssggggggsss')[1]).toBe('sssgggggssss');
    expect(groundIn('ssssggggssss', 'sbbbbbbbbbbs', 'ssssggggssss')[1].slice(5, 7)).toBe('gg');
  });

  it('is the land where there is no water, and a road only where there is neither', () => {
    expect(groundIn('ggggg', 'rbbbr', 'ggggg')[1]).toBe('rgggr');
    expect(groundIn('rrr', 'rbr', 'rrg')[1]).toBe('rgr');
    expect(groundIn('rbr')).toEqual(['rrr']);
  });

  it('is its own ground where nothing is around it, and more than eight cells in', () => {
    expect(groundIn('bbb')).toEqual(['bbb']);
    const wide = groundIn('s'.repeat(25), ...Array<string>(23).fill(`s${'b'.repeat(23)}s`), 's'.repeat(25));
    expect(wide[12]).toBe(`${'s'.repeat(9)}${'b'.repeat(7)}${'s'.repeat(9)}`);
  });

  it('is what a fence beside it has under it too', () => {
    const scene = scenesOf(letterMap(['gsssg', 'gbbbg', 'hhhhh', 'ggggg'], BRIDGE_LOOKS))(24);
    expect(lettersOf(scene, 'under')[1]).toBe(lettersOf(scene, 'ground')[1]);
    expect(lettersOf(scene, 'under')[2]).not.toMatch(/b/);
  });

  it('flows where a river goes through', () => {
    const land = new Land(scenesOf(letterMap(['ggwgg', 'ggwgg', 'rrbrr', 'ggwgg', 'ggwgg'], BRIDGE_LOOKS))(24));
    const [over, beside] = [12, 7].map(cell => land.around(cell));
    expect([over.flows, over.bands.length]).toEqual([true, beside.bands.length]);
  });

  it('is on a part of a map what it is on all of it, with the same bridges', () => {
    const [size, block] = [120, 12];
    for (const seed of [1, 2, 3]) {
      const map = mapWithBridges(seed, size, size);
      const whole = scenesOf(map)(24);
      expect(whole.bridges.filter(({ isHold }) => isHold).length).toBeGreaterThan(20);
      const known = BRIDGE_ROOM + GROUND_ROOM;
      for (let spot = 0; spot < 16; spot++) {
        const [west, north] = [36 + 12 * (spot % 4), 36 + 12 * (spot >> 2)];
        const part: MapPart = { west: west - known, north: north - known, cols: block + 2 * known, rows: block + 2 * known };
        const cells = Int16Array.from({ length: part.cols * part.rows }, (_, cell) => map.cells[numberIn(whole, colIn(part, cell), rowIn(part, cell))] ?? -1);
        const own = scenesOfPart(part, cells, terrainsOf(map))(24);
        const near = (by: number) => ({ west: west - by, north: north - by, east: west + block - 1 + by, south: north + block - 1 + by });
        const groundsOf = (scene: HexScene) => cellsIn(scene, near(GROUND_ROOM)).map(cell => [scene.land[cell], scene.ground[cell], scene.under[cell]].join()).join(' ');
        expect(groundsOf(own), `${seed} at ${west}, ${north}`).toBe(groundsOf(whole));
        const bridgesOf = (scene: HexScene) => partOf(scene, near(2)).bridges;
        expect(bridgesOf(own), `${seed} at ${west}, ${north}`).toEqual(bridgesOf(whole));
      }
    }
  });

  it.each(FAR_VIEWS)('is painted the same in pieces as at once at $side pixels a cell', ({ side, view }) => {
    const land = new Land(scenesOf(mapWithBridges(4, 30, 24))(side, view));
    expect(differingPieces(landPainter(land), piecesOf(wholeBox(land.scene), () => 40 * 40), wholePicture(land))).toEqual([]);
  });
});
