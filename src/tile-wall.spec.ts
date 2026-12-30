import { describe, expect, it } from 'vitest';
import { centerAt } from './hex-layout.js';
import { outsideOf } from './tile-bands.js';
import { Land } from './tile-land.js';
import { lookOf } from './tile-look.js';
import { landPainter, paintSample, piecesOf } from './tile-paint.js';
import { rgbOf, type Pixels } from './tile-pixels.js';
import { CELL_SIDE, readTileRecipe, type TileRecipe, type WrittenRecipe } from './tile-recipe.js';
import { hexScene, wholeBox } from './hex-scene.js';
import { atNumber, letterMap, numberOf, seenAs, seenBut, type At, type Seen } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, wholePicture } from './testing/picture-compare.js';

const COLORS = { top: '#ff0000', face: '#00ff00', edge: '#0000ff', tower: '#ffff00', road: '#808080', grass: '#ffffff', tree: '#ff00ff' } as const;
const recipe = (raw: unknown): WrittenRecipe => {
  const read = readTileRecipe(raw);
  if (!read.recipe || read.problems.length > 0) throw new Error(read.problems.map(({ message }) => message).join());
  return read.recipe;
};
const block = (color: string, width: number, height: number) => ({ width, height, shapes: [{ kind: 'pixels', rows: Array<string>(height).fill('o'.repeat(width)), palette: { o: color } }] });
const wallOf = (wall: object, width = 3) => recipe({ height: 8, ground: { base: COLORS.top }, strip: { width, wall: { face: COLORS.face, edge: COLORS.edge, ...wall } } });
const TILES = {
  g: recipe({ ground: { base: COLORS.grass } }),
  t: recipe({ ground: { base: COLORS.grass }, props: [{ amount: 9, ...block(COLORS.tree, 6, 6) }] }),
  r: recipe({ ground: { base: COLORS.road }, strip: { width: 6 }, edge: 'straight' }),
  c: recipe({ ground: { base: '#00ffff' }, liquid: true, edge: 'straight' }),
  w: wallOf({ tower: block(COLORS.tower, 12, 18) }),
  b: wallOf({}),
  l: recipe({ ...wallOf({ tower: block(COLORS.tower, 12, 18) }), size: 'large', density: 'dense' }),
  v: recipe({ height: 8, ground: { base: '#400040' }, strip: { width: 4, wall: { tower: block('#404000', 12, 18) } } }),
};
const landOf = (rows: readonly string[], sight: Seen | null = null, places: readonly At[] = []) => new Land(hexScene(seenAs(letterMap(rows, TILES, places), sight)));
const landWithRoad = (rows: readonly string[], width: number) => new Land(hexScene(letterMap(rows, { ...TILES, r: { ...TILES.r, strip: { width } } as TileRecipe })));
/** The cells with a tower in them, each once for every one. */
function towersOf(rows: readonly string[], sight: Seen | null = null, places: readonly At[] = []): string[] {
  const land = landOf(rows, sight, places);
  const { cols, terrain } = land.scene;
  return [...terrain].flatMap((kind, cell) => (kind < 0 ? [] : land.towersOf(cell).map(() => atNumber(cols, cell).join())));
}
const isColor = ({ data, width }: Pixels, x: number, y: number, color: string) => rgbOf(color).every((part, k) => data[(y * width + x) * 4 + k] === part);
const countOf = (pixels: Pixels, color: string) => Array.from({ length: pixels.width * pixels.height }, (_, at) => isColor(pixels, at % pixels.width, Math.floor(at / pixels.width), color)).filter(Boolean).length;
const pixelOf = (cell: At) => {
  const { x, y } = centerAt(...cell);
  return [Math.floor(x * CELL_SIDE), Math.floor(y * CELL_SIDE)] as const;
};

