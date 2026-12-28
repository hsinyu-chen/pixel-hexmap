import { describe, expect, it } from 'vitest';
import { SIDES, centerAt, pastSide } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { Look } from './looks.js';
import { Bands } from './tile-bands.js';
import { Land } from './tile-land.js';
import { lookOf } from './tile-look.js';
import { landPainter, piecesOf } from './tile-paint.js';
import { CELL_SIDE } from './tile-recipe.js';
import { hexScene, pictureSize, recipeOf, wholeBox } from './hex-scene.js';
import { BUILT_IN_LOOKS } from './testing/built-in-looks.js';
import { letterMap, seenAs, seenBut, type At, type Seen } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, wholePicture } from './testing/picture-compare.js';

const STRAIGHT = { edge: 'straight' } as const;
const bare = (base: string, height: number, liquid = false) => ({ height, liquid, ground: { base, layers: [] }, props: [] });
const TILES: Readonly<Record<string, Look>> = { g: { kind: 'grass' }, f: { kind: 'forest' }, r: { ...bare('#918b80', 3), ...STRAIGHT }, w: { kind: 'river', ...STRAIGHT } };
/** The same with nothing standing on the ground: a picture of it changes no further off than the ground does. */
const BARE: typeof TILES = { g: bare('#5a8a3a', 5), f: bare('#2f5a2a', 6), r: { ...bare('#888888', 6), ...STRAIGHT }, w: { ...bare('#2f5fae', 1, true), ...STRAIGHT } };
const STRIP = { width: 6 };
/** A road and a track that run as strips, and a river that fills its cells. */
const STRIPS: typeof TILES = { ...BARE, r: { ...bare('#888888', 4), ...STRAIGHT, strip: STRIP }, w: bare('#2f5fae', 1, true), t: { ...bare('#b58d5c', 3), strip: { width: 5 } } };

const landOf = (rows: readonly string[], sight: Seen | null = null, tiles = TILES) => new Land(hexScene(seenAs(letterMap(rows, tiles), sight)));

/** The letter of the terrain of `tiles` each pixel shows, a line of the picture a string; `.` in the dark. */
function shown(land: Land, tiles = TILES): string[] {
  const ids = Object.keys(tiles);
  const { width, height } = pictureSize(land.scene);
  const letterAt = (x: number, y: number) => {
    const cell = land.cellAt(x, y);
    const own = land.scene.terrain[cell];
    if (own === UNSEEN) return '.';
    return ids[land.around(cell).isPlain ? own : land.borderAt(cell, x, y).terrain];
  };
  return Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => letterAt(x, y)).join(''));
}

/** The pixel at a point in cells. */
const pixelOf = ({ x, y }: { readonly x: number; readonly y: number }) => [Math.floor(x * CELL_SIDE), Math.floor(y * CELL_SIDE)] as const;
/** The columns of the picture, each a string. */
const turnedOver = (lines: readonly string[]) => [...lines[0]].map((_, x) => lines.map(line => line[x]).join(''));

/** What the picture shows `far` cells off the middle of a cell, all around it. */
function ringAround(lines: readonly string[], cell: At, far: number): string {
  const { x, y } = centerAt(...cell);
  return Array.from({ length: 24 }, (_, i) => pixelOf({ x: x + far * Math.cos(i * Math.PI / 12), y: y + far * Math.sin(i * Math.PI / 12) })).map(([px, py]) => lines[py][px]).join('');
}

/** Where two terrains meet, one that lies in a band among them, with neither pixel at its edge, each as `x,y`; two waters have no edge between them, nor have two strips that run into each other, and a cell with nothing but strips around it is all theirs. */
function withoutEdge(land: Land): string[] {
  const { width, height } = pictureSize(land.scene);
  const pixels = Array.from({ length: width * height }, (_, at) => {
    const [x, y] = [at % width, Math.floor(at / width)];
    const cell = land.cellAt(x, y);
    const own = land.scene.terrain[cell];
    if (own === UNSEEN || land.around(cell).isPlain) return { look: land.scene.looks[own], off: Infinity };
    const { kinds, bands } = land.around(cell);
    const { terrain, lip, inside } = land.borderAt(cell, x, y);
    const isFilled = bands.length === kinds.length && bands.every(({ look }) => look.isStrip);
    return { look: land.scene.looks[terrain], off: isFilled ? 0 : Math.min(lip, inside) };
  });
  const isBare = (a: number, b: number) => {
    const [one, other] = [pixels[a], pixels[b]];
    if (!one.look || !other?.look || one.look === other.look) return false;
    if (one.look.band?.isStrip && other.look.band?.isStrip) return false;
    return (one.look.band || other.look.band) && !(one.look.liquid && other.look.liquid) && Math.min(one.off, other.off) > 0.09;
  };
  return pixels.flatMap((_, at) => (((at + 1) % width > 0 && isBare(at, at + 1)) || isBare(at, at + width) ? [`${at % width},${Math.floor(at / width)}`] : []));
}

