import { describe, expect, it } from 'vitest';
import { centerOf, type MapPoint } from '../hex-layout.js';
import { UNSEEN, type HexMap } from '../hex-map.js';
import { readLook, type TerrainLook } from '../looks.js';
import { STYLE_IDS } from '../styles.js';
import { closerMap, type CloserMap, type CloserMapSettings } from './closer-map.js';
import { gridOf, stepsFrom } from './grid.js';
import { worldMap } from './world-map.js';
import type { World } from './world.js';

const WORLD: World = {
  sea: ['west'], ways: 'paved_near_cities', width: 300, height: 260,
  places: [
    { name: 'A', at: { x: 0, y: 0 }, kind: 'city', walled: true, bySea: true }, { name: 'B', at: { x: 90, y: 40 }, kind: 'city', walled: true }, { name: 'C', at: { x: 60, y: -70 }, kind: 'castle' },
    { name: 'D', at: { x: 110, y: 80 }, kind: 'town' }, { name: 'E', at: { x: 130, y: -40 }, kind: 'village' },
  ],
  grounds: [{ at: { x: 100, y: -60 }, radius: 60, height: 0.95 }, { at: { x: 60, y: 60 }, radius: 60, height: 0.1, fields: 0.6 }],
  lakes: [{ name: 'L', at: { x: 50, y: 90 }, radius: 14 }],
  rivers: [{ name: 'R', through: [{ x: 120, y: -90 }, { x: 90, y: 38 }, { x: 0, y: 4 }] }],
};
const { map, places } = worldMap({ world: WORLD, cellSize: 5, seed: 'closer' });
const [CAPITAL, SECOND, CASTLE] = places;

const kindIn = ({ looks, cells }: HexMap, cell: number) => {
  const look = cells[cell] === UNSEEN ? null : looks[cells[cell]];
  return typeof look === 'string' ? look : look && 'kind' in look ? look.kind : null;
};
const near = (cell: number, more: Partial<CloserMapSettings> = {}) => closerMap({ map, cellSize: 5, at: centerOf(map, cell), cols: 72, rows: 58, seed: 'near', ...more });
/** A map from rows of letters. */
const drawn = (rows: string, looks: Readonly<Record<string, TerrainLook>>): HexMap => {
  const lines = rows.trim().split('\n').map(row => row.trim().split(' '));
  const letters = Object.keys(looks);
  return { cols: lines[0].length, rows: lines.length, looks: Object.values(looks), cells: lines.flat().map(letter => (letter === '?' ? UNSEEN : letters.indexOf(letter))) };
};

/** The pieces that the cells of `kinds` hang together in, each cell of them with the first one of its own. */
const piecesOf = (one: HexMap, kinds: readonly string[]) => {
  const grid = gridOf(one);
  const isOf = Array.from(one.cells, (_, cell) => kinds.includes(kindIn(one, cell) ?? ''));
  const pieces = new Map<number, number>();
  isOf.forEach((is, start) => {
    if (!is || pieces.has(start)) return;
    const piece = new Set([start]);
    for (const cell of piece) for (const next of grid.neighbours[cell]) if (isOf[next]) piece.add(next);
    for (const cell of piece) pieces.set(cell, start);
  });
  return pieces;
};
const countOf = (one: HexMap, ...kinds: readonly string[]) => Array.from(one.cells).filter((_, cell) => kinds.includes(kindIn(one, cell) ?? '')).length;
/** How many pairs of cells of `of` that are beside each other on the first map have both ends on `part`, and those of them that do not hang together there. */
const apart = (whole: HexMap, { map: part, middles }: CloserMap, of: readonly string[], over: readonly string[]) => {
  const [grid, closer] = [gridOf(whole), gridOf(part)];
  const nearest = (cell: number) => [...stepsFrom(closer, middles.get(cell)!, 14).keys()].find(at => over.includes(kindIn(part, at) ?? ''));
  const pieces = piecesOf(part, over);
  const pairs = [...middles.keys()].filter(cell => of.includes(kindIn(whole, cell) ?? '')).flatMap(cell => grid.neighbours[cell]
    .filter(beside => beside > cell && middles.has(beside) && of.includes(kindIn(whole, beside) ?? '')).map(beside => [cell, beside]));
  return { pairs: pairs.length, broken: pairs.filter(([cell, beside]) => { const [a, b] = [nearest(cell), nearest(beside)]; return a === undefined || b === undefined || pieces.get(a) !== pieces.get(b); }) };
};

