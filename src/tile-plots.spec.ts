import { describe, expect, it } from 'vitest';
import { UNSEEN, type HexMap } from './hex-map.js';
import { hexScene, litScene, scenesOf, wholeBox } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { STYLE_IDS } from './styles.js';
import { letterMap, type At } from './testing/letter-map.js';
import { LEVELS, otherBlocks } from './testing/part-pictures.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference, wholePicture } from './testing/picture-compare.js';
import { boxOfStanding, meet } from './tile-box.js';
import { Land, type Standing } from './tile-land.js';
import { recipeIn } from './tile-library.js';
import { hash } from './tile-noise.js';
import { landPainter, mapPainter, piecesOf } from './tile-paint.js';
import type { TileParams } from './tile-recipe.js';

const LOOKS = { g: 'grass', v: 'villas', r: 'road', s: 'river', c: 'city', l: 'lake', m: 'mountain', w: 'wall', f: { kind: 'fence', material: 'wood' } } as const satisfies Readonly<Record<string, TerrainLook>>;

/** Homes with everything beside them that they can meet; `?` was never seen. */
const ALL = [
  'ggggvvvvvvvvvggg',
  'sgvvvvvvvvvvvccc',
  'gsvvvvvvvvvvcccc',
  'svvvvvvvvvvvvccc',
  'gsvvvvlvvvvvv??c',
  'rrrrrrrrrrrrrrrr',
  'gsvvvvrvvvvvvvgg',
  'svvvvvvrvvvmmvvg',
  'gsvvvvvrvvvvmmvg',
  'svwwwwwrwwwvvvvg',
  'gsvvvvvvvvfvvvgg',
  'vsvvggggvvfvgggv',
];

const landAt = (map: HexMap, level = LEVELS[0]) => new Land(scenesOf(map)(level.side, level.view));
const landOf = (rows: readonly string[], params: TileParams = {}, level = LEVELS[0], marked: readonly At[] = []) => landAt(letterMap(rows, { ...LOOKS, v: { kind: 'villas', ...params } }, marked), level);
const cellsOf = ({ scene: { terrain, looks } }: Land) => Array.from(terrain.keys()).filter(cell => terrain[cell] !== UNSEEN && looks[terrain[cell]].plots);
const plotsOf = (land: Land): Standing[] => Array.from(land.scene.terrain.keys()).flatMap(cell => land.plots!.lyingIn(cell));
const field = (cols: number, rows: number, letter = 'v') => Array.from({ length: rows }, () => letter.repeat(cols));

/** A map of patches two or three cells across of every letter, some of it never seen. */
function patches(seed: number, cols: number, rows: number, params: TileParams = {}): HexMap {
  const letters = Object.keys(LOOKS);
  const at = (col: number, row: number) => (hash(col, row, seed) < 0.5 ? 1 : Math.floor(hash(col, row, seed + 1) * (letters.length + 0.5)));
  const cells = Array.from({ length: cols * rows }, (_, cell) => at(Math.floor(cell % cols / 3), Math.floor(cell / cols / 2)));
  return { cols, rows, looks: Object.values({ ...LOOKS, v: { kind: 'villas', ...params } }), cells: cells.map(look => (look < letters.length ? look : UNSEEN)) };
}