describe('a terrain with straight edges', () => {
  it('has the same bank where two of its cells beside each other lie on its first and its last side as where they lie further round', () => {
    const below = ['ggggg', 'ggggg', 'ggwwg', 'ggwgg', 'ggggg'];
    const [around, over] = [below, [...below].reverse()].map(rows => shown(landOf(rows, null, BARE), BARE));
    expect(over.reverse()).toEqual(around);
  });

  it('is only one that says so', () => {
    expect(BUILT_IN_LOOKS.filter(([, look]) => 'edge' in look)).toEqual([]);
  });

  it('runs as one even strip through a row of cells, from one edge of the map to the other', () => {
    const across = (edge: 'normal' | 'straight') => new Set(turnedOver(shown(landOf(['ggggg', 'rrrrr', 'ggggg'], null, { ...TILES, r: { ...bare('#918b80', 3), edge } }))));
    expect([...across('straight')]).toEqual([expect.stringMatching(/^g{26,}r{20}g{26,}$/)]);
    expect(across('normal').size).toBeGreaterThan(10);
  });

  it('fills all between two rows of its cells', () => {
    expect(new Set(turnedOver(shown(landOf(['ggggg', 'rrrrr', 'rrrrr', 'ggggg'])))).size).toBe(1);
  });

  it('curves where its cells turn, over the middle of each of them', () => {
    const lines = shown(landOf(['ggggggg', 'ggrrrgg', 'grgggrg', 'grgggrg', 'ggrrrgg', 'ggggggg']));
    const isRoad = (x: number, y: number) => lines[y]?.[x] === 'r';
    const middles: At[] = [[2, 1], [3, 1], [4, 1], [1, 2], [5, 2], [1, 3], [5, 3], [2, 4], [3, 4], [4, 4]];
    expect(middles.filter(cell => /[^r]/.test(ringAround(lines, cell, 0.1)))).toEqual([]);
    // Across the side between two cells it turns at, the strip keeps to the inside of the corner.
    const [a, b] = [centerAt(4, 1), centerAt(5, 2)];
    const across = Array.from({ length: 41 }, (_, i) => (i - 20) / 20).filter(off => isRoad(...pixelOf({ x: (a.x + b.x) / 2 + off * (b.y - a.y), y: (a.y + b.y) / 2 - off * (b.x - a.x) })));
    expect(-across[0] - across[across.length - 1]).toBeGreaterThan(0.1);
  });

  it('is round where one of its cells lies alone, on the land and in the water', () => {
    for (const [around, alone] of ['gr', 'wr', 'rw']) {
      const [between, row] = [around.repeat(5), around + alone + around + alone + around];
      const lines = shown(landOf([between, between, row, between, between]));
      expect(ringAround(lines, [1, 2], 0.39)).toBe(alone.repeat(24));
      expect(ringAround(lines, [1, 2], 0.48)).toBe(around.repeat(24));
    }
    expect(ringAround(shown(landOf(['ggggg', 'ggwrr', 'ggggg'])), [2, 1], 0.39)).toBe('w'.repeat(24));
  });

  it('ends round inside its last cell, but goes on whole up to the dark', () => {
    const rows = ['ggggg', 'rrrgg', 'ggggg'];
    const middle = pixelOf(centerAt(2, 1))[1];
    const lengths = (sight: Seen | null) => [middle - 9, middle].map(y => shown(landOf(rows, sight))[y].lastIndexOf('r'));
    const [side, tip] = lengths(null);
    expect(tip - side).toBeGreaterThan(2);
    const border = Math.floor((centerAt(2, 1).x + 0.5) * CELL_SIDE);
    expect(tip).toBeLessThan(border);
    expect(Math.min(...lengths(seenBut(rows, [3, 1])))).toBe(border - 1);
  });

  it('goes straight on into the dark, several cells wide too', () => {
    const down = Array.from({ length: 5 }, () => 'ggrgg');
    const lines = shown(landOf(down, seenBut(down, [1, 4], [2, 4], [3, 4])));
    const last = pixelOf(centerAt(2, 3))[1];
    expect(new Set(lines.slice(last - 30, last + 8)).size).toBe(1);

    const wide = ['ggggg', 'rrrrr', 'rrrrr', 'ggggg'];
    const [top, bottom] = [1, 2].map(row => pixelOf(centerAt(3, row))[1]);
    expect(shown(landOf(wide, seenBut(wide, [4, 1], [4, 2]))).slice(top - 9, bottom + 9).filter(line => !/^r+\.+g*$/.test(line))).toEqual([]);
  });

  it('meets another one beside it with nothing of the land around them between', () => {
    const lines = shown(landOf(Array.from({ length: 6 }, () => 'ggrwgg')));
    expect(lines.filter(line => !/^g+r+w+g+$/.test(line))).toEqual([]);
  });

  it('has an even bank against another one along it, wherever the land around them is', () => {
    const land = landOf(['rrrrr', 'rrrrr', 'wwwww', 'ggggg']);
    const [from, to] = [1, 2].map(row => pixelOf(centerAt(2, row))[1]);
    const bankAt = (x: number) => Array.from({ length: to - from }, (_, i) => {
      const cell = land.cellAt(x, from + i);
      const { lip, inside } = land.borderAt(cell, x, from + i);
      return `${lip < 0.16 ? 'bank' : ''}${inside < 0.09 ? 'rim' : ''}`;
    }).join();
    expect(new Set(Array.from({ length: 48 }, (_, i) => bankAt(36 + i))).size).toBe(1);
  });

  it('goes on under two in a row with one cell of it between them', () => {
    const across = ['ggrgrgg', 'ggrgrgg', 'wwrwrww', 'ggrgrgg', 'ggrgrgg'];
    for (const lines of [shown(landOf(['ggwgg', 'rrrrr', 'ggwgg', 'rrrrr', 'ggwgg'])), turnedOver(shown(landOf(across)))]) {
      const widths = lines.map(line => line.split('w').length - 1).filter(width => width > 0);
      expect(Math.min(...widths)).toBeGreaterThan(18);
    }
  });

  it('runs on between others along both of its sides', () => {
    const lines = shown(landOf(['ggggg', 'rrrrr', 'wwwww', 'rrrrr', 'wwwww', 'ggggg']));
    expect(new Set(turnedOver(lines)).size).toBe(1);
    expect(turnedOver(lines)[0]).toMatch(/^g+r{18,}w{18,}r{18,}w{18,}g+$/);
  });

  it('comes up to one across its end with all of its width', () => {
    const lines = shown(landOf(['ggggwg', 'rrrrwg', 'ggggwg']));
    expect(lines.filter(line => /^r+w+g+$/.test(line)).length).toBe(20);
  });

  it('has no bank against other water', () => {
    const land = landOf(['sssss', 'wwwww', 'sssss'], null, { ...TILES, s: { kind: 'sea' } });
    const [x] = pixelOf(centerAt(2, 1));
    const lips = Array.from({ length: pictureSize(land.scene).height }, (_, y) => land.borderAt(land.cellAt(x, y), x, y).lip);
    expect(Math.min(...lips)).toBe(Infinity);
  });

  it('goes under one that parts it, hardly wider beside it', () => {
    const lines = shown(landOf(['ggwgg', 'ggwgg', 'rrrrr', 'ggwgg', 'ggwgg']));
    const isRoadLine = (line: string) => /^r+$/.test(line);
    expect(lines.filter(isRoadLine).length).toBeGreaterThan(18);
    const widths = lines.filter(line => !isRoadLine(line)).map(line => line.split('w').length - 1);
    expect(Math.min(...widths)).toBeGreaterThan(18);
    expect(widths.filter(width => width > 20).length).toBeLessThan(10);
    expect(Math.max(...widths)).toBeLessThan(30);
  });

  it('has its bank only along its border', () => {
    const lipsOf = (rows: readonly string[]) => {
      const land = landOf(rows);
      const [x, y] = pixelOf(centerAt(2, 1));
      return [y - 9, y, y + 5].map(py => land.borderAt(land.cellAt(x, py), x, py).lip);
    };
    const [top, middle] = lipsOf(['ggggg', 'wwwww', 'ggggg']);
    expect(top).toBeLessThan(0.1);
    expect(middle).toBeGreaterThan(0.35);
    const [shore, ...off] = lipsOf(['ggggg', 'wwwww', 'wwwww']);
    expect(shore).toBeLessThan(0.1);
    expect(Math.min(...off)).toBeGreaterThan(0.35);
  });
});