describe('closerMap', () => {
  it('has the same land on two parts that share some of it', () => {
    let shared = 0;
    for (const [i, cell] of [CAPITAL, SECOND, CASTLE].entries()) {
      const { x, y } = centerOf(map, cell);
      const one = near(cell);
      for (const by of [{ x: 0.35, y: 0.1 }, { x: -0.6, y: 0.33 + i / 50 }, { x: 0.02, y: -0.7 }]) {
        const other = near(cell, { at: { x: x + by.x, y: y + by.y } });
        const both = [...one.middles.keys()].find(middle => other.middles.has(middle))!;
        const [a, b] = [one.middles.get(both)!, other.middles.get(both)!];
        const [right, down] = [b % 72 - a % 72, Math.floor(b / 72) - Math.floor(a / 72)];
        expect(Math.abs(down % 2)).toBe(0);
        const looksOf = ({ map: { looks, cells }, within }: CloserMap, at: number) => [looks[cells[at]], within[at]];
        for (let row = Math.max(0, -down); row < Math.min(58, 58 - down); row++) {
          for (let col = Math.max(0, -right); col < Math.min(72, 72 - right); col++) {
            shared++;
            expect(looksOf(other, (row + down) * 72 + col + right), `${i} ${col},${row}`).toEqual(looksOf(one, row * 72 + col));
          }
        }
      }
    }
    expect(shared).toBeGreaterThan(10_000);
  });

  it('has land where the map has land in the middle of a cell, and the same water', () => {
    const water = ['sea', 'lake'];
    let count = 0;
    for (let cell = 0; cell < map.cells.length; cell += 197) {
      const part = near(cell, { cols: 110, rows: 90 });
      for (const [of, at] of part.middles) {
        count++;
        const [is, was] = [kindIn(part.map, at), kindIn(map, of)];
        expect(water.includes(is!) ? is : 'land', String(was)).toBe(water.includes(was!) ? was : 'land');
        expect(part.within[at]).toBe(of);
      }
    }
    expect(count).toBeGreaterThan(200);
  });

  it('keeps rivers and roads whole', () => {
    const found = { rivers: 0, roads: 0 };
    for (const cell of [...places, ...Array.from({ length: 16 }, (_, i) => Math.round(map.cells.length * (i + 0.5) / 16))]) {
      const part = near(cell, { cols: 150, rows: 120 });
      const [rivers, roads] = [apart(map, part, ['river'], ['river', 'sea', 'lake', 'road', 'track']), apart(map, part, ['road', 'track', 'gate'], ['road', 'track', 'gate'])];
      expect(rivers.broken).toEqual([]);
      expect(roads.broken).toEqual([]);
      found.rivers += rivers.pairs;
      found.roads += roads.pairs;
    }
    expect(Math.min(found.rivers, found.roads)).toBeGreaterThan(15);
  });

  it('has a city in its real size: walls around it, a gate for each road, and streets to its middle', () => {
    const { map: city, middles } = near(CAPITAL);
    expect(countOf(city, 'wall')).toBeGreaterThan(40);
    expect(countOf(city, 'gate')).toBeGreaterThan(0);
    expect(countOf(city, 'gate')).toBeLessThan(10);
    expect(countOf(city, 'city', 'town')).toBeGreaterThan(300);
    expect(countOf(city, 'city', 'town')).toBeLessThan(1600);
    expect([...stepsFrom(gridOf(city), middles.get(CAPITAL)!, 2).keys()].some(cell => kindIn(city, cell) === 'structure')).toBe(true);
  });

  /** A walled city, with what `more` has in rows of it instead. */
  const walled = (more: Readonly<Record<number, string>> = {}) => drawn(`
      g g g g g g g g g g g g
      g g g # # # # g g g g g
      g g g # c c c # g g g g
      g g # c c c c # g g g g
      g g # c c S c c # g g g
      g g # c c c c # g g g g
      g g g # c c c # g g g g
      g g g # # # # g g g g g
      g g g g g g g g g g g g`.trim().split('\n').map((row, i) => more[i] ?? row).join('\n'), { g: 'grass', '#': 'wall', c: 'city', S: 'structure', t: 'town', s: 'sea' });
  const city = (one: HexMap, seed: number) => closerMap({ map: one, cellSize: 5, at: centerOf(one, 53), cols: 72, rows: 60, seed }).map;

  it('keeps a city in its size whatever stands beside its walls', () => {
    const alone = city(walled(), 1);
    expect(countOf(alone, 'city', 'town')).toBeGreaterThan(600);
    for (const beside of ['g g # c c S c c # S g g', 'g g # c c S c c # t g g', 'g g # c c S c c # g S g']) {
      const one = city(walled({ 4: beside }), 1);
      expect(countOf(one, 'wall') / countOf(alone, 'wall')).toBeCloseTo(1, 0);
      expect(countOf(one, 'city', 'town') / countOf(alone, 'city', 'town')).toBeCloseTo(1, 0);
    }
  });

  it('has walls all around, by the sea too, and no houses on their other side', () => {
    const coast = { 2: 'g g g # c c c # s s s s', 3: 'g g # c c c c # s s s s', 4: 'g g # c c S c c # s s s', 5: 'g g # c c c c # s s s s', 6: 'g g g # c c c # s s s s' };
    for (let seed = 0; seed < 6; seed++) {
      for (const one of [city(walled(), seed), city(walled(coast), seed)]) {
        expect(new Set(piecesOf(one, ['wall']).values()).size).toBe(1);
        const { neighbours } = gridOf(one);
        const beside = [...piecesOf(one, ['city', 'town', 'structure']).keys()].flatMap(cell => neighbours[cell].map(other => kindIn(one, other)));
        expect([...new Set(beside)].filter(kind => !['city', 'town', 'structure', 'wall'].includes(kind!))).toEqual([]);
      }
    }
  });

  it('leaves a village as small as it is where roads are all around it', () => {
    const one = drawn(`
      f f f f f f f f f
      f f f f = f f f f
      f f f f = = f f f
      f f f = t = = = =
      f f f = = = f f f
      f f f f f f f f f
      f f f f f f f f f`, { f: 'forest', '=': 'road', t: 'town' });
    for (let seed = 0; seed < 6; seed++) {
      expect(countOf(closerMap({ map: one, cellSize: 5, at: centerOf(one, 31), cols: 100, rows: 80, seed }).map, 'town')).toBeLessThan(90);
    }
  });

  it('has ponds in a swamp, but none that a road breaks off at', () => {
    const one = drawn(Array.from({ length: 9 }, (_, row) => Array(16).fill(row === 4 ? '=' : 'w').join(' ')).join('\n'), { w: 'swamp', '=': 'road' });
    for (let seed = 0; seed < 4; seed++) {
      const { map: part, middles } = closerMap({ map: one, cellSize: 5, at: { x: 8, y: 4.75 }, cols: 300, rows: 60, seed });
      expect(countOf(part, 'lake')).toBeGreaterThan(0);
      expect([...middles.values()].filter(cell => kindIn(part, cell) === 'lake')).toEqual([]);
      const roads = piecesOf(part, ['road']);
      expect(new Set(roads.values()).size).toBe(1);
      const { neighbours } = gridOf(part);
      expect([...roads.keys()].filter(cell => neighbours[cell].some(one => roads.has(one) && neighbours[one].some(other => roads.has(other) && neighbours[cell].includes(other))))).toEqual([]);
    }
  });

  it('goes on with a line of a single cell on every side that has water, and has one that nothing goes on from', () => {
    const between = drawn(`
      g g g g g
      l l r l l
      g g g g g`, { g: 'grass', l: 'lake', r: 'river' });
    for (let seed = 0; seed < 6; seed++) {
      const part = closerMap({ map: between, cellSize: 3, at: centerOf(between, 7), cols: 90, rows: 50, seed }).map;
      expect(new Set(piecesOf(part, ['river', 'lake']).values()).size).toBe(1);
    }
    for (const kind of ['road', 'track', 'river', 'wall', 'fence', 'gate', 'structure', 'manor'] as const) {
      const one: HexMap = { cols: 5, rows: 5, looks: ['grass', kind], cells: Array.from({ length: 25 }, (_, cell) => (cell === 12 ? 1 : 0)) };
      expect(countOf(closerMap({ map: one, cellSize: 3, at: centerOf(one, 12), cols: 40, rows: 40 }).map, kind), kind).toBe(1);
    }
  });

  it('has a river of one cell, of two or of three, by how long it is, whichever way it goes', () => {
    const east = drawn(`${Array(40).fill('g').join(' ')}\n${Array(40).fill('r').join(' ')}\n${Array(40).fill('g').join(' ')}`, { g: 'grass', r: 'river' });
    const south: HexMap = { cols: 3, rows: 40, looks: ['grass', 'river'], cells: Array.from({ length: 120 }, (_, cell) => (cell % 3 === 1 ? 1 : 0)) };
    for (const [one, cellOf] of [[east, (i: number) => 40 + i], [south, (i: number) => i * 3 + 1]] as const) {
      const lengthAt = (i: number) => countOf(closerMap({ map: one, cellSize: 6, at: centerOf(one, cellOf(i)), cols: 40, rows: 40 }).map, 'river') / 40;
      const [ends, more, most] = [Math.min(lengthAt(3), lengthAt(36)), lengthAt(18), Math.max(lengthAt(3), lengthAt(36))];
      expect(ends).toBeLessThan(1.6);
      expect(more).toBeGreaterThan(1.7);
      expect(more).toBeLessThan(2.7);
      expect(most).toBeGreaterThan(2.8);
    }
  });

  it('has a coast that bends, and fields around its towns but none inside of walls', () => {
    const coast: HexMap = { cols: 16, rows: 9, looks: ['sea', 'grass'], cells: Array.from({ length: 144 }, (_, cell) => (Math.floor(cell / 16) < 4 ? 0 : 1)) };
    const { map: bent } = closerMap({ map: coast, cellSize: 5, at: { x: 8, y: 4.25 }, cols: 200, rows: 60 });
    const depths = Array.from({ length: 200 }, (_, col) => Array.from({ length: 60 }, (_row, row) => row).filter(row => kindIn(bent, row * 200 + col) === 'sea').length);
    // From each cell of the first map to the next the coast is not the same again, 33 cells on.
    expect(depths.slice(33).filter((depth, col) => Math.abs(depth - depths[col]) > 3).length).toBeGreaterThan(40);

    const yard = walled({ 2: 'g g g # g g g # g g g g', 6: 'g g g # g g g # g g g g' });
    for (let seed = 0; seed < 4; seed++) {
      const { map: one, within } = closerMap({ map: yard, cellSize: 5, at: centerOf(yard, 53), cols: 90, rows: 80, seed });
      const fields = [...one.cells.keys()].filter(cell => kindIn(one, cell) === 'farmland').map(cell => within[cell]);
      expect(fields.length).toBeGreaterThan(200);
      expect(fields.filter(cell => [28, 29, 30, 76, 77, 78].includes(cell))).toEqual([]);
    }
  });

  it('has everything in the style and the material that the map has it in', () => {
    const style = 'cyberpunk';
    const styled = { ...walled({ 4: 'g g # c c S c c = = = g' }), looks: ['grass', 'wall', 'city', 'structure', 'town', 'sea'].map(kind => ({ kind, style }) as TerrainLook) };
    const road = { kind: 'road', style } as const;
    const one: HexMap = { ...styled, looks: [...styled.looks, road], cells: Array.from(styled.cells, (look, cell) => (cell >= 56 && cell < 59 ? 6 : look)) };
    const used = ({ cells, looks }: HexMap) => [...new Set(Array.from(cells))].map(place => looks[place]);
    expect(used(city(one, 1)).filter(look => typeof look !== 'object' || !look || !('kind' in look) || look.style !== style)).toEqual([]);

    const wooden: HexMap = { ...one, looks: [...one.looks.slice(0, 1), { kind: 'wall', material: 'wood' }, 'city', { kind: 'structure', tone: 'dark', size: 'small' }, ...one.looks.slice(4, 6), { kind: 'road', width: 'narrow' }] };
    const looks = used(city(wooden, 1));
    for (const look of [{ kind: 'gate', material: 'wood' }, { kind: 'structure', tone: 'dark', size: 'large' }, { kind: 'road', width: 'narrow' }]) expect(looks).toContainEqual(look);

    const crossed = drawn(`
      g g c c c c g g
      g g c c c c g g
      = = = = = = = =
      g g c c c c g g
      g g c c c c g g`, { g: 'grass', c: 'city', '=': { kind: 'road', width: 'narrow' } });
    const { map: part, within } = closerMap({ map: crossed, cellSize: 5, at: centerOf(crossed, 19), cols: 72, rows: 40 });
    const streets = [...part.cells.keys()].filter(cell => kindIn(part, cell) === 'road' && kindIn(crossed, within[cell]) === 'road');
    expect(streets.length).toBeGreaterThan(50);
    expect(streets.filter(cell => part.looks[part.cells[cell]] === 'road')).toEqual([]);
  });

  it('has a town in the style that the map has it in', () => {
    const style = 'cyberpunk';
    const one = { ...walled(), looks: ['grass', { kind: 'wall', style }, { kind: 'city', style }, 'structure', 'town', 'sea'] as TerrainLook[] };
    const { cells, looks } = city(one, 1);
    const seen = [...new Set(cells)].map(place => looks[place]);
    expect(seen).toContainEqual({ kind: 'town', density: 'dense', land: 'own', style });
    expect(seen).toContainEqual({ kind: 'wall', style });
    expect(seen.flatMap(look => readLook(look).problems)).toEqual([]);
  });

  it('puts what is said of two places in one town together', () => {
    const one = walled();
    const { map: { cells, looks }, towns } = closerMap({ map: one, cellSize: 5, at: centerOf(one, 53), cols: 72, rows: 60, seed: 1, towns: [
      { cell: 53, quarters: [{ at: { x: -0.4, y: 0 }, look: 'industry' }] }, { cell: 54, quarters: [{ at: { x: 0.4, y: 0 }, look: 'ruins' }] }] });
    expect(towns.map(({ quarters: [cell] }) => looks[cells[cell!]])).toEqual(['industry', 'ruins']);
  });

  it('puts the quarters and the buildings of a town where they are said to be', () => {
    const at = (x: number, y: number): MapPoint => ({ x, y });
    const [west, east]: TerrainLook[] = [{ kind: 'town', density: 'dense' }, 'industry'];
    const part = near(CAPITAL, { towns: [{ cell: CAPITAL, quarters: [{ at: at(-0.6, 0), look: west }, { at: at(0.6, 0.2), look: east }], grounds: [{ at: at(0, 1.4), size: 0.3, look: 'graveyard' }],
      buildings: [{ at: at(0.5, 0) }, { at: at(-0.5, 0.2), look: 'ruins' }] }] });
    const [{ quarters, grounds, buildings }] = part.towns;
    const lookAt = (cell: number | null) => part.map.looks[part.map.cells[cell!]];
    expect(quarters.map(lookAt)).toEqual([west, east]);
    expect(quarters[0]! % 72).toBeLessThan(quarters[1]! % 72);
    expect(lookAt(grounds[0])).toBe('graveyard');
    expect(buildings.map(lookAt)).toEqual([{ kind: 'structure', size: 'large' }, 'ruins']);
    expect(near(SECOND, { towns: [{ cell: CAPITAL, buildings: [{ at: at(0, 0) }] }] }).towns[0].buildings).toEqual([null]);
  });

  it('leaves what was never seen unseen, and looks of their own as they are', () => {
    const own: TerrainLook = { size: 32, colors: { a: '#123456' }, draw: [{ op: 'fill', color: 'a' }] } as unknown as TerrainLook;
    const one = drawn(`
      g g g g g g
      g o o ? ? ?
      g o o ? ? ?
      g g g g g g`, { g: 'grass', o: own });
    const { map: part, within } = closerMap({ map: one, cellSize: 1, at: { x: 3, y: 2 }, cols: 40, rows: 26 });
    const [seen, looks] = [part.cells.map(cell => cell !== UNSEEN), part.cells.map(cell => part.looks[cell])];
    expect(seen).toEqual(within.map(cell => one.cells[cell] !== UNSEEN));
    expect(looks.map(look => look === own)).toEqual(within.map(cell => one.cells[cell] === 1));
    expect(new Set(seen).size).toBe(2);
  });

  it('has the road that was seen where nothing beside it was', () => {
    const one = drawn(`
      ? ? ? ? ? ? ? ?
      = = = = = = = =
      ? ? ? ? ? ? ? ?`, { '=': 'road' });
    const { map: part, within } = closerMap({ map: one, cellSize: 1, at: { x: 4, y: 2 }, cols: 50, rows: 20 });
    expect(countOf(part, 'road')).toBeGreaterThan(45);
    expect(part.cells.map(cell => cell !== UNSEEN)).toEqual(within.map(cell => one.cells[cell] !== UNSEEN));
  });

  it('takes a map of any style, a river below a bridge, and one that runs along a wall', () => {
    const one = drawn(`
      g g g r g g g
      g # G r # g g
      g = = = c # g
      g # c r c # g
      g g # r # g g
      t t t t t t t
      g g g r g g g
      s s s s s s s`, { g: 'grass', r: 'river', '#': 'wall', G: 'gate', '=': 'road', c: 'city', t: 'track', s: 'sea' });
    for (const id of STYLE_IDS) {
      const part = closerMap({ map: { ...one, style: id }, cellSize: 1, at: { x: 3.5, y: 4 }, cols: 53, rows: 57 });
      expect(part.map.style).toBe(id);
      const river = [...part.middles].filter(([cell]) => kindIn(one, cell) === 'river').map(([, at]) => at);
      expect(river.length).toBeGreaterThan(4);
      const over = ['river', 'sea', 'road', 'track', 'gate'];
      const start = [...stepsFrom(gridOf(part.map), river[0], 4).keys()].find(cell => kindIn(part.map, cell) === 'river')!;
      const pieces = piecesOf(part.map, over);
      expect(river.every(cell => [...stepsFrom(gridOf(part.map), cell, 4).keys()].some(at => pieces.get(at) === pieces.get(start)))).toBe(true);
    }
  });

  it('says what cannot be', () => {
    expect(() => near(CAPITAL, { cellSize: 0.3 })).toThrow('`cellSize` is 0.3; there is a closer map from 0.6 km a cell.');
    expect(() => near(CAPITAL, { cellSize: 0.59 })).toThrow('from 0.6 km');
    expect(() => near(CAPITAL, { cellSize: NaN })).toThrow('`cellSize` is NaN');
    expect(() => near(CAPITAL, { at: { x: NaN, y: 1 } })).toThrow('it takes two numbers');
    expect(() => near(CAPITAL, { seed: NaN })).toThrow('`seed` is NaN');
    expect(() => near(CAPITAL, { towns: [{ cell: CAPITAL, buildings: [{ at: { x: 0, y: Infinity } }] }] })).toThrow('it takes two numbers');
    expect(() => near(CAPITAL, { towns: [{ cell: CAPITAL, grounds: [{ at: { x: 0, y: 2 }, size: NaN, look: 'barren' }] }] })).toThrow('`size` is NaN');
    expect(() => near(CAPITAL, { cols: 0 })).toThrow('`cols` is 0');
    expect(() => near(CAPITAL, { map: { ...map, scale: 'village' } })).toThrow('single houses');
    expect(() => near(CAPITAL, { towns: [{ cell: 0 }] })).toThrow('`towns` has the cell 0');
  });
});
