import { describe, expect, it } from 'vitest';
import { centreOfCell } from './hex-layout.js';
import { UNSEEN, type TerrainLook } from './hex-map.js';
import type { TerrainTile } from './terrain-tile.js';
import { Land } from './tile-land.js';
import { lookOf } from './tile-look.js';
import { hash } from './tile-noise.js';
import { landPainter, piecesOf } from './tile-paint.js';
import { paramsOf } from './tile-params.js';
import { TILE_PARAMS, TILE_SIDE, type TileParams } from './tile-recipe.js';
import { hexScene, pictureSize, recipeOf, wholeBox } from './tile-scene.js';
import { TILE_SCALES, TILE_SET_IDS } from './tile-sets.js';
import { letterMap, seenAs, seenBut, type At, type Seen } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference, wholePicture } from './testing/picture-compare.js';

const SPILLING = TILE_PARAMS.spill.filter(spill => spill !== 'none');
const WAYS = SPILLING.flatMap(spill => TILE_PARAMS.splash.flatMap(splash => TILE_PARAMS.fringe.map(fringe => ({ spill, splash, fringe }))));
const SPILLS_BY_ITSELF = ['snow', 'beach', 'desert', 'barren', 'swamp'] as const;
const OTHERS: Readonly<Record<string, TerrainTile>> = { g: { kind: 'grass' }, f: { kind: 'forest' }, m: { kind: 'mountain' }, w: { kind: 'sea' }, r: { kind: 'road' }, d: { kind: 'desert', spill: 'none' } };
const [COLS, ROWS] = [9, 7];

const landOf = (rows: readonly string[], looks: Readonly<Record<string, TerrainLook>>, sight: Seen | null = null) => new Land(hexScene(seenAs(letterMap(rows, looks), sight)));
const withSnow = (rows: readonly string[], params: TileParams, sight: Seen | null = null) => landOf(rows, { s: { kind: 'snow', ...params }, ...OTHERS }, sight);
/** A map with snow in two cells of five, the others by turns of what is beside it. */
const madeUp = (seed: number, letters = Object.keys(OTHERS).join('')) => Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => (hash(c, r, seed) < 0.4 ? 's' : letters[Math.floor(hash(c >> 1, r >> 1, seed + 1) * letters.length)])).join(''));
const withCell = (rows: readonly string[], [col, row]: At, letter: string) => rows.map((line, r) => (r === row ? line.slice(0, col) + letter + line.slice(col + 1) : line));

interface Spot {
  readonly px: number;
  readonly py: number;
  readonly cell: number;
  readonly shows: string;
}

/** Every pixel of `land`, its cell and the letter in `looks` of what it shows. */
function spotsOf(land: Land, letters = `s${Object.keys(OTHERS).join('')}`): Spot[] {
  const { width, height } = pictureSize(land.scene);
  return Array.from({ length: width * height }, (_, at) => {
    const [px, py] = [at % width, Math.floor(at / width)];
    return { px, py, cell: land.cellAt(px, py), shows: letters[land.terrainAt(px, py)] };
  });
}

describe.each(WAYS)('land that spills $spill, with $splash splash and a $fringe fringe', params => {
  const maps = [3, 8].map(seed => madeUp(seed));

  it('keeps off water and the middle of the cells beside it, and ends in none of these with a straight cut', () => {
    for (const rows of maps) {
      const land = withSnow(rows, params);
      const spots = spotsOf(land);
      const { width } = pictureSize(land.scene);
      const least = spotsOf(withSnow(rows, { spill: 'slight' }));
      expect(spots.filter(({ shows }, at) => (shows === 'w') !== (least[at].shows === 'w'))).toEqual([]);
      [...rows.join('')].forEach((letter, cell) => {
        const { x, y } = centreOfCell(land.scene, cell);
        expect(spots[Math.floor(y * TILE_SIDE) * width + Math.floor(x * TILE_SIDE)].shows, `cell ${cell}`).toBe(letter);
      });
      const isFar = (cell: number) => cell >= 0 && !land.around(cell).kinds.includes(0);
      const cuts = spots.filter(({ shows, px, py }, at) => shows === 's' && ((px > 0 && isFar(spots[at - 1].cell)) || (px < width - 1 && isFar(spots[at + 1].cell)) || (py > 0 && isFar(spots[at - width].cell)) || isFar(spots[at + width]?.cell ?? -1)));
      expect(cuts).toEqual([]);
    }
  });

  it('is painted the same in pieces, and repainted wherever a cell changes it', () => {
    const [rows] = maps;
    const land = withSnow(rows, params);
    const picture = wholePicture(land);
    expect(differingPieces(landPainter(withSnow(rows, params)), piecesOf(wholeBox(land.scene), () => 40 * 60), picture)).toEqual([]);
    for (const [at, letter] of [[[4, 3], 's'], [[2, 5], 'g'], [[6, 1], 'f']] as const) {
      const after = withSnow(withCell(rows, at, rows[at[1]][at[0]] === letter ? 'd' : letter), params);
      expect(differencesOutside(changedBetween(land, after)!, picture, wholePicture(after)).outside).toEqual([]);
    }
  });

  it('gives nothing away of a cell never seen', () => {
    const hidden: At[] = [[3, 3], [6, 2]];
    const [here, there] = ['s', 'g'].map(letter => wholePicture(withSnow(hidden.reduce((rows, at) => withCell(rows, at, letter), maps[0]), params, seenBut(maps[0], ...hidden))));
    expect(firstDifference(here, there)).toBeNull();
  });
});