describe('a strip', () => {
  const stripsOf = (rows: readonly string[], sight: Seen | null = null) => landOf(rows, sight, STRIPS);
  const drawn = (rows: readonly string[], sight: Seen | null = null) => shown(stripsOf(rows, sight), STRIPS);

  it('keeps its width along the edges of the map, the land beside it on both sides', () => {
    const lines = drawn(['rrrrrrr', ...Array(5).fill('rgggggr'), 'rrrrrrr']);
    const across = (x: number, y: number, dx: number, dy: number) => [-0.45, 0, 0.45].map(far => {
      const [px, py] = pixelOf({ x: x + far * dx, y: y + far * dy });
      return lines[py][px];
    }).join('');
    for (const along of [2, 3, 4]) {
      const { x, y } = centerAt(along, along);
      expect([centerAt(along, 0), centerAt(along, 6)].map(cell => across(x, cell.y, 0, 1))).toEqual(['grg', 'grg']);
      // The rows stand a half cell to and fro, and the road goes down between.
      expect([0, 6].map(col => across((centerAt(col, 2).x + centerAt(col, 3).x) / 2, y, 1, 0))).toEqual(['grg', 'grg']);
    }
    const inner = [lines[0], lines[lines.length - 1]].map(line => line.slice(2 * CELL_SIDE, 5 * CELL_SIDE));
    expect(new Set(inner.join(''))).toEqual(new Set('g'));
  });

  it('has the land beside it past the edge of the map too, where none on the map reaches', () => {
    const lines = drawn(['gtttttt', 'tgggggg', 'ggggggg']);
    const corner = lines.slice(0, 6).map(line => line.slice(0, 6)).join('');
    expect(new Set(corner)).toEqual(new Set('g'));
  });

  it('goes on into the dark along the edge of the map, not over it', () => {
    const rows = ['rrrrrr', 'gggggg', 'gggggg'];
    const seen = drawn(rows, seenBut(rows, [4, 0], [5, 0], [4, 1], [5, 1], [4, 2], [5, 2]));
    expect(seen[0]).toMatch(/^g+\.+$/);
    const [, middle] = pixelOf(centerAt(3, 0));
    expect(seen[middle]).toMatch(/^r+\.+$/);
  });

  it('ends at another one beside it that is no further round than the way over the edge of the map', () => {
    const lines = drawn(['gtttgg', 'rggggg', 'rggggg', 'gggggg']);
    expect(lines[0].slice(0, 2 * CELL_SIDE)).toMatch(/^g+$/);
    expect(withoutEdge(stripsOf(['gtttgg', 'rggggg', 'rggggg', 'gggggg']))).toEqual([]);
  });

  it('is drawn where no land at all was seen, the same whichever part comes first', () => {
    for (const rows of [['wrt'], ['grt'], ['ttg', 'rtg', 'rrg']]) {
      const sight = rows.length > 1 ? seenBut(rows, [2, 0], [2, 1], [2, 2]) : null;
      const whole = drawn(rows, sight);
      const land = stripsOf(rows, sight);
      const last = (line: number) => whole[line].length - 1;
      expect(whole.map((line, y) => ({ line, y })).reverse().filter(({ line, y }) => {
        const cell = land.cellAt(last(y), y);
        return line.at(-1) !== '.' && !land.around(cell).isPlain && Object.keys(STRIPS)[land.borderAt(cell, last(y), y).terrain] !== line.at(-1);
      })).toEqual([]);
    }
  });

  it('goes on over the edge of the map where it ends there', () => {
    const across = drawn(['ggggg', 'rrrrr', 'ggggg']);
    const [, middle] = pixelOf(centerAt(2, 1));
    expect([across[middle][0], across[middle].at(-1)]).toEqual(['r', 'r']);
    const down = drawn(['ggrgg', 'ggrgg', 'ggrgg', 'ggrgg']);
    expect([down[0], down[down.length - 1]].map(line => /^g+r{10,20}g+$/.test(line))).toEqual([true, true]);
  });

  it('goes on over the edge of the map in a block, without a gap', () => {
    const lines = drawn(['grrrrrrg', 'grrrrrrg', 'grrrrrrg', 'gggggggg', 'gggggggg']);
    expect(lines[0]).toMatch(/^g+r{72,}g+$/);
  });

  it.each([2, 4])('goes on over the edge of the map in a block beside the dark, without a gap: from row %i', from => {
    const rows = Array.from({ length: 6 }, () => 'rrggg');
    const cells = rows.flatMap((row, r) => (r < from ? [] : [...row].map((_, c): At => [c, r])));
    const lines = drawn(rows, seenBut(rows, ...cells)).map(line => line.slice(0, CELL_SIDE));
    expect(new Set(lines.join(''))).toEqual(new Set('r.'));
  });
  const count = (line: string, letter: string) => line.split(letter).length - 1;

  it('has the width it says, an even one where its edges are straight', () => {
    expect([...new Set(turnedOver(drawn(['ggggg', 'rrrrr', 'ggggg'])))]).toEqual([expect.stringMatching(/^g+r{14}g+$/)]);
    const track = turnedOver(drawn(['ggggg', 'ttttt', 'ggggg']));
    expect(new Set(track).size).toBeGreaterThan(10);
    const widths = track.map(line => count(line, 't'));
    expect(Math.min(...widths)).toBeGreaterThan(7);
    expect(Math.max(...widths)).toBeLessThan(18);
  });

  it.each(['narrow', 'normal', 'wide'] as const)('runs straight down the map where its edges are straight, as much as across it: %s', width => {
    const tiles = { g: STRIPS['g'], r: { ...recipeOf({ kind: 'road', edge: 'straight' }), width } };
    const rows = ['ggggg', ...Array<string>(6).fill('ggrgg'), 'ggggg'];
    const lines = shown(landOf(rows, null, tiles), tiles).slice(2 * CELL_SIDE, -2 * CELL_SIDE);
    expect(new Set(lines).size).toBe(1);
    expect(lines[0]).toMatch(/^g+r+g+$/);
  });

  it('shows at the middle of its cells, whichever way it turns there', () => {
    const rows = ['ggggggggg', 'ggtttgggg', 'gtggtgtgg', 'gtgggtgtg', 'ggtggggtg', 'gtggttttg', 'ggggggggg'];
    const lines = drawn(rows);
    const cells = rows.flatMap((row, r) => [...row].flatMap((letter, c): At[] => (letter === 't' ? [[c, r]] : [])));
    expect(cells.length).toBeGreaterThan(15);
    expect(cells.filter(cell => /[^t]/.test(ringAround(lines, cell, 0.04)))).toEqual([]);
  });

  it('keeps its width up to where it parts', () => {
    const lines = drawn(['ggggggg', 'gggrggg', 'gggrggg', 'rrrrrrr', 'ggggggg']);
    const [x, y] = pixelOf(centerAt(3, 3));
    const under = (off: number) => count(lines.map(line => line[x + off]).slice(y - 6, y + 9).join(''), 'r');
    expect([-60, -40, 40, 60].map(under)).toEqual([13, 13, 13, 13]);
    // Below the parting nothing of it is left past half its width.
    expect(lines[y + 9]).toMatch(/^g+$/);
  });

  it('leaves the land between two of them side by side, and none between one that ends at another', () => {
    const beside = turnedOver(drawn(['ggggg', 'rrrrr', 'ttttt', 'ggggg']));
    expect(beside.filter(line => !/^g+r+g+t+g+$/.test(line))).toEqual([]);
    const [, y] = pixelOf(centerAt(0, 2));
    expect(drawn(['gggrg', 'gggrg', 'tttrg', 'gggrg', 'gggrg'])[y]).toMatch(/^t+r+g+$/);
    expect(drawn(['ggggggg', 'ggggggg', 'tttrrrr', 'ggggggg', 'ggggggg'])[y]).toMatch(/^t+r+$/);
  });

  it('has the same land from both of two side by side, whatever lies past each', () => {
    const land = stripsOf(['ggggg', 'ggggg', 'rrrrr', 'ttttt', 'wwwww', 'wwwww']);
    const { width, height } = pictureSize(land.scene);
    const columns = turnedOver(shown(land, STRIPS));
    expect(columns.filter(line => !/^g+r+g+w+t+w+$/.test(line))).toEqual([]);
    const borderAt = (x: number, y: number) => ({ ...land.borderAt(land.cellAt(x, y), x, y) });
    const outlined = Array.from({ length: width }, (_, x) => columns[x].indexOf('gw', height / 3) + 1).filter((y, x) => Math.min(borderAt(x, y).lip, borderAt(x, y - 1).inside) < 0.1);
    expect(outlined).toHaveLength(width);
    // Past the track nothing was seen.
    const besideDark = turnedOver(drawn(['ggggg', 'rrrrr', 'ttttt', 'ggggg'], new Set(Array(15).keys()))).slice(CELL_SIDE / 2, -CELL_SIDE / 2);
    expect(besideDark.filter(line => !/^g+r+g+t+g*\.+$/.test(line))).toEqual([]);
  });

  it.each([[1, 2, 'gap'], [2, 1, 'gap'], [2, 2, 'none'], [2, 3, 'none'], [3, 3, 'none']] as const)('has the same land from both of two side by side, %i cells wide and %i: %s', (road, track, between) => {
    const land = stripsOf(['ggggg', 'ggggg', ...Array(road).fill('rrrrr'), ...Array(track).fill('ttttt'), 'wwwww', 'wwwww']);
    // At the sides of the map, where no land is near, the gap runs out.
    const columns = turnedOver(shown(land, STRIPS)).slice(CELL_SIDE / 2, -CELL_SIDE / 2);
    expect(columns.filter(line => !(between === 'gap' ? /^g+r+[gw]+t+w+$/ : /^g+r+t+w+$/).test(line))).toEqual([]);
    expect(withoutEdge(land)).toEqual([]);
  });

  it('finds its borders among as many kinds of land as there are up to two cells away', () => {
    const above = ['abcde', 'fhijk'];
    const below = ['lmnop', 'lmnop'];
    const lands = Object.fromEntries([...above.join(''), ...below[0]].map((id, i) => [id, bare(`#${(0x203040 + i * 0x0d0905).toString(16)}`, 5 + i % 3)]));
    const land = landOf([...above, 'rrrrr', 'ttttt', ...below], null, { ...STRIPS, ...lands });
    expect(Math.max(...Array.from({ length: 30 }, (_, cell) => land.around(cell).kinds.length))).toBeGreaterThan(10);
    const { width, height } = pictureSize(land.scene);
    const spots = Array.from({ length: width * height }, (_, at) => land.borderAt(land.cellAt(at % width, Math.floor(at / width)), at % width, Math.floor(at / width)).lip);
    expect(spots.filter(Number.isNaN)).toEqual([]);
  });

  it('shows nothing past the one it ends at', () => {
    for (const col of [3, 4, 5]) {
      const lines = drawn(['ggggggggg', ...Array.from({ length: 3 }, () => `${'g'.repeat(col)}t${'g'.repeat(8 - col)}`), 'rrrrrrrrr', 'ggggggggg', 'ggggggggg']);
      const [, y] = pixelOf(centerAt(0, 4));
      expect(lines.slice(y).filter(line => line.includes('t'))).toEqual([]);
    }
  });

  it('is a bridge where water lies on both sides of it, and has a bank where it runs along the water', () => {
    /** On each side of a cell of a road, whether any of the water nearest to it is under a bridge; left out where there is none. */
    const waterBeside = (rows: readonly string[], col: number, row: number) => {
      const land = stripsOf(rows);
      const [middle, y] = pixelOf(centerAt(col, row));
      return [-1, 1].flatMap(way => {
        const nearest = Array.from({ length: CELL_SIDE / 2 }, (_, i) => middle - CELL_SIDE / 4 + i).flatMap(x => {
          const at = Array.from({ length: 24 }, (_, i) => y + way * i).find(py => STRIPS[Object.keys(STRIPS)[land.borderAt(land.cellAt(x, py), x, py).terrain]] === STRIPS['w']);
          return at === undefined ? [] : [land.borderAt(land.cellAt(x, at), x, at).isUnderBridge];
        });
        return nearest.length > 0 ? [nearest.includes(true)] : [];
      });
    };
    expect(waterBeside(['ggwgg', 'ggwgg', 'rrrrr', 'ggwgg', 'ggwgg'], 2, 2)).toEqual([true, true]);
    expect(waterBeside(['ggggg', 'ggggg', 'rrrrr', 'wwwww', 'wwwww'], 2, 2)).toEqual([false]);
  });

  it('is no bridge where a canal parts it', () => {
    const land = landOf(['ggwgg', 'ggwgg', 'rrwrr', 'ggwgg', 'ggwgg'], null, { ...STRIPS, w: BARE['w'] });
    const { width, height } = pictureSize(land.scene);
    const isUnderBridge = (at: number) => land.borderAt(land.cellAt(at % width, Math.floor(at / width)), at % width, Math.floor(at / width)).isUnderBridge;
    const { x, y } = centerAt(2, 2);
    expect(shown(land, STRIPS)[pixelOf({ x, y })[1]]).toMatch(/^r+w+r+$/);
    expect(Array.from({ length: width * height }, (_, at) => at).filter(at => land.around(land.cellAt(at % width, Math.floor(at / width))).kinds.length > 1 && isUnderBridge(at))).toEqual([]);
  });

  it('has its line along its middle, in even dashes from cell to cell, and none where it parts', () => {
    const lined = { ...STRIPS, r: { ...bare('#888888', 4), ...STRAIGHT, strip: { ...STRIP, line: '#ffffff' } } };
    const lineOf = (rows: readonly string[], row: number) => {
      const land = landOf(rows, null, lined);
      const [, y] = pixelOf(centerAt(0, row));
      const { width } = pictureSize(land.scene);
      return [-3, -1, 0, 3].map(off => Array.from({ length: width }, (_, x) => (land.borderAt(land.cellAt(x, y + off), x, y + off).onLine ? '-' : ' ')).join(''));
    };
    const [above, upper, lower, below] = lineOf(['ggggggg', 'rrrrrrr', 'ggggggg'], 1);
    expect(above + below).not.toContain('-');
    expect(upper).toBe(lower);
    expect(upper.trim()).toMatch(/^(-{5,7} {5,7})+-{5,7}$/);
    const [, parting] = lineOf(['ggggggg', 'gggrggg', 'gggrggg', 'rrrrrrr', 'ggggggg'], 3);
    const [x] = pixelOf(centerAt(3, 3));
    expect(parting.slice(x - 10, x + 10)).not.toContain('-');
    expect(stripsOf(['ggggg', 'rrrrr', 'ggggg']).scene.looks.every(look => !look.band?.line)).toBe(true);
  });

  /** For each line of the picture at `side` pixels a cell, the parts of it that are on a line along a road of four lanes, as `[first, last]`. */
  function linesOn(rows: readonly string[], side: number): (readonly [number, number])[][] {
    const lined = { ...STRIPS, r: { ...bare('#888888', 4), ...STRAIGHT, strip: { width: 7, line: '#ffffff' } } };
    const map = hexScene(letterMap(rows, lined));
    const land = new Land({ ...map, side, looks: Object.values(lined).map(tile => lookOf(recipeOf(tile), side)) });
    const { width, height } = pictureSize(land.scene);
    return Array.from({ length: height }, (_, y) => {
      const on = Array.from({ length: width }, (__, x) => x).filter(x => {
        const cell = land.cellAt(x, y);
        return cell >= 0 && !land.around(cell).isPlain && land.borderAt(cell, x, y).onLine;
      });
      return on.filter(x => !on.includes(x - 1)).map(first => [first, on.find(x => x >= first && !on.includes(x + 1))!] as const);
    });
  }

  it.each([24, 12])('has an unbroken line and a broken one on either side of it where it has four lanes, with %i pixels a cell', side => {
    const across = linesOn(['ggggggg', 'rrrrrrr', 'ggggggg'], side).filter(parts => parts.length > 0);
    const dashed = [...across.slice(0, 1), ...across.slice(-1)];
    expect(across.slice(1, -1).map(parts => parts.length)).toEqual(Array(side / 12).fill(1));
    expect(dashed.map(parts => parts.length > 10 && parts.every(([first, last]) => last - first + 1 <= side / 3))).toEqual([true, true]);
  });

  it.each([24, 12])('draws the middle one of them as one line where it is slanted, as wide in every row, with %i pixels a cell', side => {
    const rows = ['ggggrgg', 'gggrggg', 'gggrggg', 'ggrgggg', 'ggrgggg', 'grggggg', 'grggggg'];
    const [top, foot] = [centerAt(4, 0), centerAt(1, 6)];
    const middles = linesOn(rows, side).map((parts, y) => {
      const x = top.x + (foot.x - top.x) * ((y + 0.5) / side - top.y) / (foot.y - top.y);
      return parts.filter(([first, last]) => first / side <= x + 1 / 24 && (last + 1) / side >= x - 1 / 24);
    }).slice(side, -side);
    expect(middles.length).toBeGreaterThan(4 * side);
    expect(middles.filter(parts => parts.length !== 1 || parts[0][1] - parts[0][0] + 1 !== side / 12)).toEqual([]);
    const firsts = middles.map(([[first]]) => first);
    expect(firsts.slice(1).filter((first, i) => first > firsts[i] || first < firsts[i] - 1)).toEqual([]);
  });

  it('has no line on a cell by itself, however wide it is', () => {
    expect(linesOn(['ggggg', 'ggrgg', 'ggggg'], 24).flat()).toEqual([]);
  });

  it.each([2, 3, 4, 6])('shows none of its outline within three of its cells that meet, %i tenths of a cell wide', width => {
    const land = landOf(['ggggg', 'grrgg', 'ggrgg', 'ggggg'], null, { ...STRIPS, r: { ...bare('#888888', 4), ...STRAIGHT, strip: { width } } });
    const cells = [centerAt(1, 1), centerAt(2, 1), centerAt(2, 2)];
    const [x, y] = pixelOf({ x: cells.reduce((sum, cell) => sum + cell.x / 3, 0), y: cells.reduce((sum, cell) => sum + cell.y / 3, 0) });
    expect(land.borderAt(land.cellAt(x, y), x, y).inside).toBeGreaterThan(width / 20 - 0.03);
  });
});

