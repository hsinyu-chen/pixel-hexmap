import { describe, expect, it } from 'vitest';
import { FAR_VIEWS } from './far-view.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import { litScene, scenesOf, wholeBox, type HexScene } from './hex-scene.js';
import { FILTERS } from './map-filter.js';
import type { TerrainLook } from './looks.js';
import { MAP_SCALES, STYLE_IDS, kindsAt } from './styles.js';
import { partOf } from './scene-part.js';
import { firstDifference } from './testing/picture-compare.js';
import { Land } from './tile-land.js';
import { hash, noise } from './tile-noise.js';
import { regionPainter } from './tile-filter.js';
import { landPainter } from './tile-paint.js';
import type { Pixels } from './tile-pixels.js';
import { roughPainter, roughRegionPainter } from './tile-rough.js';

const { side, view } = FAR_VIEWS[FAR_VIEWS.length - 1];
const farOff = (map: HexMap): HexScene => scenesOf(map)(side, view);
const roughOf = (scene: HexScene) => roughPainter(scene)(wholeBox(scene));

const [COLS, ROWS, FENCE] = [60, 40, 7];
/** Land of all kinds with a river, a road, a fence and some cells that nobody has seen. */
const LAND = {
  cols: COLS,
  rows: ROWS,
  looks: ['sea', 'grass', 'forest', 'mountain', 'city', 'river', 'road', { kind: 'wall', material: 'wood' }, 'town'],
  cells: Array.from({ length: COLS * ROWS }, (_, cell) => {
    const [col, row] = [cell % COLS, Math.floor(cell / COLS)];
    if (hash(col >> 2, row >> 2, 5) < 0.06) return UNSEEN;
    if (col === 20) return 5;
    if (row === 11) return 6;
    if (row === 25) return FENCE;
    return Math.min(4, Math.floor(noise(col / 9, row / 9, 3) * 5));
  }),
} satisfies HexMap;

/** The colours of the pixels of each cell, by its number. */
function colorsIn(scene: HexScene, { data }: Pixels): string[] {
  const colors = Array<string>(scene.cols * scene.rows).fill('');
  new Land(scene).cellsOf(wholeBox(scene)).forEach((cell, at) => { colors[cell] += ` ${data.subarray(at * 4, at * 4 + 4).join()}`; });
  return colors;
}

/** The mean of what a picture has of each of the three colours. */
function meanOf({ data }: Pixels): number[] {
  const sums = [0, 0, 0];
  for (let at = 0; at < data.length; at++) if (at % 4 < 3) sums[at % 4] += data[at];
  return sums.map(sum => sum / (data.length / 4));
}

describe('roughPainter', () => {
  it('paints any part of the picture as it is on the whole, also from no more than the cells there', () => {
    const scene = farOff(LAND);
    const whole = roughOf(scene).picture;
    const { right, bottom } = wholeBox(scene);
    for (const box of [{ left: 0, top: 0, right: 40, bottom: 31 }, { left: 37, top: 22, right: 80, bottom: 60 }, { left: 90, top: 50, right, bottom }]) {
      const [west, north, east, south] = [box.left, box.top, box.right, box.bottom].map(at => Math.floor(at / side));
      const own = roughPainter(partOf(scene, { west: west - 1, north: north - 1, east: east + 1, south: south + 1 }))(box).picture;
      const [width, height] = [box.right - box.left, box.bottom - box.top];
      const cut = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) {
        const from = ((box.top + y) * whole.width + box.left) * 4;
        cut.set(whole.data.subarray(from, from + width * 4), y * width * 4);
      }
      expect(firstDifference(own, { width, height, data: cut })).toBeNull();
    }
  });

  it('goes for each cell by that one alone', () => {
    const changed = [3 * COLS + 7, 17 * COLS + 30, 24 * COLS + 41];
    const next = { ...LAND, cells: LAND.cells.map((look, cell) => (changed.includes(cell) ? (look + 1) % 5 : look)) };
    const [before, after] = [LAND, next].map(map => colorsIn(farOff(map), roughOf(farOff(map)).picture));
    expect(after.flatMap((colors, cell) => (colors === before[cell] ? [] : [cell]))).toEqual(changed);
  });

  it('has the cells never seen dark all over, and tells filters of them', () => {
    const scene = farOff(LAND);
    const { picture, unseen } = roughOf(scene);
    const [shown, dark] = [picture, unseen!].map(pixels => colorsIn(scene, pixels));
    const fog = LAND.cells.indexOf(UNSEEN);
    LAND.cells.forEach((look, cell) => {
      expect(shown[cell] === shown[fog]).toBe(look === UNSEEN);
      expect(dark[cell].split(' ').slice(1).every(color => color.endsWith(',255'))).toBe(look === UNSEEN);
    });
    expect(roughOf(farOff({ ...LAND, cells: Array(COLS * ROWS).fill(1) })).unseen).toBeNull();
  });

  it('has a town and a fence on the land around them, whatever of the same land is elsewhere', () => {
    const [cols, rows, middle] = [9, 9, 40];
    const mapOn = (land: TerrainLook, look: TerrainLook, elsewhere: TerrainLook = land): HexMap => ({ cols, rows, looks: [elsewhere, land, look], cells: Array.from({ length: cols * rows }, (_, cell) => (cell === middle ? 2 : cell === 0 ? 0 : 1)) });
    const middleOf = (map: HexMap) => colorsIn(farOff(map), roughOf(farOff(map)).picture)[middle];
    for (const look of ['town', { kind: 'wall', material: 'wood' }] satisfies TerrainLook[]) {
      expect(middleOf(mapOn('grass', look))).not.toBe(middleOf(mapOn('desert', look)));
      expect(middleOf(mapOn('grass', look, { kind: 'grass', density: 'dense' }))).toBe(middleOf(mapOn('grass', look)));
    }
  });

  it('has the patterns of the night in the scene of that', () => {
    const scene = farOff({ ...LAND, style: 'cyberpunk' });
    expect(firstDifference(roughOf(litScene(scene)).picture, roughOf(scene).picture)).not.toBeNull();
  });

  it.each(STYLE_IDS)('paints each terrain of %s all over, land that covers its cells in about the colours it really has', style => {
    for (const scale of MAP_SCALES) {
      for (const kind of kindsAt(scale)) {
        // The houses at the edge of a town are fewer, and those in a few cells of it not the usual ones.
        const [cols, rows] = [40, 40];
        const inside = { left: 16, top: 16, right: 64, bottom: 64 };
        const scene = farOff({ cols, rows, style, scale, looks: [kind], cells: Array(cols * rows).fill(0) });
        const { picture } = roughOf(scene);
        expect(picture.data.every((part, at) => at % 4 < 3 || part === 255), kind).toBe(true);
        const [look] = scene.looks;
        if (look.band || look.bridge || look.gate) continue;
        const [some, others] = [roughPainter(scene)(inside).picture, landPainter(new Land(scene))(inside)].map(meanOf);
        for (let k = 0; k < 3; k++) expect(Math.abs(some[k] - others[k]), `${kind} ${some.map(Math.round).join()} ${others.map(Math.round).join()}`).toBeLessThan(kind === 'city' ? 15 : 25);
      }
    }
  });
});