describe('the towers of a wall', () => {
  it('stand at its ends and corners and where three walls meet, not along a straight line', () => {
    expect(towersOf(['ggggggg', 'gwwwwwg', 'ggggggg'])).toEqual(['1,1', '5,1']);
    expect(towersOf(['gggggg', 'ggwggg', 'ggwggg', 'ggwggg', 'ggwggg', 'gggggg'])).toEqual(['2,1', '2,4']);
    expect(towersOf(['gggggggg', 'gwwwwwgg', 'ggggggwg', 'gggggwgg', 'ggggggwg', 'gggggggg'])).toEqual(['1,1', '5,1', '6,4']);
    expect(towersOf(['gggwg', 'ggwgg', 'wwwgg', 'ggwgg', 'gggwg'])).toEqual(['2,2']);
    expect(towersOf(['ggggg', 'ggwww', 'wwwgg', 'ggwgg', 'gggwg'])).toEqual(['2,2']);
  });

  it('is one for a wall of a single cell, and none for one several cells thick', () => {
    expect(towersOf(['ggg', 'gwg', 'ggg'])).toEqual(['1,1']);
    expect(towersOf(['ggggg', 'gwwwg', 'gwwwg', 'ggggg'])).toEqual([]);
  });

  it('are none where the wall may go on: over the edge of the map, and by the dark', () => {
    expect(towersOf(['ggggg', 'wwwww', 'ggggg'])).toEqual([]);
    const rows = ['ggggg', 'gwwgg', 'ggggg'];
    expect(towersOf(rows)).toEqual(['1,1', '2,1']);
    expect(towersOf(rows, seenBut(rows, [3, 0]))).toEqual(['1,1']);
    expect(towersOf(rows, seenBut(rows, [3, 1]))).toEqual(['1,1']);
  });

  it('stand on both sides of a gate, and at the ends beside water and a road two cells wide', () => {
    expect(towersOf(['gggrggg', 'gggrggg', 'wwwrwww', 'gggrggg', 'gggrggg'])).toEqual(['3,2', '3,2']);
    expect(towersOf(['ggwgg', 'ggwgg', 'rrrrr', 'ggwgg', 'ggwgg'])).toEqual(['2,2', '2,2']);
    expect(towersOf(['ggwgg', 'ggwgg', 'rrrrr', 'ggwgg', 'ggggg'])).toEqual(['2,2', '2,2']);
    expect(towersOf(['gggrrgg', 'wwwrrww', 'gggrrgg'])).toEqual(['2,1', '5,1']);
    expect(towersOf(['gggcggg', 'wwwcwww', 'gggcggg'])).toEqual(['2,1', '4,1']);
  });

  it('leave a marker free, but for those beside a gate', () => {
    const corner = ['gggggg', 'wwwwgg', 'ggggwg', 'gggwgg', 'ggggwg'];
    const [at] = towersOf(corner);
    expect(towersOf(corner, null, [at.split(',').map(Number) as unknown as At])).toEqual([]);
    const gate = ['ggrgg', 'wwrww', 'ggrgg'];
    expect(towersOf(gate, null, [[2, 1]])).toEqual(['2,1', '2,1']);
  });

  it('are as large whatever the size of the props of a terrain says', () => {
    const [plain, large] = [TILES.w, TILES.l].map(tile => lookOf({ ...tile, props: [], above: undefined, bridge: undefined }, CELL_SIDE).band?.wall?.tower);
    expect(large).toEqual(plain);
  });

  it('show down to their foot, before the wall that comes towards the south from them', () => {
    const rows = ['ggggggg', 'gwwwwgg', 'ggggwgg', 'gggggwg', 'ggggwgg', 'ggggggg'];
    const land = landOf(rows);
    const count = towersOf(rows).length;
    expect(count).toBeGreaterThan(1);
    expect(countOf(wholePicture(land), COLORS.tower)).toBe(count * 12 * 18);
  });
});