/** Numbers from 0 to 1 that are the same each time. */
function numbersFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
}

const SIZE = 8;

/** A map of a road and a river that wander over grass with a wood here and there, or of cells thrown together, and what of it was seen. */
function madeUp(seed: number, tiles: typeof TILES, ways: readonly string[]): { readonly rows: readonly string[]; readonly sight: Seen | null; readonly next: () => number } {
  const next = numbersFrom(seed);
  const below = (count: number) => Math.floor(next() * count);
  const isNoise = seed % 3 === 0;
  const ids = Object.keys(tiles);
  const cells = Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => (isNoise ? ids[below(ids.length)] : next() < 0.9 ? 'g' : 'f')));
  for (const letter of isNoise ? [] : ways) {
    let [col, row] = [below(SIZE), below(SIZE)];
    for (let step = 0; step < 14; step++) {
      cells[row][col] = letter;
      const [c, r] = pastSide(col, row, next() < 0.7 ? (step % 7 < 4 ? 0 : 1) : below(SIDES.length));
      if (c >= 0 && r >= 0 && c < SIZE && r < SIZE) [col, row] = [c, r];
    }
  }
  const sight = seed % 2 === 0 ? new Set([...Array(SIZE * SIZE).keys()].filter(() => next() < 0.75)) : null;
  return { rows: cells.map(row => row.join('')), sight, next };
}