describe('Plots', () => {
  it('lie whole, beside each other and never over each other', () => {
    for (const level of LEVELS) {
      const plots = plotsOf(landOf(field(20, 18), {}, level));
      expect(plots.length, `${level.side}`).toBeGreaterThan(level.side === 24 ? 200 : 3);
      const boxes = plots.map(boxOfStanding).map(({ left, top, right, bottom }) => ({ left: left + 1 / level.side / 2, top: top + (bottom - top) / 24, right: right - 1 / level.side / 2, bottom: bottom - (bottom - top) / 24 }));
      expect(boxes.flatMap((box, i) => boxes.slice(i + 1).filter(other => meet(box, other)))).toEqual([]);
    }
  });

  it('keep off water, ways, walls, fences and the dark, and have no house of a city before them', () => {
    const land = landOf(ALL);
    const { scene } = land;
    const plots = plotsOf(land);
    expect(plots.length).toBeGreaterThan(40);
    const hidden: string[] = [];
    const houses = Array.from(scene.terrain.keys()).flatMap(cell => land.city!.housesOf(cell)).map(house => land.city!.pieceOf(house));
    for (const plot of plots) {
      const { left, top, right, bottom } = boxOfStanding(plot);
      for (let y = Math.round(top * 24) + 6; y < bottom * 24 - 6; y++) for (let x = Math.round(left * 24) + 6; x < right * 24 - 6; x++) {
        const terrain = land.terrainAt(x, y);
        if (terrain === UNSEEN || scene.looks[terrain].band || scene.looks[terrain].liquid) hidden.push(`${x},${y}`);
        if (houses.some(house => x >= house.left && x < house.left + house.pixels.width && y >= house.top && y < house.top + house.pixels.height && house.pixels.data[((y - house.top) * house.pixels.width + x - house.left) * 4 + 3] > 200)) hidden.push(`house ${x},${y}`);
      }
    }
    expect(hidden).toEqual([]);
  });

  it('are on the smallest piece of land too, one on a cell alone', () => {
    const rows = field(25, 19, 'g').map((line, r) => (r % 6 === 3 ? line.replace(/g{7}/g, 'gggvggg') : line));
    for (const level of LEVELS.slice(0, 4)) {
      const land = landOf(rows, {}, level);
      const alone = cellsOf(land);
      expect(alone).toHaveLength(9);
      expect(alone.map(cell => land.plots!.lyingIn(cell).length), `${level.side}`).toEqual(Array(9).fill(1));
      expect(plotsOf(land)).toHaveLength(9);
    }
  });

  it('are as many on land with straight edges, beside other land with these too', () => {
    const rows = ['ggggggg', 'gvgvggg', 'ggggggg', 'ggggvgg', 'ggggggg', 'vvvvvvv', 'vvvvvvv', 'vvvvvvv'];
    const countOf = (edge: 'normal' | 'straight') => plotsOf(landAt(letterMap(rows, { g: { kind: 'farmland', edge, spill: 'none' }, v: { kind: 'villas', edge, spill: 'none' } }))).length;
    expect(countOf('normal')).toBeGreaterThan(15);
    expect(countOf('straight')).toBeGreaterThanOrEqual(countOf('normal'));
  });

  it('are on both of two cells with one between them', () => {
    const lands = Array.from({ length: 12 }, (_, i) => landOf(Array.from({ length: i + 3 }, (_, r) => (r === i + 1 ? 'gvgvg' : 'ggggg')), { density: 'sparse' }));
    expect(lands.map(land => plotsOf(land).length)).toEqual(Array(12).fill(2));
  });

  it('leave room for a marker', () => {
    for (const level of LEVELS.slice(0, 3)) {
      const marked = [[4, 4], [11, 9]] as const;
      const boxes = plotsOf(landOf(field(16, 14), {}, level, marked)).map(boxOfStanding);
      expect(boxes.length).toBeGreaterThan(10);
      for (const [col, row] of marked) expect(boxes.filter(box => meet(box, { left: col + 0.45 + (row & 1) / 2, top: row + 0.7, right: col + 0.55 + (row & 1) / 2, bottom: row + 0.8 }))).toEqual([]);
    }
  });

  it('have a different one on either side', () => {
    for (const style of STYLE_IDS) {
      const names = recipeIn({ style }, 'villas').plots!.length;
      expect(names, style).toBeGreaterThanOrEqual(style === 'eastern' || style === 'xianxia' ? 8 : 4);
      const land = landAt({ cols: 18, rows: 14, cells: Array<number>(18 * 14).fill(0), looks: ['villas'], style });
      const { pictures } = land.scene.looks[0].plots!;
      const kindOf = ({ prop }: Standing) => pictures.findIndex(({ sprite }) => sprite === prop.sprite) >> 1;
      const plots = plotsOf(land);
      expect(new Set(plots.map(kindOf)).size, style).toBe(names);
      const besides = plots.flatMap(plot => plots.filter(other => other !== plot && Math.abs(other.x - plot.x - 1) < 0.05 && Math.abs(other.foot - plot.foot) < 0.5).map(other => [kindOf(plot), kindOf(other)]));
      expect(besides.length).toBeGreaterThan(50);
      expect(besides.filter(([own, other]) => own === other), style).toEqual([]);
    }
  });

  it('have something growing in every cell without one, along a road and a river as well', () => {
    const land = landOf(['vvvvvvvv', 'vvvvvvvv', 'rrrrrrrr', 'vvvvvvvv', 'vvssvvvv', 'vvvsvvvv', 'vvvvvvvv']);
    const plots = plotsOf(land).map(boxOfStanding);
    const grown = Array.from(land.scene.terrain.keys()).flatMap(cell => land.propsOf(cell));
    const bare = cellsOf(land).filter(cell => {
      const middle = { x: cell % 8 + 0.5 + (Math.floor(cell / 8) & 1) / 2, y: Math.floor(cell / 8) + 0.75 };
      const around = { left: middle.x - 0.75, top: middle.y - 0.75, right: middle.x + 0.75, bottom: middle.y + 0.75 };
      return ![...plots, ...grown.map(boxOfStanding)].some(box => meet(box, around));
    });
    expect(bare).toEqual([]);
  });

  it('have nothing growing on their lane or in the middle of their yard', () => {
    const land = landOf(field(14, 12), { density: 'dense' });
    const plots = plotsOf(land).map(boxOfStanding);
    const grown = Array.from(land.scene.terrain.keys()).flatMap(cell => land.propsOf(cell));
    expect(grown.length).toBeGreaterThan(20);
    for (const { x, foot } of grown) for (const { left, top, right, bottom } of plots) {
      if (x <= left || x >= right || foot <= top || foot >= bottom) continue;
      expect(bottom - foot).toBeGreaterThan(3 / 24);
      expect(Math.min(x - left, right - x) < 3 / 24 || foot - top < 6 / 24).toBe(true);
    }
  });

  it('are fewer where they are sparse and larger where that is asked for', () => {
    const countOf = (params: TileParams) => plotsOf(landOf(field(16, 14), params)).length;
    const [sparse, normal, dense] = (['sparse', 'normal', 'dense'] as const).map(density => countOf({ density }));
    expect(sparse).toBeLessThan(normal * 0.7);
    expect(normal).toBeLessThan(dense);
    const [small, large] = (['small', 'large'] as const).map(size => plotsOf(landOf(field(16, 14), { size }))[0].prop.width);
    expect(small).toBeLessThan(1);
    expect(large).toBeGreaterThan(1);
  });

  it('are in the village one to most cells', () => {
    const rows = ['ggggggg', 'gvggvvg', 'ggggggg', 'gvvvggg', 'ggggggg'];
    const land = landAt({ ...letterMap(rows, LOOKS), scale: 'village' });
    expect(plotsOf(land).length).toBeGreaterThanOrEqual(4);
  });

  it.each(LEVELS)('are painted in pieces and at once alike, and the same wherever a cell changes: $side', level => {
    for (const [seed, size] of [[1, 'normal'], [2, 'large']] as const) {
      const map = { ...patches(seed * 10, 30, 26, { size }), keepClear: [200, 420] };
      const land = landAt(map, level);
      const whole = wholePicture(land);
      expect(differingPieces(landPainter(land), piecesOf(wholeBox(land.scene), () => 40 * 40), whole)).toEqual([]);
      for (let i = 0; i < 6; i++) {
        const changed = Math.floor(hash(i, seed, 5) * map.cells.length);
        const keepClear = i % 3 === 2 ? [changed] : map.keepClear;
        const next = landAt({ ...map, keepClear, cells: Array.from(map.cells, (look, cell) => (cell === changed ? Math.floor(hash(i, seed, 6) * 9) : look)) }, level);
        const box = changedBetween(land, next);
        const own = wholePicture(next);
        if (box) expect(differencesOutside(box, whole, own).outside, `${seed}: ${changed}`).toEqual([]);
        else expect(firstDifference(whole, own)).toBeNull();
      }
    }
  });

  it.each([[LEVELS[0], 'normal'], [LEVELS[2], 'normal'], [LEVELS[4], 'large']] as const)('are the same in a part of a map: $0.side, $1', (level, size) => {
    expect(otherBlocks(patches(30, 54, 45, { size }), level)).toEqual([]);
  });

  it.each(STYLE_IDS)('have light in their windows at night: %s', style => {
    const scene = litScene(hexScene({ cols: 6, rows: 5, cells: Array<number>(30).fill(0), looks: ['villas'], style }));
    const { lights } = mapPainter(new Land(scene))(wholeBox(scene));
    expect(lights!.data.some(value => value > 0)).toBe(true);
  });
});