describe('roughRegionPainter', () => {
  const isUnder = (cell: number) => cell % COLS % 7 < 4 && Math.floor(cell / COLS) % 5 < 3;
  const under = Uint8Array.from(LAND.cells, (_, cell) => (isUnder(cell) ? 1 : 0));
  const filter = { ...FILTERS.remembered, opacity: 1 };

  it('lies all over its own cells, as strong as over the finished map, and on the pixels right beside them', () => {
    const scene = farOff(LAND);
    const box = wholeBox(scene);
    const cells = new Land(scene).cellsOf(box);
    const isHidden = (x: number, y: number) => {
      const cell = x >= 0 && x < box.right && y >= 0 && y < box.bottom ? cells[y * box.right + x] : -1;
      return cell >= 0 && isUnder(cell) && LAND.cells[cell] !== UNSEEN;
    };
    for (const { color, opacity } of [filter, FILTERS.remembered]) {
      const region = roughRegionPainter(scene, { color, opacity }, under)(box)!;
      const finished = regionPainter(new Land(scene), { color, opacity, cells: [...under.keys()].filter(isUnder) })(box)!;
      const [some, others] = [region, finished].map(({ data }) => new Uint32Array(data.buffer));
      const veil = others[cells.findIndex(cell => isUnder(cell) && LAND.cells[cell] !== UNSEEN)];
      const goal = Array.from(cells, (_, at) => {
        const [x, y] = [at % box.right, Math.floor(at / box.right)];
        return [-1, 0, 1].some(down => [-1, 0, 1].some(right => isHidden(x + right, y + down))) ? veil : 0;
      });
      expect([...some]).toEqual(goal);
    }
  });

  it('is in any part as it is on the whole', () => {
    const scene = farOff(LAND);
    const whole = roughRegionPainter(scene, filter, under)(wholeBox(scene))!;
    for (const box of [{ left: 0, top: 0, right: 8, bottom: 6 }, { left: 13, top: 9, right: 31, bottom: 30 }, { left: 90, top: 50, right: whole.width, bottom: whole.height }]) {
      const { width, data } = roughRegionPainter(scene, filter, under)(box)!;
      expect(data.every((part, at) => part === whole.data[((box.top + Math.floor(at / 4 / width)) * whole.width + box.left) * 4 + at % (width * 4)])).toBe(true);
    }
  });

  it('lets nothing of what it hides be seen, where each pixel runs into the next neither', () => {
    const hidden = { ...LAND, cells: LAND.cells.map((look, cell) => (isUnder(cell) && look !== UNSEEN ? (look + 1) % 5 : look)) };
    const scene = farOff(LAND);
    const box = wholeBox(scene);
    const [some, others] = [scene, farOff(hidden)].map(one => new Uint32Array(roughOf(one).picture.data.buffer));
    const veil = new Uint32Array(roughRegionPainter(scene, filter, under)(box)!.data.buffer);
    const isBare = (x: number, y: number) => x >= 0 && x < box.right && y >= 0 && y < box.bottom && veil[y * box.right + x] === 0;
    // The land that goes on under a fence is that beside it.
    const other = [...new Land(scene).cellsOf(box)].flatMap((cell, at) => (some[at] === others[at] || LAND.cells[cell] === FENCE ? [] : [at]));
    expect(other.length).toBeGreaterThan(100);
    expect(other.filter(at => [-1, 0, 1].some(down => [-1, 0, 1].some(right => isBare(at % box.right + right, Math.floor(at / box.right) + down))))).toEqual([]);
  });

  it('is nothing where it has no cells', () => {
    const scene = farOff(LAND);
    expect(roughRegionPainter(scene, filter, new Uint8Array(COLS * ROWS))(wholeBox(scene))).toBeNull();
  });
});