/** `rows` with another letter at the cell with a row-major index. */
const withCell = (rows: readonly string[], at: number, letter: string) => rows.map((row, r) => (r === Math.floor(at / SIZE) ? row.slice(0, at % SIZE) + letter + row.slice(at % SIZE + 1) : row));

describe('a cell that changes a band further along', () => {
  const NORTH = ['ggggwwgwwgggg', 'ggggwgwgrgggg', 'gggggrwgrgggg', 'ggggrwwgrgggg', 'gggggwwrwgggg', 'ggggwrrwggggg', 'ggggrgwwrgggg', 'ggggwwrrrgggg', 'gggggrgrwgggg'];
  const EAST = ['ggggg', 'ggggg', 'gggggrgwrgrgr', 'ggggggrwwrwwg', 'ggggggrwwwgww', 'gggggwrrwrrgw', 'gggggwgwwrgwg', 'ggggg'].map(row => row.padEnd(13, 'g'));

  it.each([['above', NORTH, 6, 'r'], ['to its east', EAST, 5, 'w']] as const)('has all of it painted again %s', (_, rows, changed, letter) => {
    const after = landOf(rows.map((row, r) => (r === changed ? `${row.slice(0, 6)}${letter}${row.slice(7)}` : row)), null, BARE);
    const before = landOf(rows, null, BARE);
    expect(differencesOutside(changedBetween(before, after)!, wholePicture(before), wholePicture(after)).outside).toEqual([]);
  });
});