describe('spill', () => {
  const WIDE = 24;
  const halves = (below: string) => Array.from({ length: 6 }, (_, r) => (r < 3 ? 's' : below).repeat(WIDE));
  /** The part of the first row of `below`, under a field of snow, that shows snow. */
  const covered = (params: TileParams, below = 'g') => {
    const row = spotsOf(withSnow(halves(below), params)).filter(({ cell }) => cell >= 3 * WIDE && cell < 4 * WIDE);
    return row.filter(({ shows }) => shows === 's').length / row.length;
  };

  it.each(TILE_PARAMS.fringe)('covers more of the cells beside it by its word, and less the more it splashes: %s', fringe => {
    const [none, slight, wide, far] = TILE_PARAMS.spill.map(spill => covered({ spill, splash: 'none', fringe }));
    [[none, 0.11], [slight, 0.17], [wide, 0.3], [far, 0.42]].forEach(([part, about]) => expect(Math.abs(part - about), `${part} for ${about}`).toBeLessThan(0.04));
    const [, some, much] = TILE_PARAMS.splash.map(splash => covered({ spill: 'far', splash, fringe }));
    expect(some).toBeLessThan(far);
    expect(much).toBeLessThan(some);
    expect(much).toBeGreaterThan(none * 2);
  });

  it('breaks off into pieces of its own where it splashes', () => {
    const piecesWith = (splash: TileParams['splash'], fringe: TileParams['fringe']) => {
      const land = withSnow(halves('g'), { spill: 'far', splash, fringe });
      const { width } = pictureSize(land.scene);
      const isSnow = spotsOf(land).map(({ shows }) => shows === 's');
      let pieces = 0;
      for (let from = isSnow.indexOf(true); from >= 0; from = isSnow.indexOf(true)) {
        pieces++;
        const open = [from];
        for (let at = open.pop(); at !== undefined; at = open.pop()) {
          if (!isSnow[at]) continue;
          isSnow[at] = false;
          open.push(at - width, at + width, ...(at % width > 0 ? [at - 1] : []), ...(at % width < width - 1 ? [at + 1] : []));
        }
      }
      return pieces;
    };
    for (const fringe of TILE_PARAMS.fringe) {
      const [none, , much] = TILE_PARAMS.splash.map(splash => piecesWith(splash, fringe));
      expect(much, fringe).toBeGreaterThan(none);
    }
  });

  it('is what the look has without the word, and without it the other two change nothing', () => {
    const rows = madeUp(5);
    const own = wholePicture(withSnow(rows, {}));
    expect(firstDifference(own, wholePicture(withSnow(rows, { spill: 'none' })))).not.toBeNull();
    const grass = (params: TileParams) => wholePicture(landOf(rows, { s: { kind: 'grass', ...params }, ...OTHERS, g: { kind: 'farmland' } }));
    expect(firstDifference(grass({ splash: 'much', fringe: 'round' }), grass({}))).toBeNull();
  });

  it('lies over land that is higher, and over what is lower and spills too', () => {
    for (const other of ['f', 'm']) expect(covered({ spill: 'wide' }, other), other).toBeGreaterThan(2 * covered({ spill: 'none' }, other));
    const rows = Array.from({ length: 8 }, (_, r) => (r < 4 ? 's' : 'b').repeat(12));
    const both = (snow: TileParams, beach: TileParams) => spotsOf(landOf(rows, { s: { kind: 'snow', ...snow }, b: { kind: 'beach', ...beach } }), 'sb').filter(({ shows }) => shows === 's').length;
    expect(both({ spill: 'wide' }, { spill: 'far' })).toBe(both({ spill: 'wide' }, { spill: 'none' }));
    expect(both({ spill: 'none' }, { spill: 'wide' })).toBeLessThan(both({ spill: 'none' }, { spill: 'none' }));
  });

  it.each(TILE_SCALES)('is what loose land has in every style on a map of a %s', scale => {
    for (const set of TILE_SET_IDS) for (const kind of SPILLS_BY_ITSELF) expect(paramsOf(recipeOf(kind, { set, scale })).spill, `${kind} of ${set}`).not.toBe('none');
  });

  it('is painted the same in pieces beside water with straight edges', () => {
    const looks = { s: { kind: 'snow' }, g: { kind: 'grass' }, x: { kind: 'sea', edge: 'straight' }, w: { kind: 'sea' }, d: { kind: 'desert' }, r: { kind: 'road' } } as const;
    for (let seed = 1; seed <= 6; seed++) {
      const rows = madeUp(seed, 'gxwdr');
      const [land, least] = [landOf(rows, looks), landOf(rows, { ...looks, s: { kind: 'snow', spill: 'slight' }, d: { kind: 'desert', spill: 'slight' } })];
      const picture = wholePicture(land);
      expect(differingPieces(landPainter(landOf(rows, looks)), piecesOf(wholeBox(land.scene), () => 40 * 60), picture), `map ${seed}`).toEqual([]);
      const [far, slight] = [land, least].map(of => spotsOf(of, 'sgxwdr').map(({ shows }) => ('xw'.includes(shows) ? shows : '.')).join(''));
      expect(far, `map ${seed}`).toBe(slight);
    }
  });

  it('casts the shadow of what lies higher on what is spilled below it', () => {
    const rows = Array.from({ length: 6 }, (_, r) => 'sdg'.repeat(4).slice(r % 3) + 'sdg'.repeat(4).slice(0, r % 3));
    const land = landOf(rows, { s: { kind: 'snow' }, d: { kind: 'desert' }, g: { kind: 'grass' } });
    const { width } = pictureSize(land.scene);
    const spots = spotsOf(land, 'sdg');
    const under = spots.filter(({ shows, cell, px }, at) => shows === 'd' && land.scene.terrain[cell] === 2 && px > 0 && px < width - 1 && (spots[at - 1].shows === 's' || spots[at + 1].shows === 's'));
    expect(under.length).toBeGreaterThan(20);
    expect(under.filter(({ cell, px, py }) => land.borderAt(cell, px, py).lip === Infinity)).toEqual([]);
  });

  it('leaves a wall standing over it, with its shadow on what is spilled', () => {
    const land = landOf(['sss', 'xxx', 'sss'], { s: { kind: 'snow' }, x: { kind: 'wall' } });
    const { width } = pictureSize(land.scene);
    const spots = spotsOf(land, 'sx');
    const beside = spots.filter(({ shows, cell }, at) => shows === 's' && !land.around(cell).isPlain && [at - width, at + width].some(next => spots[next]?.shows === 'x'));
    expect(beside.length).toBeGreaterThan(0);
    expect(beside.filter(({ cell, px, py }) => land.borderAt(cell, px, py).lip === Infinity)).toEqual([]);
  });

  it('leaves the edge of the land along the water as it is', () => {
    const rows = Array.from({ length: 6 }, (_, r) => (r < 3 ? 's' : 'w').repeat(12));
    expect(firstDifference(wholePicture(withSnow(rows, { spill: 'far', splash: 'much' })), wholePicture(withSnow(rows, { spill: 'none' })))).toBeNull();
  });

  it.each(['narrow', 'wide'] as const)('drifts over the edges of a road and never over its middle: %s', width => {
    const rows = ['s', 'r', 's'].map(letter => letter.repeat(12));
    const roadIn = (params: TileParams, side: number) => {
      const map = letterMap(rows, { s: { kind: 'snow', ...params }, r: { kind: 'road', width } });
      const land = new Land({ ...hexScene(map), side, looks: map.looks.map(look => lookOf(recipeOf(look), side)) });
      const spots = spotsOf(land, 'sr').filter(({ shows }) => shows === 'r');
      return { pixels: spots.length, columns: new Set(spots.map(({ px }) => px)).size };
    };
    for (const side of [TILE_SIDE, 8, 4]) {
      const bare = roadIn({ spill: 'none' }, side);
      for (const way of WAYS) {
        const { pixels, columns } = roadIn(way, side);
        expect(columns, `${side}: ${JSON.stringify(way)}`).toBe(bare.columns);
        expect(pixels, `${side}: ${JSON.stringify(way)}`).toBeLessThanOrEqual(bare.pixels - (side === TILE_SIDE ? 1 : 0));
      }
    }
  });

  it.each([{ kind: 'river' }, { kind: 'wall' }, { kind: 'sea', edge: 'straight' }] as const)('covers nothing of $kind', look => {
    const rows = ['s', 'x', 's'].map(letter => letter.repeat(12));
    const shown = (params: TileParams) => spotsOf(landOf(rows, { s: { kind: 'snow', ...params }, x: look }), 'sx').map(({ shows }) => shows).join('');
    expect(shown({ spill: 'far', splash: 'none' })).toBe(shown({ spill: 'none' }));
  });

  it('is part of what makes land one piece', () => {
    const lands = ({ scene: { land } }: Land) => new Set([...land].filter(of => of !== UNSEEN)).size;
    expect(lands(landOf(['ab'], { a: { kind: 'snow' }, b: { kind: 'snow', density: 'dense' } }))).toBe(1);
    for (const other of [{ spill: 'none' }, { splash: 'none' }, { fringe: 'round' }] as const) expect(lands(landOf(['ab'], { a: { kind: 'snow' }, b: { kind: 'snow', ...other } }))).toBe(2);
  });
});