describe('a wall', () => {
  const across = ['ggggggg', 'ggggggg', 'wwwwwww', 'ggggggg', 'ggggggg'];

  it('has its top above its front, as high as it says, in a dark outline', () => {
    const [x, y] = pixelOf([3, 2]);
    const pixels = wholePicture(landOf(across.map(row => row.replaceAll('w', 'b'))));
    const letters = { t: COLORS.top, e: COLORS.edge, f: COLORS.face, g: COLORS.grass };
    const column = Array.from({ length: 40 }, (_, i) => Object.entries(letters).find(([, color]) => isColor(pixels, x, y - 24 + i, color))?.[0] ?? '.').join('');
    expect(column).toMatch(/^g+\.e{2}t{2,5}e{1,2}\.[f.]{7}\.\.*g*$/);
    expect(countOf(wholePicture(landOf(across.map(row => row.replaceAll('w', 'r')))), COLORS.face)).toBe(0);
  });

  /** How many pixels of the roads show, and how many of them something of a wall is drawn over. */
  const roadsOf = (rows: readonly string[]) => {
    const land = landOf(rows);
    const picture = wholePicture(land);
    const road = land.scene.looks.findIndex(({ band }) => band && !band.wall);
    const colors = [COLORS.top, COLORS.face, COLORS.edge, COLORS.tower];
    const on = Array.from({ length: picture.width * picture.height }, (_, at) => [at % picture.width, Math.floor(at / picture.width)] as const).filter(([x, y]) => land.terrainAt(x, y) === road);
    return { shown: on.length, covered: on.filter(([x, y]) => colors.some(color => isColor(picture, x, y, color))).length };
  };

  it.each([
    ['across the map', ['ggrgg', 'ggrgg', 'wwrww', 'ggrgg', 'ggrgg']],
    ['down it', ['ggwgg', 'ggwgg', 'rrrrr', 'ggwgg', 'ggwgg']],
    ['slanting, by a road that slants the other way', ['ggwggrg', 'gggwgrg', 'gggwrgg', 'gggrggg', 'ggrgwgg', 'ggrgwgg', 'grgggwg']],
    ['round a corner', ['ggrgggg', 'ggrgggg', 'gggrwww', 'ggwrggg', 'ggwgrgg', 'gwggrgg']],
    ['across, by a road that ends there from the north', ['ggrgg', 'ggrgg', 'wwrww', 'ggggg', 'ggggg']],
    ['across, by a road that ends there from the south', ['ggggg', 'ggggg', 'wwrww', 'ggrgg', 'ggrgg']],
    ['down it, by a road that ends there', ['ggwgg', 'ggwgg', 'rrrgg', 'ggwgg', 'ggwgg']],
    ['branching beside it', ['gggrggg', 'gggrggg', 'wwwrwww', 'ggrwggg', 'ggrgwgg']],
    ['two cells thick', ['gggrggg', 'wwwrwww', 'wwwrwww', 'gggrggg', 'gggrggg']],
    ['across, by a road that ends one cell further', ['ggrgggg', 'ggrgggg', 'wwwrwww', 'gggrggg', 'ggggggg']],
    ['of three, all of them ending there', ['ggwgggg', 'ggwgggg', 'gggwggg', 'gggrwww', 'gggwrgg', 'ggwgrgg', 'ggwggrg', 'gwgggrg']],
    ['by a road two cells wide', ['gggrrgg', 'gggrrgg', 'wwwrrww', 'gggrrgg', 'gggrrgg']],
  ])('ends on both sides of a road through it and leaves all of that free: %s', (_, rows) => {
    const { shown, covered } = roadsOf(rows);
    expect(shown).toBeGreaterThan(300);
    expect(covered).toBe(0);
    const land = landOf(rows);
    const gates = [...land.scene.terrain.keys()].filter(cell => land.bands?.isGate(cell, land.scene.looks.findIndex(({ band }) => band?.wall)));
    for (const cell of gates) expect(land.towersOf(cell)).toHaveLength(2);
    expect(towersOf(rows).length).toBeGreaterThanOrEqual(2);
  });

  it.each([
    ['too wide', 9, ['gggrggg', 'gggrggg', 'gggrggg', 'wwwrwww', 'gggrggg']],
    ['that runs along the front of it', 6, ['ggggggg', 'ggggggg', 'ggggggg', 'wwwrrrr', 'ggggwgg', 'ggggwgg', 'gggggwg']],
  ])('has a tower on both sides of a road that leaves no room for them too: one %s', (_, width, rows) => {
    expect(landWithRoad(rows, width).towersOf(numberOf(7, [3, 3]))).toHaveLength(2);
  });

  it.each([
    ['and goes on to the left', ['gggrggg', 'gggrggg', 'wwwrwww', 'wwrwwww', 'ggrgggg', 'ggrgggg']],
    ['and goes on to the right', ['ggrgggg', 'ggrgggg', 'wwwrwww', 'wwwrwww', 'ggggrgg', 'ggggrgg']],
    ['of three cells', ['gggrggg', 'gggrggg', 'wwwrwww', 'wwrwwww', 'wwrwwww', 'grggggg']],
  ])('covers no more than its own cells where a wide road slants through one several cells thick: %s', (_, rows) => {
    const land = landWithRoad(rows, 9);
    const wall = land.scene.looks.findIndex(({ band }) => band?.wall);
    const cells = rows.flatMap((row, r) => [...row].flatMap((letter, c) => (letter === 'w' ? [pixelOf([c, r])] : [])));
    const { right, bottom } = wholeBox(land.scene);
    const far = Array.from({ length: Math.floor(right * bottom) }, (_, at) => [at % right, Math.floor(at / right)] as const)
      .filter(([x, y]) => x > CELL_SIDE && x < right - CELL_SIDE && land.terrainAt(x, y) === wall && cells.every(([cx, cy]) => Math.hypot(x - cx, y - cy) > CELL_SIDE * 0.75));
    expect(far).toEqual([]);
  });

  it('does not go on past where it forks, across from a branch', () => {
    const land = landOf(['ggggg', 'gwggg', 'ggwww', 'gwggg', 'ggggg']);
    const { terrain } = land.scene;
    const fork = numberOf(5, [2, 2]);
    const [wall] = land.bands!.near(fork, [terrain[fork]]);
    const { x, y } = centerAt(2, 2);
    expect(outsideOf(wall, x + 0.4, y)).toBeLessThan(0);
    expect(outsideOf(wall, x - 0.6, y)).toBeGreaterThan(0.2);
  });

  it('goes on into the dark where a road runs beside it', () => {
    const rows = ['ggwggggg', 'ggwggggg', 'gggwgggg', 'gggwgggg', 'ggggwrrr', 'gggggggg', 'gggggggg'];
    const hidden: At[] = [[3, 5], [4, 5], [5, 5]];
    const top = (seen: readonly string[]) => {
      const picture = wholePicture(landOf(seen, seenBut(seen, ...hidden)));
      const [, middle] = pixelOf([4, 4]);
      return Array.from({ length: picture.width * CELL_SIDE }, (_, at) => isColor(picture, at % picture.width, middle - CELL_SIDE / 4 + Math.floor(at / picture.width), COLORS.top)).filter(Boolean).length;
    };
    expect(top(rows)).toBeGreaterThan(0);
    expect(top(rows)).toBe(top(rows.map(row => row.replaceAll('r', 'g'))));
  });

  it('has its towers close to the road, with nothing of it between them', () => {
    const rows = ['gggrggg', 'gggrggg', 'wwwrwww', 'gggrggg', 'gggrggg'];
    const land = landOf(rows);
    const [west, east] = [...land.towersOf(numberOf(7, [3, 2]))].sort((a, b) => a.x - b.x);
    const gap = east.x - west.x - west.prop.width;
    const road = 6 / CELL_SIDE;
    expect(gap).toBeGreaterThanOrEqual(road);
    expect(gap).toBeLessThan(road * 3);
    const picture = wholePicture(land);
    const between = Array.from({ length: Math.floor(gap * CELL_SIDE) - 2 }, (_, i) => Math.ceil((west.x + west.prop.width / 2) * CELL_SIDE) + 1 + i);
    const [, middle] = pixelOf([3, 2]);
    for (const x of between) for (let y = middle - 12; y < middle + 12; y++) expect([COLORS.top, COLORS.face, COLORS.edge].some(color => isColor(picture, x, y, color)), `${x},${y}`).toBe(false);
  });

  it('runs on whole over a cell of a road that goes nowhere', () => {
    const rows = ['ggggg', 'ggggg', 'wwrww', 'ggggg', 'ggggg'];
    expect(towersOf(rows)).toEqual([]);
    expect(countOf(wholePicture(landOf(rows)), COLORS.face)).toBe(countOf(wholePicture(landOf(rows.map(row => row.replace('r', 'w')))), COLORS.face));
  });

  it('covers what is north of it and not what is south of it', () => {
    const wooded = across.map(row => row.replaceAll('g', 't'));
    const land = landOf(wooded);
    const picture = wholePicture(land);
    const shown = (cell: At) => land.propsOf(numberOf(7, cell)).map(({ x, foot, prop }) => {
      const [left, top] = [Math.round(x * CELL_SIDE - prop.width * CELL_SIDE / 2), Math.round((foot - prop.height) * CELL_SIDE)];
      return Array.from({ length: 36 }, (_, i) => isColor(picture, left + i % 6, top + Math.floor(i / 6), COLORS.tree)).filter(Boolean).length;
    });
    const row = (r: number) => [1, 2, 3, 4, 5].flatMap(col => shown([col, r]));
    expect(row(3).length).toBeGreaterThan(8);
    expect(Math.min(...row(1))).toBeLessThan(20);
    const south = landOf(['ttttttt', 'ttttttt', 'ttttttt', 'ttttttt', 'ttttttt']);
    expect(south.propsOf(0).length).toBeGreaterThan(0);
    // Trees may stand before one another, but the wall takes nothing of those south of it.
    const bare = wholePicture(landOf(wooded.map(line => line.replaceAll('w', 'g'))));
    const [, middle] = pixelOf([3, 2]);
    const southOnly = (pixels: Pixels) => Array.from({ length: pixels.width * 20 }, (_, at) => isColor(pixels, at % pixels.width, middle + 16 + Math.floor(at / pixels.width), COLORS.tree)).filter(Boolean).length;
    expect(southOnly(picture)).toBe(southOnly(bare));
  });

  const RANDOM = Array.from({ length: 24 }, (_, n) => {
    let seed = (n + 1) * 7919;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const kinds = ['wwwggr', 'wwwtvr', 'wwwwgc', 'wggrrv'][n % 4];
    const rowsOf = (letters: string) => Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => letters[Math.floor(next() * letters.length)]).join(''));
    const rows = rowsOf(kinds);
    const hidden = n % 2 ? rows.flatMap((row, r) => [...row].flatMap((_, c): At[] => (next() < 0.25 ? [[c, r]] : []))) : [];
    return { n, rows, others: rowsOf('wgrvc'), hidden, places: n % 3 ? [] : [[1, 1], [4, 4]] as At[] };
  });

  it.each(RANDOM)('is painted the same in pieces as at once, and is repainted wherever a change shows: map $n', ({ rows, hidden, places, others }) => {
    const sight = seenBut(rows, ...hidden);
    const land = landOf(rows, sight, places);
    const picture = wholePicture(land);
    expect(differingPieces(landPainter(landOf(rows, sight, places)), piecesOf(wholeBox(land.scene), () => 40 * 60), picture)).toEqual([]);
    const changed = rows.map((row, r) => (r === 4 ? row.slice(0, 3) + others[0][0] + row.slice(4) : row));
    const after = landOf(changed, sight, places);
    const box = changedBetween(land, after);
    if (box) expect(differencesOutside(box, picture, wholePicture(after)).outside).toEqual([]);
  });

  it.each(RANDOM.filter(({ hidden }) => hidden.length > 0))('shows nothing of what was never seen: map $n', ({ rows, hidden, places, others }) => {
    const sight = seenBut(rows, ...hidden);
    const isHidden = (c: number, r: number) => hidden.some(([col, row]) => col === c && row === r);
    const swapped = rows.map((row, r) => [...row].map((letter, c) => (isHidden(c, r) ? others[r][c] : letter)).join(''));
    expect(wholePicture(landOf(swapped, sight, places)).data).toEqual(wholePicture(landOf(rows, sight, places)).data);
  });
});