describe.each([['straight edges', TILES, BARE, ['r', 'w', 'r']], ['strips', STRIPS, STRIPS, ['w', 'r', 't']]] as const)('any map with %s', (_name, tiles, bareTiles, ways) => {
  const isBand = (letter: string) => lookOf(recipeOf(tiles[letter]), CELL_SIDE).band !== null;
  const ids = Object.keys(tiles);
  const seeds = Array.from({ length: 24 }, (_, i) => i + 1);

  it.each(seeds)('shows each cell\'s terrain at its middle, or beside that where a straight strip turns, and those of one band joined: map %i', seed => {
    const { rows, sight } = madeUp(seed, tiles, ways);
    const land = landOf(rows, sight, tiles);
    const lines = shown(land, tiles);
    const wrong: string[] = [];
    rows.forEach((row, r) => [...row].forEach((letter, c) => {
      const isSeen = (at: number) => land.scene.terrain[at] !== UNSEEN;
      if (!isSeen(r * SIZE + c)) return;
      const centre = centerAt(c, r);
      const [x, y] = pixelOf(centre);
      const off = lookOf(recipeOf(tiles[letter]), CELL_SIDE).band?.wanders === false ? CELL_SIDE / 4 : 0;
      if (!lines.slice(y - off, y + off + 1).some(line => line.slice(x - off, x + off + 1).includes(letter))) wrong.push(`middle of ${c},${r}`);
      if (!isBand(letter)) return;
      SIDES.forEach(([dx, dy], side) => {
        const [col, line] = pastSide(c, r, side);
        if (rows[line]?.[col] !== letter || !isSeen(line * SIZE + col)) return;
        const [sx, sy] = pixelOf({ x: centre.x + dx / 2, y: centre.y + dy / 2 });
        if (lines[sy][sx] !== letter) wrong.push(`between ${c},${r} and ${col},${line}`);
      });
    }));
    expect(wrong).toEqual([]);
  });

  it.each(seeds)('has an edge all along its border: map %i', seed => {
    const { rows, sight } = madeUp(seed, tiles, ways);
    expect(withoutEdge(landOf(rows, sight, tiles))).toEqual([]);
  });

  it.each(seeds)('is painted the same in pieces, and repainted wherever a cell changes it: map %i', seed => {
    const { rows, sight, next } = madeUp(seed, tiles, ways);
    const land = landOf(rows, sight, bareTiles);
    const picture = wholePicture(land);
    expect(differingPieces(landPainter(landOf(rows, sight, bareTiles)), piecesOf(wholeBox(land.scene), () => 40 * 60), picture)).toEqual([]);

    for (let change = 0; change < 4; change++) {
      const at = Math.floor(next() * SIZE * SIZE);
      const after = sight && !sight.has(at) ? landOf(rows, new Set([...sight, at]), bareTiles) : landOf(withCell(rows, at, ids[Math.floor(next() * ids.length)]), sight, bareTiles);
      const box = changedBetween(land, after) ?? { left: 0, top: 0, right: 0, bottom: 0 };
      expect(differencesOutside(box, picture, wholePicture(after)).outside).toEqual([]);
    }
  });

  it.each(seeds.filter(seed => seed % 2 === 0))('gives nothing away of a cell never seen: map %i', seed => {
    const { rows, sight, next } = madeUp(seed, tiles, ways);
    const other = rows.flatMap(row => [...row]).reduce((held, _, at) => (sight?.has(at) ? held : withCell(held, at, ids[Math.floor(next() * ids.length)])), rows);
    expect(shown(landOf(other, sight, tiles), tiles)).toEqual(shown(landOf(rows, sight, tiles), tiles));
  });
});

describe('the ways through a cell', () => {
  const looks = { ...STRIPS, x: 'wall', G: 'gate' } as const;
  /** By which sides each way leaves the cell in a column of the second row, and whether it is a bridge. */
  const waysIn = (rows: readonly string[], col: number) => Bands.of(hexScene(letterMap(rows, looks)))!.waysIn(rows[0].length + col)
    .map(({ terrain, isBridge, ends }) => `${Object.keys(looks)[terrain]} ${ends.map(({ side }) => side).join()}${isBridge ? ' bridge' : ''}`);

  it.each<[string, readonly string[], number, readonly string[]]>([
    ['goes through', ['ggggg', 'rrrrr', 'ggggg'], 2, ['r 0,3']],
    ['ends', ['ggggg', 'ggrrr', 'ggggg'], 2, ['r 0']],
    ['goes on into the dark', ['ggggg', 'g.rrr', 'ggggg'], 2, ['r 0,3']],
    ['goes over the edge of the map', ['ggggg', 'rrrrr', 'ggggg'], 0, ['r 0,3']],
    ['parts', ['ggggg', 'rrrrr', 'ggrgg'], 2, ['r 0,2,3']],
    ['parts to the east and up from there', ['gggrg', 'rrrrg', 'ggggg'], 2, ['r 3,5,0']],
    ['goes over water', ['ggwgg', 'rrrrr', 'gggwg'], 2, ['r 0,3 bridge']],
    ['has another one end', ['ggggg', 'rrrrr', 'ggtgg', 'ggtgg'], 1, ['t 1', 'r 0,3']],
    ['comes to a gate', ['ggxgg', 'rrGrr', 'gggxg'], 1, ['r 0,3']],
  ])('leave it where one %s', (_what, rows, col, ways) => {
    expect(waysIn(rows, col)).toEqual(ways);
  });
});