describe('a wall narrower than the gap between three of its cells', () => {
  it('fills them where they meet', () => {
    const thin = { ...TILES, b: wallOf({}, 1) };
    const pixels = wholePicture(new Land(hexScene(letterMap(['ggggg', 'gbbgg', 'ggbgg', 'ggggg'], thin))));
    const corners = ([[1, 1], [2, 1], [2, 2]] as readonly At[]).map(at => centerAt(...at));
    const [x, y] = (['x', 'y'] as const).map(axis => Math.floor(corners.reduce((sum, corner) => sum + corner[axis], 0) / 3 * CELL_SIDE));
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) expect(isColor(pixels, x + dx, y + dy - 8, COLORS.top), `${dx},${dy}`).toBe(true);
  });
});

describe('a sample of a wall', () => {
  it('shows its top, its front and its tower', () => {
    const pixels = paintSample(TILES.w as TileRecipe);
    expect([pixels.width, pixels.height]).toEqual([CELL_SIDE, CELL_SIDE]);
    for (const color of [COLORS.top, COLORS.face, COLORS.edge, COLORS.tower]) expect(countOf(pixels, color), color).toBeGreaterThan(8);
    expect(countOf(paintSample(TILES.b as TileRecipe), COLORS.face)).toBeGreaterThan(40);
  });
});
