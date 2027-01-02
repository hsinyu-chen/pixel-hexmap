import { describe, expect, it } from 'vitest';
import { centerOf, neighborsOf, type MapPoint } from '../hex-layout.js';
import { kindsAt } from '../styles.js';
import { hash } from '../tile-noise.js';
import { closerCells, closerWorld, DEFAULT_BIOMES, frameFor, sentenceOf, worldMap, type World, type WorldFrame, type WorldMap, type WorldMapSettings, type WorldPlace } from './index.js';

const SEEDS = Array.from({ length: 6 }, (_, seed) => seed);
const at = (x: number, y: number) => ({ x, y });

/** A coast in the east, mountains in the north with a pass into them, fields in the south, and dry land in the west. In kilometres. */
const COUNTRY: World = {
  sea: ['east'],
  places: [
    { name: 'Harrowgate', at: at(0, 0), kind: 'city', walled: true },
    { name: 'Saltmouth', at: at(120, 10), kind: 'town', bySea: true },
    { name: 'Millbrook', at: at(-20, 90), kind: 'village' },
    { name: 'High Keep', at: at(10, -120), kind: 'castle' },
    { name: 'The Gap', at: at(5, -70), kind: 'pass' },
    { name: 'The Standing Stone', at: at(-90, 40), kind: 'spot' },
  ],
  grounds: [
    { at: at(10, -110), radius: 60, height: 0.97 },
    { at: at(-20, 100), radius: 50, height: 0.2, fields: 0.9 },
    { at: at(-120, 0), radius: 60, moisture: 0.05, temperature: 0.9, height: 0.3 },
  ],
  lakes: [{ name: 'Mirror Lake', at: at(60, 70), radius: 15 }],
  rivers: [{ name: 'Harrow', through: [at(-20, -20), at(0, 6), at(60, 0)], into: 'sea' }, { name: 'Mill', through: [at(-60, 80), at(-20, 86)] }],
};
/** Islands with nothing said of the land. In miles. */
const ISLES: World = {
  sea: ['north', 'east', 'south', 'west'],
  climate: { temperature: 0.8, moisture: 0.7, mountains: 0.5 },
  ways: 'none',
  places: [{ name: 'Port Maren', at: at(18, 22), kind: 'city', bySea: true }, { name: 'The Watch', at: at(40, -14), kind: 'castle' }, { name: 'Reed Landing', at: at(-38, 20), kind: 'village' }],
};
const apart = (a: { readonly x: number; readonly y: number }, b: { readonly x: number; readonly y: number }) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y));
const of = (world: World, more: Omit<WorldMapSettings, 'world'>) => worldMap({ world, ...more });
const countries = SEEDS.map(seed => of(COUNTRY, { cellSize: 5, seed }));

const lookAt = ({ map }: WorldMap, cell: number) => map.looks[map.cells[cell]] as string;
const around = ({ map }: WorldMap, cell: number, far: number): number[] => {
  const steps = new Map([[cell, 0]]);
  for (const [here, step] of steps) if (step < far) for (const next of neighborsOf(map, here)) if (!steps.has(next)) steps.set(next, step + 1);
  return [...steps.keys()];
};
const looksAround = (made: WorldMap, cell: number, far: number) => around(made, cell, far).map(here => lookAt(made, here));
/** All that one comes to from a cell without crossing the sea. */
const landOf = (map: WorldMap['map'], from: number) => {
  const land = new Set([from]);
  for (const cell of land) for (const next of neighborsOf(map, cell)) if (map.looks[map.cells[next]] !== 'sea') land.add(next);
  return land;
};
const share = (looks: readonly string[], ...wanted: readonly string[]) => looks.filter(look => wanted.includes(look)).length / looks.length;
/** How far the cells of two places are apart on the map, in the unit of the world. */
const between = ({ map, places }: WorldMap, one: number, other: number, cellSize: number) => {
  const [a, b] = [centerOf(map, places[one]), centerOf(map, places[other])];
  return at((b.x - a.x) * cellSize, (b.y - a.y) * cellSize);
};

describe('worldMap', () => {
  it('is the same for the same settings, today as when this was written, and another for another seed', () => {
    expect(of(COUNTRY, { cellSize: 5, seed: 2 })).toEqual(countries[2]);
    const numbers = [...countries, of(ISLES, { cellSize: 1 })].flatMap(({ map, places, rivers, roads }) => [...map.cells, ...places, ...rivers.flat(), ...roads.flat()]);
    expect(numbers.reduce((sum, number) => hash(number, 1, sum) * 4294967296, 0).toString(16)).toBe('c3c4450');
    expect(new Set(countries.map(({ map }) => map.cells.join())).size).toBe(SEEDS.length);
  });

  it('puts the places as far from each other as they are, whatever the size of a cell', () => {
    for (const [cellSize, made] of [...countries.map(country => [5, country] as const), [10, of(COUNTRY, { cellSize: 10 })] as const, [3, of(COUNTRY, { cellSize: 3 })] as const]) {
      expect(made.problems).toEqual([]);
      COUNTRY.places.forEach((place, i) => {
        expect(apart(between(made, 0, i, cellSize), place.at)).toBeLessThan(cellSize * 5);
      });
    }
  });

  it('builds what each place is', () => {
    for (const made of countries) {
      const [city, town, village, castle, pass, spot] = made.places;
      expect([city, town, village, castle].map(cell => lookAt(made, cell))).toEqual(['structure', 'town', 'town', 'structure']);
      const wall = around(made, city, 3).filter(cell => !around(made, city, 2).includes(cell)).map(cell => lookAt(made, cell));
      expect(share(wall, 'wall', 'gate', 'river')).toBe(1);
      expect(wall).toContain('gate');
      for (const steps of [1, 2]) expect(share(looksAround(made, city, steps), 'road', 'track')).toBeGreaterThan(0);
      expect(looksAround(made, pass, 2)).toContain('mountain');
      expect(share(looksAround(made, spot, 1), 'track', 'road', 'town', 'structure', 'city')).toBe(0);
    }
  });

  it('has the grounds of a manor where there is one, and else no look for them', () => {
    const manor = (world: World) => of({ ...world, places: world.places.map(place => (place.kind === 'castle' ? { ...place, kind: 'manor' } : place)) }, { cellSize: 5, seed: 3 });
    const made = manor(COUNTRY), castle = of(COUNTRY, { cellSize: 5, seed: 3 });
    expect(lookAt(made, made.places[3])).toBe('manor');
    expect(made.map.cells.filter((cell, i) => made.map.looks[cell] !== castle.map.looks[castle.map.cells[i]])).toHaveLength(1);
    expect(castle.map.looks).not.toContain('manor');
    for (const between of ['streets', 'yards', 'halls'] as const) {
      const laid = manor({ ...COUNTRY, sea: [], grounds: [], lakes: [], rivers: [], between });
      expect(lookAt(laid, laid.places[3])).toBe('manor');
    }
  });

  it('has the sea on its sides alone, and up to the places by it', () => {
    for (const made of countries) {
      const { cols, rows } = made.map;
      const edge = (col: number) => Array.from({ length: rows }, (_, row) => lookAt(made, row * cols + col));
      expect(share(edge(cols - 1), 'sea')).toBe(1);
      expect(share(edge(0), 'sea')).toBe(0);
      expect(looksAround(made, made.places[1], 4)).toContain('sea');
    }
    const { map } = of({ ...COUNTRY, sea: [] }, { cellSize: 5 });
    expect(map.cells.filter(look => map.looks[look] === 'sea' || map.looks[look] === 'beach')).toEqual([]);
  });

  it('makes the grounds what they are said to be', () => {
    for (const made of countries) {
      const [, , village, castle] = made.places;
      expect(share(looksAround(made, castle, 6), 'mountain', 'hills', 'structure', 'track', 'river')).toBeGreaterThan(0.6);
      expect(share(looksAround(made, village, 5), 'farmland')).toBeGreaterThan(0.35);
      expect(share(made.map.cells.map((_, cell) => lookAt(made, cell)), 'desert', 'barren')).toBeGreaterThan(0.03);
    }
  });

  it('leads its rivers by all of their points to where they end, without a gap', () => {
    for (const made of countries) {
      const { map, rivers } = made;
      const [city] = made.places;
      const middle = centerOf(map, city);
      COUNTRY.rivers!.forEach(({ through }, i) => {
        const course = rivers[i];
        expect(course.every((cell, k) => k === 0 || neighborsOf(map, course[k - 1]).includes(cell))).toBe(true);
        for (const point of through) {
          const offs = course.map(cell => centerOf(map, cell)).map(({ x, y }) => apart(at((x - middle.x) * 5, (y - middle.y) * 5), point));
          expect(Math.min(...offs)).toBeLessThan(5 * 4);
        }
      });
      expect(neighborsOf(map, rivers[0][rivers[0].length - 1]).map(cell => lookAt(made, cell))).toContain('sea');
    }
  });

  it('has the lakes of the world in one piece each, and no others', () => {
    for (const seed of SEEDS) {
      const made = of({ ...COUNTRY, sea: [], rivers: [] }, { cellSize: 5, seed });
      const lakes = made.map.cells.flatMap((_, cell) => (lookAt(made, cell) === 'lake' ? [cell] : []));
      expect(lakes.length).toBeGreaterThan(20);
      const piece = new Set(lakes.slice(0, 1));
      for (const cell of piece) for (const beside of neighborsOf(made.map, cell)) if (lookAt(made, beside) === 'lake') piece.add(beside);
      expect(piece.size).toBe(lakes.length);
    }
  });

  it('joins the places by roads, paved near a city where they are said to be, on over a pass, or has none', () => {
    for (const made of countries) {
      const reached = new Set([made.places[0]]);
      for (let more = true; more;) {
        const way = made.roads.find(road => reached.has(road[0]) !== reached.has(road[road.length - 1]));
        more = way !== undefined;
        if (way) for (const end of [way[0], way[way.length - 1]]) reached.add(end);
      }
      expect(made.places.map(place => reached.has(place))).toEqual([true, true, true, true, true, false]);
      expect(made.roads.filter(road => road[0] === made.places[4] || road[road.length - 1] === made.places[4]).length).toBeGreaterThan(1);
      expect(made.map.cells.some((_, cell) => lookAt(made, cell) === 'road')).toBe(false);
    }
    const paved = of({ ...COUNTRY, ways: 'paved_near_cities' }, { cellSize: 5 });
    expect(looksAround(paved, paved.places[0], 5)).toContain('road');
    expect(looksAround(paved, paved.places[0], 5)).not.toContain('track');
    expect(paved.map.cells.some((_, cell) => lookAt(paved, cell) === 'track')).toBe(true);
    expect(of(ISLES, { cellSize: 1 }).roads).toEqual([]);
  });

  describe('with bridges', () => {
    const BRIDGED: World = { ...COUNTRY, places: [...COUNTRY.places, { name: 'Upper Bridge', at: at(28, 12), kind: 'bridge' }, { name: 'The Great Span', at: at(75, -4), kind: 'bridge', size: 'large' }] };
    const [upper, great] = [6, 7];
    const bridged = SEEDS.map(seed => of(BRIDGED, { cellSize: 5, seed }));
    const isWet = (made: WorldMap, cell: number) => ['river', 'lake', 'sea'].includes(lookAt(made, cell)) || made.rivers.some(river => river.includes(cell));
    const bridgesOf = (made: WorldMap) => made.map.cells.flatMap((_, cell) => (JSON.stringify(lookAt(made, cell)).includes('bridge') ? [cell] : []));
    /** The road over a bridge, and its banks. */
    const spanOver = (made: WorldMap, site: number) => {
      const over = made.roads.find(road => road.includes(site))!, on = over.indexOf(site);
      return { over, banks: [over[on - 1], over[on + 1]], ends: [over[0], over[over.length - 1]] };
    };

    it('has each in a river between two banks, with a road from one to the other, and no other bridge', () => {
      for (const made of bridged) {
        expect(made.problems).toEqual([]);
        expect([upper, great].map(place => lookAt(made, made.places[place]))).toEqual([{ kind: 'bridge', size: 'small' }, { kind: 'bridge', size: 'large' }]);
        expect(bridgesOf(made)).toEqual([made.places[upper], made.places[great]].sort((a, b) => a - b));
        for (const site of bridgesOf(made)) {
          expect(made.rivers.some(river => river.includes(site))).toBe(true);
          const { over, banks: [bank, across] } = spanOver(made, site);
          expect(over.filter(cell => isWet(made, cell))).toEqual([site]);
          expect(neighborsOf(made.map, bank)).not.toContain(across);
        }
        BRIDGED.places.forEach((place, i) => expect(apart(between(made, 0, i, 5), place.at)).toBeLessThan(place.kind === 'bridge' ? 60 : 25));
      }
    });

    it('has another road come to both ends of it, on its own side of the river', () => {
      for (const made of bridged) for (const site of bridgesOf(made)) {
        const { over, ends } = spanOver(made, site);
        for (const cell of over.slice(1, -1)) expect(made.roads.filter(road => road.includes(cell))).toEqual([over]);
        // They come together a cell away from the water.
        for (const end of ends) expect(neighborsOf(made.map, end)).not.toContain(site);
        for (const end of ends) expect(made.roads.some(road => road.includes(end) && !road.includes(site))).toBe(true);
      }
    });

    it('is not beside another one, wherever they are said to be', () => {
      for (const seed of SEEDS) {
        const twins: World = { ...COUNTRY, places: [...COUNTRY.places, ...['One', 'Two', 'Three'].map(name => ({ name, at: at(28, 12), kind: 'bridge' as const }))] };
        const made = of(twins, { cellSize: 5, seed });
        const sites = bridgesOf(made);
        expect(sites.length).toBe(3);
        for (const site of sites) expect(neighborsOf(made.map, site).some(beside => sites.includes(beside))).toBe(false);
      }
    });

    it('is as large as the way over it where nobody says it, and has its banks joined where there are no ways', () => {
      const lookIn = (ways: World['ways']) => {
        const made = of({ ...BRIDGED, ways }, { cellSize: 5 });
        return [lookAt(made, made.places[upper]), made.roads.length];
      };
      expect(lookIn('paved')[0]).toBe('bridge');
      const town = of({ places: [{ name: 'Mill', at: at(0, 0), kind: 'castle' }, { name: 'Mill Bridge', at: at(60, 0), kind: 'bridge' }], rivers: [{ name: 'Beck', through: [at(60, -200), at(60, 0)], into: 'edge' }], between: 'streets', width: 600, height: 600 }, { cellSize: 15 });
      expect(lookAt(town, town.places[1])).toBe('bridge');
      expect(lookIn('none')).toEqual([{ kind: 'bridge', size: 'small' }, 2]);
    });

    it('is one from close up too, over the river there', () => {
      const made = bridged[0], { map } = made;
      const world = closerWorld({ map: { ...map, style: 'medieval' }, cellSize: 5, seed: 0, towns: [], frame: made.frame });
      for (const [place, size] of [[upper, 'small'], [great, 'large']] as const) {
        const { x, y } = world.closer(centerOf(map, made.places[place]));
        const part = { west: Math.round(x) - 6, north: Math.round(y / 2) * 2 - 6, cols: 12, rows: 12 };
        const looks = Array.from(closerCells(world.job(part)).cells, look => world.looks[look]);
        expect(looks).toContainEqual({ kind: 'bridge', size });
        expect(looks).toContain('river');
      }
    });

    it('is a spot, and told of, without a river near', () => {
      const dry: World = { places: [COUNTRY.places[0], { name: 'Dry Bridge', at: at(60, 40), kind: 'bridge' }] };
      const made = of(dry, { cellSize: 5, streams: 0 });
      expect(made.problems).toEqual([{ code: 'no-river', of: 'place', name: 'Dry Bridge' }]);
      expect(sentenceOf(made.problems[0])).toBe('Dry Bridge is a bridge, and no river near it can have one.');
      expect(bridgesOf(made)).toEqual([]);
      expect(made.places).toEqual(of({ places: [dry.places[0], { ...dry.places[1], kind: 'spot' }] }, { cellSize: 5, streams: 0 }).places);
    });

    it('stays where it is as the map grows past the edge that its river leaves by', () => {
      for (const [seed, x] of [[9, -50], [34, 0], [49, -50]]) {
        const world: World = { places: [{ name: 'Ashby', at: at(0, 0), kind: 'town' }, { name: 'Low Bridge', at: at(x, 60), kind: 'bridge' }], rivers: [{ name: 'Rill', through: [at(30, 0), at(30, 40)], into: 'edge' }] };
        const made = of(world, { cellSize: 5, seed });
        const more: World = { ...world, places: [...world.places, { name: 'Farholm', at: at(0, 160), kind: 'town' }] };
        const grown = of(more, { cellSize: 5, seed, frame: [made.frame, frameFor(more, 5, made.frame)] });
        expect(apart(between(grown, 0, 1, 5), between(made, 0, 1, 5))).toBeLessThan(1e-6);
        expect(spanOver(grown, grown.places[1]).over.length).toBe(spanOver(made, made.places[1]).over.length);
      }
    });

    it('stays where it is as the map grows, whatever comes to be nearer', () => {
      for (const [seed, made] of bridged.entries()) {
        const more: World = { ...BRIDGED, places: [...BRIDGED.places, { name: 'Far Bridge', at: at(-20, 170), kind: 'bridge' }, { name: 'Farholm', at: at(20, 210), kind: 'town' }] };
        const grown = of(more, { cellSize: 5, seed, frame: [made.frame, frameFor(more, 5, made.frame)] });
        for (const place of [upper, great]) {
          expect(apart(between(grown, 0, place, 5), between(made, 0, place, 5))).toBeLessThan(1e-6);
          expect(lookAt(grown, grown.places[place])).toEqual(lookAt(made, made.places[place]));
          expect(spanOver(grown, grown.places[place]).over.length).toBe(spanOver(made, made.places[place]).over.length);
        }
        for (const site of bridgesOf(grown)) {
          const { over } = spanOver(grown, site);
          for (const cell of over.slice(1, -1)) expect(grown.roads.filter(road => road.includes(cell))).toEqual([over]);
        }
      }
    });
  });

  it('is as large as the world, and as is asked for at least', () => {
    const { cols, rows } = of(COUNTRY, { cellSize: 5 }).map;
    expect(of(COUNTRY, { cellSize: 10 }).map).toMatchObject({ cols: Math.ceil(cols / 2), rows: Math.ceil(rows / 2) });
    expect(of({ ...COUNTRY, width: 1000 }, { cellSize: 5 }).map.cols).toBeGreaterThan(200);
    expect(of({ places: [COUNTRY.places[0]] }, { cellSize: 5 }).map.cols).toBeGreaterThanOrEqual(12);
  });

  it('builds a city around what stands beside it, in whatever order they come, and leaves a spot as it is', () => {
    const [capital, palace, stone]: World['places'] = [{ name: 'Capital', at: at(0, 0), kind: 'city', walled: true }, { name: 'The Palace', at: at(6, 0), kind: 'castle' }, { name: 'The Stone', at: at(-6, 0), kind: 'spot' }];
    for (const places of [[capital, palace, stone], [stone, palace, capital]]) {
      for (const seed of SEEDS) {
        const made = of({ places }, { cellSize: 5, seed });
        const looks = Object.fromEntries(places.map(({ name }, i) => [name, lookAt(made, made.places[i])]));
        expect(looks).toMatchObject({ Capital: 'structure', 'The Palace': 'structure' });
        expect(made.map.cells[made.places[places.indexOf(stone)]]).toBeLessThan(DEFAULT_BIOMES.length);
      }
    }
  });

  it('has its own villages outside the walls and no road over a spot, on a small map too', () => {
    const places: World['places'] = [COUNTRY.places[0], { name: 'The Stone', at: at(60, 0), kind: 'spot' }, { name: 'Millbrook', at: at(120, 0), kind: 'town' }];
    for (const seed of Array.from({ length: 30 }, (_, i) => i)) {
      const made = of({ places, width: 200, height: 120 }, { cellSize: 10, seed, villages: 6 });
      const walls = new Set(around(made, made.places[0], 3));
      expect(made.villages.filter(village => walls.has(village))).toEqual([]);
      expect(made.roads.flat()).not.toContain(made.places[1]);
    }
  });

  describe('the wall of a city', () => {
    const capital: WorldPlace = { name: 'Capital', at: at(0, 0), kind: 'city', walled: true };
    const palace: WorldPlace = { name: 'The Palace', at: at(5, 0), kind: 'castle' };
    /** The cells that one comes to from the middle of the city without going through its wall. */
    const inWall = (made: WorldMap) => {
      const cells = new Set([made.places[0]]);
      for (const cell of cells) for (const next of neighborsOf(made.map, cell)) if (!['wall', 'gate'].includes(lookAt(made, next))) cells.add(next);
      return cells;
    };
    const drawnWith = (more: readonly WorldPlace[], seed: number) => of({ places: [capital, ...more], width: 300, height: 300 }, { cellSize: 5, seed, streams: 0 });

    it('has what is near outside, with houses inside all the same, and the palace beside the middle inside', () => {
      const others: readonly WorldPlace[] = [{ name: 'Millbrook', at: at(-10, 0), kind: 'village' }, { name: 'The Tor', at: at(0, 15), kind: 'spot' }, { name: 'Eastgate', at: at(20, 0), kind: 'town' }];
      for (const seed of SEEDS) for (const more of [...others.map(other => [other]), [palace, others[0]], [palace, ...others]]) {
        const made = drawnWith(more, seed), within = inWall(made), told = `${more.map(({ name }) => name).join()} ${seed}`;
        expect(within.size, told).toBeLessThan(20);
        expect(more.filter((_, i) => within.has(made.places[i + 1])).map(({ name }) => name), told).toEqual(more.includes(palace) ? ['The Palace'] : []);
        expect([...within].filter(cell => lookAt(made, cell) === 'city').length, told).toBeGreaterThan(5);
      }
    });

    it('goes around all that stands cell by cell from the middle on, without a gap, and around two such cities together', () => {
      const chain = (...points: readonly MapPoint[]): readonly WorldPlace[] => points.map((point, i) => ({ name: `Village ${i}`, at: point, kind: 'village' }));
      const twin: WorldPlace = { name: 'Twin', at: at(10, 0), kind: 'city', walled: true };
      const saddlers: WorldPlace = { name: 'Saddlers', at: at(15, 0), kind: 'town' };
      const joined = [[palace, ...chain(at(7.5, 5), at(5, 10))], [palace, ...chain(at(10, 0), at(15, 0))], [palace, ...chain(at(10, 0)), saddlers], [palace, twin]];
      for (const seed of SEEDS) for (const more of joined) {
        const made = drawnWith([...more, { name: 'Millbrook', at: at(-10, 0), kind: 'village' }], seed), within = inWall(made), told = `${more.map(({ name }) => name).join()} ${seed}`;
        expect(within.size, told).toBeLessThan(35);
        expect(made.places.map(cell => within.has(cell)), told).toEqual([true, ...more.map(() => true), false]);
        const walledIn = made.places.filter((_, i) => i > 0 && [saddlers, twin].includes(more[i - 1])).flatMap(cell => neighborsOf(made.map, cell)).filter(cell => !within.has(cell));
        expect(walledIn, told).toEqual([]);
      }
    });

    /** A walled city on the shore of an island, some with a lake right beside it. */
    const byWater = Array.from({ length: 30 }, (_, seed) => of({
      sea: ['north', 'east', 'south', 'west'], width: 80, height: 70, ways: 'paved',
      places: [{ ...capital, bySea: true }, { name: 'Reed Landing', at: at(6, 18), kind: 'village' }, { name: 'Saddlers', at: at(4, -18), kind: 'town' }],
      ...(seed % 2 && { lakes: [{ name: 'Mere', at: at(-4, 2), radius: 2.4 }] }),
    }, { cellSize: 2, seed }));

    it('is on the land of the city alone, not on a shore across the sea or a lake', () => {
      for (const [seed, made] of byWater.entries()) {
        const reachedOver = (shut: ReadonlySet<number>) => {
          const reached = new Set([made.places[0]]);
          for (const cell of reached) for (const next of neighborsOf(made.map, cell)) if (!shut.has(next) && !['wall', 'gate', 'sea', 'lake'].includes(lookAt(made, next))) reached.add(next);
          return reached;
        };
        const onLand = reachedOver(new Set());
        const walls = [...made.map.cells.keys()].filter(cell => ['wall', 'gate'].includes(lookAt(made, cell)));
        expect(walls.length, String(seed)).toBeGreaterThan(3);
        expect(walls.filter(cell => !neighborsOf(made.map, cell).some(next => onLand.has(next))), String(seed)).toEqual([]);
        // A river goes through a gap in it, with a road over it at times, and nothing else does.
        const inside = around(made, made.places[0], 2);
        expect([...reachedOver(new Set(made.rivers.flat()))].filter(cell => !inside.includes(cell)), String(seed)).toEqual([]);
      }
    });

    it('goes around a lake that is all in the city', () => {
      let many = 0;
      for (let seed = 0; seed < 12; seed++) {
        const made = of({ places: [capital], lakes: [{ name: 'Pond', at: at(10, 0), radius: 2 }], width: 200, height: 200 }, { cellSize: 5, seed, streams: 0 });
        const lake = [...made.map.cells.keys()].filter(cell => lookAt(made, cell) === 'lake');
        const inside = around(made, made.places[0], 2);
        if (lake.length === 0 || !lake.every(cell => inside.includes(cell))) continue;
        many++;
        expect([...inWall(made)].filter(cell => !inside.includes(cell)), String(seed)).toEqual([]);
      }
      expect(many).toBeGreaterThan(3);
    });

    it('turns no road where people made all of the land, which has none', () => {
      const others: World['places'] = [{ name: 'Saddlers', at: at(15, 10), kind: 'town' }, { name: 'Millbrook', at: at(-15, 12), kind: 'village' }, { name: 'The Watch', at: at(20, -10), kind: 'castle' }];
      for (const between of ['streets', 'yards'] as const) for (const seed of [2, 8, 11]) {
        const [told, plain] = [true, false].map(walled => of({ between, width: 120, height: 100, ways: 'paved', places: [{ ...capital, walled }, ...others] }, { cellSize: 5, seed }));
        expect(told.roads, `${between} ${seed}`).toEqual(plain.roads);
      }
    });

    it('has a road go through it in one cell and not along it', () => {
      const places: World['places'] = [{ ...capital, at: at(-48, 0) }, { name: 'Saddlers', at: at(0, -30), kind: 'town' }, { name: 'Millbrook', at: at(30, 30), kind: 'village' }, { name: 'The Watch', at: at(-30, 10), kind: 'castle' }];
      const inland = [8, 12, 14, 20].flatMap(seed => [[], ['west']].map(sea => of({ sea: sea as World['sea'], width: 120, height: 100, ways: 'paved', places }, { cellSize: 5, seed })));
      for (const made of [...countries, ...byWater, ...inland]) {
        const isWall = (cell: number) => ['wall', 'gate'].includes(lookAt(made, cell));
        expect(made.roads.filter(road => road.some((cell, i) => i > 0 && isWall(cell) && isWall(road[i - 1])))).toEqual([]);
      }
    });
  });

  it('has no gap in a wall where a town stands beside it, in whatever order they come', () => {
    const [capital, town]: World['places'] = [{ name: 'Capital', at: at(0, 0), kind: 'city', walled: true }, { name: 'Saddlers', at: at(20, 0), kind: 'town' }];
    for (const seed of Array.from({ length: 20 }, (_, i) => i)) {
      const [one, other] = [[capital, town], [town, capital]].map(places => of({ places, ways: 'none' }, { cellSize: 5, seed }));
      const [inside, all] = [2, 3].map(far => around(one, one.places[0], far));
      expect(other.places[1]).toBe(one.places[0]);
      for (const made of [one, other]) {
        const ring = all.filter(cell => !inside.includes(cell) && !['river', 'lake'].includes(lookAt(made, cell)));
        expect(ring.filter(cell => lookAt(made, cell) !== 'wall')).toEqual([]);
      }
    }
  });

  it('has the sea no farther in where the corner between two sides is said too', () => {
    for (const [said, more] of [[['north', 'east', 'south', 'west'], ['northeast', 'southeast', 'southwest', 'northwest']], [['north', 'east'], ['northeast']]] as const) {
      for (const seed of SEEDS) {
        const [made, same] = [[...said], [...more, ...said]].map(sea => of({ ...COUNTRY, sea }, { cellSize: 5, seed }));
        expect(same.map.cells, `${said.join()}, seed ${seed}`).toEqual(made.map.cells);
      }
    }
  });

  it('has land from each place to the others with the sea on all sides', () => {
    const world: World = { sea: ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'], places: [[0, 0], [120, 0], [0, 90], [0, -120], [-90, 0]].map(([x, y]) => ({ name: `${x}, ${y}`, at: at(x, y), kind: 'town' })) };
    for (let seed = 0; seed < 12; seed++) {
      const { map, places } = of(world, { cellSize: 2, seed });
      const land = landOf(map, places[0]);
      expect(places.filter(place => !land.has(place)), `seed ${seed}`).toEqual([]);
    }
  });

  it('has a river rise behind the first of its points, as it goes on from there', () => {
    const inn = { name: 'Inn', at: at(0, 0), kind: 'village' } as const;
    const worlds: Readonly<Record<string, (to: number) => World>> = {
      'with room all around': to => ({ width: 240, height: 200, places: [inn], rivers: [{ name: 'Yuan', through: [at(0, 0), at(60 * to, 0)], into: 'edge' }] }),
      'from the outermost place': to => ({ places: [inn, { ...inn, name: 'North', at: at(60 * to, -60) }, { ...inn, name: 'South', at: at(60 * to, 60) }], rivers: [{ name: 'Yuan', through: [at(0, 0), at(60 * to, 0), at(120 * to, 0)], into: 'edge' }] }),
      'with a bend at first': to => ({ width: 240, height: 200, places: [inn], rivers: [{ name: 'Yuan', through: [at(0, 0), at(-6 * to, 0), at(90 * to, 0)], into: 'edge' }] }),
    };
    for (const [name, world] of Object.entries(worlds)) for (let seed = 0; seed < 12; seed++) {
      for (const to of [1, -1]) {
        const made = of(world(to), { cellSize: 3, seed });
        const rise = made.frame.left + centerOf(made.map, made.rivers[0][0]).x * 3;
        expect(rise * to, `${name}, seed ${seed}, to ${to}`).toBeLessThan(0);
      }
    }
  });

  it('has a river that rises in a lake go on to other water, and a cell at least of the smallest lake', () => {
    for (const seed of SEEDS) {
      const made = of({ places: [{ name: 'Inn', at: at(0, 60), kind: 'village' }], lakes: [{ name: 'Mere', at: at(0, 0), radius: 25 }, { name: 'Pool', at: at(60, 0), radius: 1 }], rivers: [{ name: 'Mill', through: [at(0, 0)] }] }, { cellSize: 5, seed });
      expect(made.problems).toEqual([]);
      expect(made.rivers[0].filter(cell => lookAt(made, cell) !== 'lake').length).toBeGreaterThan(0);
      const pool = made.map.cells.flatMap((_, cell) => (lookAt(made, cell) === 'lake' && !around(made, cell, 8).includes(made.rivers[0][0]) ? [cell] : []));
      expect(pool.length).toBeGreaterThan(0);
    }
  });

  it('has land around a lake by the sea, and a river through a lake it goes by', () => {
    for (const seed of SEEDS) {
      const made = of({ sea: ['west'], places: [{ name: 'Inn', at: at(0, 0), kind: 'village' }], lakes: [{ name: 'Mere', at: at(-90, 0), radius: 15 }], rivers: [{ name: 'Mill', through: [at(-90, 0), at(-20, 20)], into: 'edge' }] }, { cellSize: 5, seed });
      expect(made.problems).toEqual([]);
      expect(made.map.cells.filter((_, cell) => lookAt(made, cell) === 'lake').length).toBeGreaterThan(8);
      const { cols, rows } = made.map;
      const mouth = made.rivers[0][made.rivers[0].length - 1];
      expect([mouth % cols, Math.floor(mouth / cols)].some((place, i) => place === 0 || place === [cols, rows][i] - 1)).toBe(true);
      expect(neighborsOf(made.map, mouth).filter(cell => lookAt(made, cell) === 'sea').length).toBeLessThan(4);
      expect(made.rivers[0].some(cell => lookAt(made, cell) === 'lake')).toBe(true);
    }
  });

  it('has no villages of its own in the wild, but for those that are asked for', () => {
    expect(of({ ...COUNTRY, between: 'wilderness' }, { cellSize: 5 }).villages).toEqual([]);
    expect(of({ ...COUNTRY, between: 'wilderness' }, { cellSize: 5, villages: 3 }).villages).toHaveLength(3);
  });

  describe('where people made all of the land', () => {
    const KEEP: World = {
      width: 600, height: 400, ways: 'paved',
      places: [{ name: 'The Bell Tower', at: at(-150, 0), kind: 'castle' }, { name: 'The Well', at: at(150, 0), kind: 'spot' }, { name: 'The Mill', at: at(150, 60), kind: 'castle' }],
      rivers: [{ name: 'The Cut', through: [at(0, -190), at(0, 190)] }],
    };
    const LAID = ['streets', 'yards', 'halls'] as const;
    const SCALES = ['region', 'village'] as const;
    const made = (between: World['between'], more: Partial<World> = {}, scale: WorldMapSettings['scale'] = 'village', seed = 0) => of({ ...KEEP, ...more, between }, { cellSize: 10, scale, seed });
    const all = (map: WorldMap) => map.map.cells.map((_, cell) => lookAt(map, cell));

    it('has no wood, hill or water but those of the world, whatever the climate', () => {
      const wet = { temperature: 0.9, moisture: 1, mountains: 1 };
      for (const between of LAID) for (const scale of SCALES) for (const seed of SEEDS.slice(0, 2)) {
        const looks = new Set(all(made(between, { climate: wet, rivers: [] }, scale, seed)));
        for (const look of looks) expect(['city', 'town', 'road', 'grass', 'square', 'garden', 'void', 'structure'], `${between} ${scale}`).toContain(look);
      }
    });

    it('is what lies between for the most part, in the things of the scale', () => {
      const base = { streets: { region: ['city'], village: ['town', 'road'] }, yards: { region: ['grass'], village: ['grass'] }, halls: { region: ['void'], village: ['void'] } };
      for (const between of LAID) for (const scale of SCALES) expect(share(all(made(between, {}, scale)), ...base[between][scale]), `${between} ${scale}`).toBeGreaterThan(0.85);
    });

    it('has the lands of the world in it as they are said to be, and builds over one that nothing is said to grow on', () => {
      const grounds = [{ at: at(-150, 120), radius: 60, height: 0.25, fields: 0.95 }, { at: at(150, -120), radius: 50, height: 0.95 }, { at: at(150, 120), radius: 50, height: 0.3 }];
      for (const between of LAID) {
        const map = made(between, { grounds });
        expect(share(looksAround(map, map.grounds[0], 2), 'farmland'), between).toBeGreaterThan(0.8);
        expect(share(looksAround(map, map.grounds[1], 2), 'mountain', 'hills'), between).toBeGreaterThan(0.8);
        expect(share(looksAround(map, map.grounds[2], 2), 'farmland', 'mountain', 'hills', 'forest'), between).toBe(0);
      }
    });

    it('leads its ways over a river, so that one gets from place to place', () => {
      for (const between of LAID) {
        const map = made(between);
        const across = map.roads.find(road => road.includes(map.places[0]))!.filter(cell => map.rivers[0].includes(cell));
        expect(across.length, between).toBeGreaterThan(0);
        for (const cell of across) expect(lookAt(map, cell), between).toBe(between === 'halls' ? 'square' : 'road');
      }
    });

    it('has corridors in halls whatever is said of ways, and none elsewhere where there are to be none', () => {
      expect(made('halls', { ways: 'none' }).roads.length).toBeGreaterThan(1);
      expect(made('yards').roads).toHaveLength(1);
      expect(made('yards', { ways: 'none' }).roads).toEqual([]);
    });

    it('paves the ways as the world has them', () => {
      const looksOf = (ways: World['ways']) => {
        const map = made('yards', { ways, rivers: [] });
        return new Set(map.roads[0].slice(4, -4).map(cell => lookAt(map, cell)));
      };
      expect([looksOf('tracks'), looksOf('paved_near_cities'), looksOf('paved')]).toEqual([new Set(['track']), new Set(['track']), new Set(['road'])]);
    });

    it('has nothing that a map of its scale does not', () => {
      for (const between of LAID) for (const scale of SCALES) {
        const grounds = [{ at: at(-150, 120), radius: 50, height: 0.3 }];
        for (const look of new Set(all(made(between, { grounds }, scale)))) expect(kindsAt(scale), `${between} ${scale}`).toContain(look);
      }
    });

    it('has no field on a mountain', () => {
      const map = made('yards', { grounds: [{ at: at(150, -120), radius: 60, height: 0.95, moisture: 0.45, temperature: 0.5, fields: 0.95 }] });
      expect(share(looksAround(map, map.grounds[0], 2), 'mountain')).toBeGreaterThan(0.8);
    });

    it('has a street between the houses and a wood or a river', () => {
      const map = made('streets', { grounds: [{ at: at(120, 120), radius: 80, height: 0.25, moisture: 0.65, temperature: 0.5 }] });
      const looks = all(map);
      expect(looks).toContain('forest');
      looks.forEach((look, cell) => { if (look === 'town') expect(neighborsOf(map.map, cell).map(beside => looks[beside]).filter(beside => beside === 'forest' || beside === 'river')).toEqual([]); });
    });

    it('names no look twice where the biomes have it too', () => {
      for (const between of LAID) {
        const { looks } = made(between).map;
        expect(new Set(looks).size).toBe(looks.length);
      }
    });
  });

  describe('takes what a ground is like as far as that covers the land', () => {
    const sand = { moisture: 0.05, temperature: 0.9, height: 0.3 }, wood = { moisture: 0.75, temperature: 0.5, height: 0.3 };
    const towns: World['places'] = [{ name: 'Harrowgate', at: at(0, 0), kind: 'town' }, { name: 'Saltmouth', at: at(60, 0), kind: 'town' }, { name: 'Mill', at: at(0, 190), kind: 'village' }];
    const world = (...grounds: NonNullable<World['grounds']>): World => ({ sea: ['west'], ways: 'none', width: 500, height: 400, places: towns, grounds });
    const drawn = (seed: number, ...grounds: NonNullable<World['grounds']>) => of(world(...grounds), { cellSize: 5, seed, villages: 0, streams: 0 });
    const all = (map: WorldMap) => map.map.cells.map((_, cell) => lookAt(map, cell));
    const numberOf = (map: WorldMap, look: string) => all(map).filter(one => one === look).length;

    it('past what is not in it, with the same sea and the same size', () => {
      for (const seed of SEEDS) {
        const small = drawn(seed, { at: at(0, 10), radius: 20, ...sand });
        const large = drawn(seed, { at: at(0, 10), radius: 20, cover: { radius: 120, past: [towns[1].at] }, ...sand });
        expect(large.frame).toEqual(small.frame);
        expect(all(large).map(look => look === 'sea')).toEqual(all(small).map(look => look === 'sea'));
        expect(numberOf(large, 'desert')).toBeGreaterThan(numberOf(small, 'desert') * 8);
        expect(share(looksAround(large, large.places[1], 1), 'desert'), `seed ${seed}`).toBe(0);
        // Harrowgate is at its middle, whatever is said of it.
        expect(share(looksAround(large, large.places[0], 4), 'desert'), `seed ${seed}`).toBeGreaterThan(0.5);
      }
    });

    it('and around it over to another of its kind without a gap', () => {
      const ice = { moisture: 0.5, temperature: 0.04, height: 0.3 }, cover = { radius: 100, past: [] };
      for (const seed of SEEDS) {
        const map = drawn(seed, { at: at(-50, 0), radius: 10, cover, ...ice }, { at: at(50, 0), radius: 10, cover, ...ice });
        // Harrowgate is on the border, with its houses and its fields.
        expect(share(looksAround(map, map.places[0], 5), 'town', 'farmland', 'snow'), `seed ${seed}`).toBeGreaterThan(0.95);
      }
    });

    it('and not over to an island, which is none of it to its shore, nor from one', () => {
      const isle = { at: at(-170, 0), radius: 60, island: true, ...wood };
      const grounds = [isle, { at: at(-60, 0), radius: 10, cover: { radius: 200, past: [] }, ...sand }, { at: at(-170, 25), radius: 10, cover: { radius: 150, past: [] }, moisture: 0.5, temperature: 0.04, height: 0.3 }];
      for (const seed of SEEDS) {
        const map = of({ ways: 'none', width: 600, height: 400, places: [{ name: 'Harrowgate', at: at(40, 0), kind: 'town' }], grounds }, { cellSize: 5, seed, villages: 0, streams: 0 });
        const island = landOf(map.map, map.grounds[0]);
        expect(island.has(map.grounds[1]), `seed ${seed}`).toBe(false);
        expect([...island].filter(cell => lookAt(map, cell) === 'desert'), `seed ${seed}`).toEqual([]);
        const looks = map.map.cells.map((_, cell) => lookAt(map, cell));
        expect(looks.filter(look => look === 'snow').length, `seed ${seed}`).toBeGreaterThan(20);
        expect(looks.filter((look, cell) => look === 'snow' && !island.has(cell)), `seed ${seed}`).toEqual([]);
        // The land nearest to a middle off the map can be an island.
        const cut = of({ ways: 'none', places: [{ name: 'Harrowgate', at: at(40, 0), kind: 'town' }], grounds: [{ ...isle, at: at(-180, 0), radius: 25 }, { ...grounds[1], at: at(-300, 0), cover: { radius: 400, past: [] } }] }, { cellSize: 5, seed, villages: 0, streams: 0, frame: { left: -220, right: 300, top: -200, bottom: 200 } });
        expect(share(looksAround(cut, cut.places[0], 6), 'desert'), `seed ${seed}`).toBeGreaterThan(0.3);
        // Its middle is less than one and a half times as far from that of the island as this goes.
        expect(share(looksAround(map, map.grounds[1], 3), 'desert'), `seed ${seed}`).toBeGreaterThan(0.8);
      }
    });

    it('up to where the middle of another is nearer', () => {
      for (const seed of SEEDS) {
        const map = drawn(seed, { at: at(-60, 90), radius: 10, cover: { radius: 150, past: [] }, ...sand }, { at: at(60, 90), radius: 10, cover: { radius: 150, past: [] }, ...wood });
        expect(share(looksAround(map, map.grounds[0], 3), 'desert'), `seed ${seed}`).toBeGreaterThan(0.8);
        expect(share(looksAround(map, map.grounds[1], 3), 'forest'), `seed ${seed}`).toBeGreaterThan(0.8);
      }
    });

    it('each in a part of its own where two have one middle, and the smaller one within a larger', () => {
      const cover = { radius: 120, past: [] };
      for (const seed of SEEDS) {
        const twins = drawn(seed, { at: at(0, 90), radius: 10, cover, ...sand }, { at: at(0, 90), radius: 10, cover, ...wood });
        const near = looksAround(twins, twins.grounds[0], 12);
        for (const look of ['desert', 'forest']) expect(share(near, look), `${look}, seed ${seed}`).toBeGreaterThan(0.3);
        const inner = drawn(seed, { at: at(0, 90), radius: 10, cover: { radius: 30, past: [] }, ...sand }, { at: at(0, 90), radius: 10, cover, ...wood });
        expect(share(looksAround(inner, inner.grounds[0], 3), 'desert'), `seed ${seed}`).toBeGreaterThan(0.8);
        // However small they are, and however little one is smaller.
        const few = drawn(seed, { at: at(0, 90), radius: 10, cover: { radius: 40, past: [] }, ...sand }, { at: at(0, 90), radius: 10, cover: { radius: 40, past: [] }, ...wood });
        for (const look of ['desert', 'forest']) expect(share(looksAround(few, few.grounds[0], 6), look), `${look}, seed ${seed}`).toBeGreaterThan(0.2);
        const nearly = drawn(seed, { at: at(0, 90), radius: 10, cover: { radius: 40, past: [] }, ...sand }, { at: at(0, 90), radius: 10, cover: { radius: 60, past: [] }, ...wood });
        expect(share(looksAround(nearly, nearly.grounds[0], 4), 'desert'), `seed ${seed}`).toBeGreaterThan(0.8);
      }
    });
  });

  it('keeps the border of two grounds where another one comes up elsewhere', () => {
    const cover = { radius: 90, past: [] };
    const grounds: World['grounds'] = [{ at: at(-60, 0), radius: 10, cover, moisture: 0.05, temperature: 0.9, height: 0.3 }, { at: at(60, 0), radius: 10, cover, moisture: 0.5, temperature: 0.04, height: 0.3 }];
    const settings = { cellSize: 5, seed: 3, villages: 0, streams: 0 }, realm: World = { ways: 'none', width: 600, height: 400, places: [{ name: 'Harrowgate', at: at(0, 150), kind: 'town' }], grounds };
    const before = of(realm, settings);
    const after = of({ ...realm, grounds: [...grounds, { at: at(-60, -150), radius: 10, cover: { radius: 40, past: [] }, moisture: 0.75, temperature: 0.5, height: 0.3 }] }, { ...settings, frame: before.frame });
    const border = around(before, before.grounds[0], 30).filter(cell => centerOf(before.map, cell).y > centerOf(before.map, before.grounds[0]).y);
    expect(border.filter(cell => lookAt(before, cell) !== lookAt(after, cell))).toEqual([]);
  });

  it('tells where the middle of each ground is', () => {
    const grounds: World['grounds'] = [{ at: at(100, 0), radius: 30, height: 0.95 }, { at: at(0, 80), radius: 30, height: 0.2 }];
    const made = of({ places: [COUNTRY.places[0]], grounds }, { cellSize: 5 });
    expect(made.grounds).toHaveLength(2);
    const [harrow, ...middles] = [made.places[0], ...made.grounds].map(cell => centerOf(made.map, cell));
    middles.forEach((middle, i) => expect(apart(at((middle.x - harrow.x) * 5, (middle.y - harrow.y) * 5), grounds[i].at)).toBeLessThan(15));
  });

  it('says what it could not do', () => {
    const inLake: World = { places: [{ name: 'Drowned', at: at(0, 0), kind: 'village' }, { name: 'Far', at: at(60, 0), kind: 'village' }], lakes: [{ name: 'Deep', at: at(0, 0), radius: 12 }] };
    expect(of(inLake, { cellSize: 1 }).problems.map(sentenceOf)).toEqual([expect.stringMatching(/^Drowned is \d+ from where it was to be/)]);
    const inland: World = { places: COUNTRY.places.slice(0, 2), rivers: [{ name: 'Lost', through: [at(0, 0)], into: 'sea' }] };
    expect(of(inland, { cellSize: 5 }).problems.map(sentenceOf)).toEqual(['Lost does not come to the sea.', 'Saltmouth is not by the sea.']);
  });

  describe('with the frame of an earlier map', () => {
    const first = of(COUNTRY, { cellSize: 5 });
    const farther = (by: number): World => ({ ...COUNTRY, places: COUNTRY.places.map(place => (place.name === 'Saltmouth' ? { ...place, at: at(place.at.x + by, place.at.y) } : place)) });
    const othersFrom = (map: WorldMap, x: number) => map.map.cells.filter((look, cell) => centerOf(map.map, cell).x * 5 + map.frame.left < x && look !== first.map.cells[cell]).length;

    it('is the same map for the same world, and nearly so far from what changed', () => {
      expect(of(COUNTRY, { cellSize: 5, frame: first.frame })).toEqual(first);
      const [free, held] = [of(farther(30), { cellSize: 5 }), of(farther(30), { cellSize: 5, frame: first.frame })];
      expect(free.map.cols).toBeGreaterThan(first.map.cols);
      expect([held.frame, held.map.cols, held.map.rows]).toEqual([first.frame, first.map.cols, first.map.rows]);
      const west = first.map.cells.filter((_, cell) => centerOf(first.map, cell).x * 5 + first.frame.left < 0).length;
      expect(othersFrom(held, 0) / west).toBeLessThan(0.05);
    });

    it('keeps the land far from the first island of a world, and from its first sea', () => {
      const inland: World = { ways: 'tracks', places: [{ name: 'A', at: at(0, 0), kind: 'city' }, { name: 'B', at: at(-110, 20), kind: 'town' }, { name: 'C', at: at(120, -60), kind: 'town' }], grounds: [{ at: at(100, 60), radius: 25, height: 0.5 }] };
      const { frame, map } = of(inland, { cellSize: 5 });
      for (const more of [{ grounds: [{ ...inland.grounds![0], island: true }] }, { sea: ['east'] as const }]) {
        const made = of({ ...inland, ...more }, { cellSize: 5, frame });
        const far = map.cells.flatMap((look, cell) => (centerOf(map, cell).x * 5 + frame.left < -40 ? [look === made.map.cells[cell]] : []));
        expect(far.filter(isSame => !isSame).length / far.length).toBeLessThan(0.25);
      }
    });

    it('has a place where the frame says that its cell is', () => {
      first.places.forEach((cell, i) => {
        const { x, y } = centerOf(first.map, cell);
        expect(apart(at(first.frame.left + x * 5, first.frame.top + y * 5), COUNTRY.places[i].at)).toBeLessThan(5);
      });
    });

    it('tells what is outside of it, by the names of those', () => {
      const { frame } = first;
      const out = at(frame.right + 60, 0);
      const world: World = { places: [...COUNTRY.places, { name: 'Far', at: out, kind: 'village' }], lakes: [{ name: 'Gone', at: out, radius: 10 }], rivers: [{ name: 'Away', through: [at(0, 0), out] }] };
      const made = of(world, { cellSize: 5, frame });
      expect(made.problems.filter(({ code }) => code === 'off-map').map(({ name }) => name).sort()).toEqual(['Away', 'Far', 'Gone']);
      expect(made.problems.filter(({ name }) => name === 'Far')).toHaveLength(1);
      expect(made.places.at(-1)! % made.map.cols).toBe(made.map.cols - 1);
    });

    it('throws for one that is none', () => {
      for (const more of [{ right: first.frame.left }, { top: Infinity }, { bottom: NaN }]) expect(() => of(COUNTRY, { cellSize: 5, frame: { ...first.frame, ...more } })).toThrow('`frame` is ');
    });
  });

  describe('with all the frames that a map had', () => {
    const cellSize = 5;
    const made = SEEDS.slice(0, 3).map(seed => of(COUNTRY, { cellSize, seed }));
    const beyond = (x: number, y: number, more: World = COUNTRY): World => ({ ...more, places: [...more.places, { name: `At ${x}, ${y}`, at: at(x, y), kind: 'town' }] });
    /** The map of `world` that has all of it, after one with `frames`. */
    const grown = (world: World, seed: number, frames: readonly WorldFrame[], more: Partial<WorldMapSettings> = {}) => {
      const all = [...frames, frameFor(world, cellSize, frames[frames.length - 1])];
      return { all, map: of(world, { cellSize, seed, frame: all, ...more }) };
    };
    /** The part of the cells of `before` that are another in `after`, but for those within ten cells of one of `points`. */
    const changed = (before: WorldMap, after: WorldMap, points: readonly { readonly x: number; readonly y: number }[]) => {
      const [left, top] = [(before.frame.left - after.frame.left) / cellSize, (before.frame.top - after.frame.top) / cellSize].map(Math.round);
      const far = before.map.cells.flatMap((_, cell) => {
        const { x, y } = centerOf(before.map, cell);
        const point = at(before.frame.left + x * cellSize, before.frame.top + y * cellSize);
        return points.every(one => apart(one, point) > 10 * cellSize) ? [lookAt(before, cell) === lookAt(after, (Math.floor(cell / before.map.cols) + top) * after.map.cols + cell % before.map.cols + left)] : [];
      });
      return far.filter(isSame => !isSame).length / far.length;
    };

    it('is the same map with one of them, or with some that have nothing more', () => {
      const { frame } = made[1];
      const less = { ...frame, left: frame.left + 20, bottom: frame.bottom - 20 };
      for (const frames of [[frame], [frame, frame], [frame, less]]) expect(of(COUNTRY, { cellSize, seed: 1, frame: frames })).toEqual(made[1]);
    });

    it('keeps the land as the map grows to every side, one time after another', () => {
      made.forEach((first, seed) => {
        let [before, frames, world] = [first, [first.frame] as readonly WorldFrame[], COUNTRY];
        for (const [x, y] of [[-260, 30], [40, -270], [-60, 260]]) {
          world = beyond(x, y, world);
          const { all, map } = grown(world, seed, frames);
          expect(map.map.cells.length).toBeGreaterThan(before.map.cells.length);
          expect(map.problems.filter(({ code }) => code === 'off-map')).toEqual([]);
          expect(changed(before, map, [at(x, y)])).toBeLessThan(0.02);
          [before, frames] = [map, all];
        }
      });
    });

    it('goes on with a river that gets a point past the edge, in the bed that it had', () => {
      made.forEach((first, seed) => {
        const [harrow, mill] = COUNTRY.rivers!;
        const world: World = { ...COUNTRY, rivers: [harrow, { ...mill, through: [at(-260, 90), ...mill.through] }] };
        const { map } = grown(world, seed, [first.frame]);
        const cellOf = (cell: number) => { const { x, y } = centerOf(map.map, cell); return at(map.frame.left + x * cellSize, map.frame.top + y * cellSize); };
        expect(map.problems.filter(({ name }) => name === 'Mill')).toEqual([]);
        for (const stop of world.rivers![1].through) expect(Math.min(...map.rivers[1].map(cell => apart(cellOf(cell), stop)))).toBeLessThan(cellSize * 5);
        expect(changed(first, map, [at(-260, 90), ...mill.through])).toBeLessThan(0.02);
      });
    });

    it('has a river rise where it did when the map comes to show the point that it goes on to', () => {
      const world: World = { width: 200, height: 200, places: [{ name: 'Inn', at: at(0, 0), kind: 'village' }], rivers: [{ name: 'Yuan', through: [at(0, 0), at(260, 0)], into: 'edge' }] };
      const frame = { left: -120, right: 120, top: -120, bottom: 120 };
      const riseIn = (one: WorldMap) => {
        const { x, y } = centerOf(one.map, one.rivers[0][0]);
        return at(one.frame.left + x * cellSize, one.frame.top + y * cellSize);
      };
      for (let seed = 0; seed < 8; seed++) {
        const before = of(world, { cellSize, seed, frame });
        expect(apart(riseIn(before), riseIn(grown(world, seed, [before.frame]).map)), `seed ${seed}`).toBeLessThan(0.01);
      }
    });

    it('leaves no river without a mouth, also where two go on beside each other or one goes into another', () => {
      const flat = { places: [{ name: 'A', at: at(0, 0), kind: 'city' }, { name: 'B', at: at(100, 60), kind: 'town' }, { name: 'C', at: at(-60, -60), kind: 'town' }] } satisfies World;
      const beside: World = { ...flat, rivers: [{ name: 'North', through: [at(-40, -15), at(100, -15)], into: 'edge' }, { name: 'South', through: [at(-40, 15), at(100, 15)], into: 'edge' }] };
      const trunk = { name: 'Trunk', through: [at(-60, 0), at(-20, 5)], into: 'sea' } as const;
      const joining: World = { ...flat, sea: ['east'], rivers: [trunk, { name: 'Branch', through: [at(20, 70), at(30, 30)] }] };
      const longer: World = { ...joining, rivers: [{ ...trunk, through: [at(-190, 0), ...trunk.through] }, joining.rivers![1]] };
      for (const [world, next] of [[beside, beyond(220, 0, beside)], [joining, longer]]) for (const seed of SEEDS) {
        const { map } = grown(next, seed, [of(world, { cellSize, seed }).frame]);
        const { cols, rows } = map.map;
        const isMouth = (cell: number) => neighborsOf(map.map, cell).length < 6 || [cell, ...neighborsOf(map.map, cell)].some(one => ['sea', 'lake'].includes(lookAt(map, one)));
        const flowsOut = (river: readonly number[], through: readonly (readonly number[])[] = []): boolean => {
          const mouth = river[river.length - 1];
          return isMouth(mouth) || map.rivers.some(other => other !== river && !through.includes(other) && other.includes(mouth) && flowsOut(other, [...through, river]));
        };
        expect(map.rivers.filter(river => !flowsOut(river)), `${cols} × ${rows}, seed ${seed}`).toEqual([]);
        expect(map.problems.filter(({ code }) => code === 'no-mouth')).toEqual([]);
      }
    });

    it('keeps the sea around an island where land comes to lie around both', () => {
      const world: World = { places: [{ name: 'A', at: at(0, 0), kind: 'city' }, { name: 'B', at: at(60, 40), kind: 'town' }], grounds: [{ at: at(-90, 0), radius: 25, island: true }] };
      const first = of(world, { cellSize });
      const { map } = grown(beyond(-150, 130, beyond(-150, -130, beyond(-200, 0, world))), 0, [first.frame]);
      expect(changed(first, map, [at(-200, 0), at(-150, -130), at(-150, 130)])).toBeLessThan(0.1);
    });

    it('has as many villages and streams as the settings say, on all of it', () => {
      const [first, world] = [of(COUNTRY, { cellSize, villages: 3, streams: 2 }), beyond(-300, 200)];
      const { map } = grown(world, 0, [first.frame], { villages: 3, streams: 2 });
      expect([map.villages.length, map.rivers.length - COUNTRY.rivers!.length]).toEqual([3, 2]);
      expect(grown(world, 0, [made[0].frame]).map.villages.length).toBeGreaterThan(made[0].villages.length);
    });

    it('tells a frame that has all of the first in whole cells, and two rows at a time to the north', () => {
      const [{ frame }] = made;
      expect(frameFor(COUNTRY, cellSize, frame)).toBe(frame);
      expect(frameFor(COUNTRY, cellSize)).toEqual(of(COUNTRY, { cellSize }).frame);
      const { all, map } = grown(beyond(-301, -302), 0, [frame]);
      const [west, north] = [(frame.left - all[1].left) / cellSize, (frame.top - all[1].top) / cellSize];
      expect(west).toBeGreaterThan(0);
      expect(west % 1).toBeCloseTo(0);
      expect(north / 2 % 1).toBeCloseTo(0);
      expect(Object.values(map.frame)).toEqual(Object.values(all[1]).map(edge => expect.closeTo(edge)));
      expect(frameFor({ ...COUNTRY, width: 900 }, cellSize, frame).left).toBeLessThan(frame.left);
    });

    it('throws for a list without any, and for one that is none in it', () => {
      const [{ frame }] = made;
      for (const frames of [[], [frame, { ...frame, right: NaN }], [{ ...frame, top: frame.bottom }, frame]]) expect(() => of(COUNTRY, { cellSize, frame: frames })).toThrow('`frame` is ');
    });
  });

  it('has the sea all around an island, and up to a harbour on it', () => {
    const isles: World = {
      sea: ['west'],
      places: [{ name: 'Saltmouth', at: at(-20, 0), kind: 'town', bySea: true }, { name: 'Gull', at: at(-100, 0), kind: 'village', bySea: true }],
      grounds: [{ at: at(-100, 0), radius: 25, island: true }, { at: at(20, 40), radius: 40 }],
    };
    for (const seed of SEEDS) {
      const { map, places, roads, problems } = of(isles, { cellSize: 5, seed });
      expect(problems).toEqual([]);
      const island = landOf(map, places[1]);
      expect(island.has(places[0])).toBe(false);
      expect(island.size).toBeGreaterThan(40);
      expect(roads.some(road => road.includes(places[1]) && road.includes(places[0]))).toBe(false);
    }
  });

  describe('with places toward the corner that the sea is in', () => {
    /** A capital by the sea and what is near it in the southwest, and all else far away in the north. */
    const far = (sea: World['sea'], more: Partial<World> = {}): World => ({
      sea, width: 800, height: 800, grounds: [{ at: at(300, -300), radius: 100 }, ...more.grounds ?? []],
      places: [
        { name: 'Saltmouth', at: at(0, 0), kind: 'city', walled: true, bySea: true }, { name: 'The Row', at: at(0, -30), kind: 'town' }, { name: 'Gull', at: at(-15, 0), kind: 'village', bySea: true },
        { name: 'High Keep', at: at(0, -900), kind: 'city' }, ...more.places ?? [],
      ],
    });
    const cutOff = ({ map, places }: WorldMap) => places.filter(cell => !landOf(map, places[0]).has(cell));

    it('has land out to each of them, and leaves by the sea what is said to be there', () => {
      for (const sea of [['south', 'west'], ['south', 'west', 'east'], ['south', 'west', 'north', 'east']] as const) {
        for (let seed = 0; seed < 12; seed++) {
          const made = of(far(sea), { cellSize: 10, seed });
          expect([cutOff(made), made.problems], `${sea.join()} ${seed}`).toEqual([[], []]);
        }
      }
    });

    it('goes around an island on the way, which stays one', () => {
      const island = { places: [{ name: 'The Cairn', at: at(80, -60), kind: 'spot' }], grounds: [{ at: at(80, -60), radius: 40, island: true }] } as const;
      for (let seed = 0; seed < 12; seed++) {
        const made = of(far(['south', 'west', 'north', 'east'], island), { cellSize: 10, seed });
        expect([cutOff(made), made.problems], `seed ${seed}`).toEqual([[made.places[4]], []]);
      }
    });

    it('leaves the rocks alone in a world of islands, which has no mainland', () => {
      const rocks = [[0, 0], [0, 120], [110, 60], [-120, 40]].map(([x, y], i) => ({ name: `Rock ${i}`, at: at(x, y), kind: 'spot' as const }));
      for (const sea of [[], ['north', 'east', 'south', 'west']] as const) {
        const made = of({ sea, places: rocks, grounds: [{ at: at(0, 0), radius: 40, island: true }] }, { cellSize: 5, seed: 3 });
        expect(cutOff(made), sea.join()).toEqual(made.places.slice(1));
      }
    });

    it('has no sea that is shut in', () => {
      for (let seed = 0; seed < 12; seed++) {
        const { map } = of(far(['south', 'west', 'north', 'east']), { cellSize: 10, seed });
        const seaCells = map.cells.flatMap((look, cell) => (map.looks[look] === 'sea' ? [cell] : [])), open = new Set(seaCells.filter(cell => neighborsOf(map, cell).length < 6));
        for (const cell of open) for (const next of neighborsOf(map, cell)) if (map.looks[map.cells[next]] === 'sea') open.add(next);
        expect(open.size, `seed ${seed}`).toBe(seaCells.length);
      }
    });

    it('stays as it was when it grows, and has what came to it past the sea on some land of its own', () => {
      const cellSize = 10, world = far(['south', 'west', 'north', 'east']);
      for (let seed = 0; seed < 6; seed++) {
        const first = of(world, { cellSize, seed });
        const more: World = { ...world, places: [...world.places, { name: 'Far Isle', at: at(first.frame.right + 100, -500), kind: 'village' }] };
        const grown = of(more, { cellSize, seed, frame: [first.frame, frameFor(more, cellSize, first.frame)] });
        const isSea = (made: WorldMap) => (cell: number) => lookAt(made, cell) === 'sea';
        const [left, top] = [(first.frame.left - grown.frame.left) / cellSize, (first.frame.top - grown.frame.top) / cellSize].map(Math.round);
        const other = first.map.cells.filter((_, cell) => isSea(first)(cell) !== isSea(grown)((Math.floor(cell / first.map.cols) + top) * grown.map.cols + cell % first.map.cols + left));
        expect([cutOff(grown), other.length], `seed ${seed}`).toEqual([[grown.places[4]], 0]);
      }
    });
  });

  it('has the sea around islands alone where it is on no side, wherever on one its harbour is', () => {
    for (const [seed, x] of [0, 25, 40, 45, 52].entries()) {
      const made = of({ places: [{ name: 'Gull', at: at(x, 0), kind: 'village', bySea: true }, { name: 'The Cairn', at: at(0, 0), kind: 'spot' }, { name: 'The Needle', at: at(0, 90), kind: 'spot' }], grounds: [{ at: at(0, 0), radius: 40, island: true }] }, { cellSize: 5, seed });
      expect(made.problems).toEqual([]);
      const edge = made.map.cells.flatMap((look, cell) => (neighborsOf(made.map, cell).length < 6 ? [made.map.looks[look]] : []));
      expect(new Set(edge)).toEqual(new Set(['sea']));
      const size = landOf(made.map, made.places[1]).size;
      expect(size).toBeGreaterThan(130);
      expect(size).toBeLessThan(290);
    }
  });

  it('has water between an island and other land that is near', () => {
    for (const [seed, gap] of [20, 30, 45, 60, 20, 30, 45, 60].entries()) {
      const { map, places, problems } = of({ sea: ['north', 'east', 'south', 'west'], places: [{ name: 'Harrowgate', at: at(0, 0), kind: 'town' }, { name: 'The Cairn', at: at(140 + gap, 0), kind: 'spot' }], grounds: [{ at: at(0, 0), radius: 40 }, { at: at(140 + gap, 0), radius: 100, island: true }] }, { cellSize: 5, seed });
      expect(problems).toEqual([]);
      const island = landOf(map, places[1]);
      expect(island.has(places[0])).toBe(false);
      expect(island.size).toBeGreaterThan(800);
    }
  });

  it('leaves an island whole that is on the way of the harbour of another', () => {
    for (const seed of SEEDS) {
      const { map, places } = of({ places: [{ name: 'Gull', at: at(20, 0), kind: 'village', bySea: true }, { name: 'The Cairn', at: at(80, 0), kind: 'spot' }], grounds: [{ at: at(0, 0), radius: 25, island: true }, { at: at(80, 0), radius: 25, island: true }] }, { cellSize: 5, seed });
      const [first, second] = places.map(cell => landOf(map, cell));
      expect(first.has(places[1])).toBe(false);
      expect(second.size).toBeGreaterThan(50);
    }
  });

  it('lets the sea into a wide ground to a place that is by it, and leaves the middle of the ground dry', () => {
    for (const seed of SEEDS) {
      const { map, problems, grounds } = of({ sea: ['south'], places: [{ name: 'Harbour', at: at(0, 0), kind: 'town', bySea: true }], grounds: [{ at: at(60, 60), radius: 110 }] }, { cellSize: 5, seed });
      expect(problems).toEqual([]);
      expect(map.looks[map.cells[grounds[0]]]).not.toBe('sea');
    }
  });

  describe('by the water', () => {
    /** How many steps it is from each place to the nearest cell of `kind`, up to 20. */
    const stepsTo = (made: WorldMap, kind: string) => made.places.map(place => Array.from({ length: 20 }, (_, far) => far).find(far => looksAround(made, place, far).includes(kind)));
    const dry: WorldPlace = { name: 'The Row', at: at(40, -60), kind: 'town' };
    const seaShareOf = ({ map }: WorldMap) => map.cells.filter(look => map.looks[look] === 'sea').length / map.cells.length;

    it.each<[string, World]>([
      ['straight on', { sea: ['south'], places: [{ name: 'Saltmouth', at: at(0, 0), kind: 'city', bySea: true }, { name: 'Gull', at: at(-60, 20), kind: 'village', bySea: true }, dry] }],
      ['on a slant', { sea: ['northwest'], places: [{ name: 'Saltmouth', at: at(0, 0), kind: 'city', walled: true, bySea: true }, { name: 'Gull', at: at(-60, 90), kind: 'village', bySea: true }, dry] }],
      ['deep in a ground', { sea: ['east'], places: [{ name: 'Saltmouth', at: at(0, 0), kind: 'town', bySea: true }, dry], grounds: [{ at: at(10, 0), radius: 90 }] }],
      ['on an island', { sea: ['west'], places: [{ name: 'Saltmouth', at: at(-110, 10), kind: 'town', bySea: true }, dry], grounds: [{ at: at(-100, 0), radius: 30, island: true }] }],
    ])('has the sea right beside a harbour: %s', (_where, world) => {
      for (const seed of SEEDS) {
        const made = of(world, { cellSize: 5, seed });
        expect([made.problems, stepsTo(made, 'sea').filter((_, i) => world.places[i].bySea)], `seed ${seed}`).toEqual([[], world.places.filter(({ bySea }) => bySea).map(() => 1)]);
        expect(stepsTo(made, 'sea').at(-1) ?? 20, `seed ${seed}`).toBeGreaterThan(2);
      }
    });

    it('has no more sea for a side on a slant than for one straight on', () => {
      const harbour = (sea: World['sea']): World => ({ sea, width: 600, height: 600, places: [{ name: 'Saltmouth', at: at(0, 0), kind: 'town', bySea: true }] });
      const shares = (['north', 'northwest'] as const).map(side => SEEDS.reduce((sum, seed) => sum + seaShareOf(of(harbour([side]), { cellSize: 5, seed })), 0) / SEEDS.length);
      expect(shares[1]).toBeLessThan(shares[0] * 1.35);
    });

    it('has a harbour at the sea also where others stand at the same point', () => {
      const places = ['Saltmouth', 'The Quay', 'The Light'].map((name, i): WorldPlace => ({ name, at: at(0, 0), kind: i === 2 ? 'spot' : 'town', bySea: true }));
      for (const seed of SEEDS) expect(stepsTo(of({ sea: ['west'], places: [...places, dry] }, { cellSize: 5, seed }), 'sea').slice(0, 3), `seed ${seed}`).toEqual([1, 1, 1]);
    });

    it.each<[string, World['sea']]>([['on no side', []], ['in the north', ['north']]])('has a ship on the sea, which goes to the harbours around it: %s', (_where, sea) => {
      const places: WorldPlace[] = [{ name: 'Petrel', at: at(0, 0), kind: 'spot', bySea: true, afloat: true }, { name: 'Saltmouth', at: at(0, 120), kind: 'town', bySea: true }, { name: 'Gull', at: at(130, 30), kind: 'village', bySea: true }, { ...dry, at: at(60, 200) }];
      for (const seed of SEEDS) {
        const made = of({ sea, places }, { cellSize: 5, seed });
        expect([made.problems, stepsTo(made, 'sea').slice(0, 3)], `seed ${seed}`).toEqual([[], [0, 1, 1]]);
        expect(looksAround(made, made.places[0], 2).every(look => look === 'sea')).toBe(true);
      }
    });

    it('brings the lake that is near to a place by one, and makes a small one where none is', () => {
      const broad = { name: 'The Broad', at: at(0, 0), radius: 25 };
      const places: WorldPlace[] = [{ name: 'Reed Landing', at: at(45, 0), kind: 'town', byLake: true }, { name: 'The Mere', at: at(-30, 90), kind: 'village', byLake: true }, { name: 'The Punt', at: at(45, 8), kind: 'spot', byLake: true, afloat: true }, { ...dry, at: at(60, -90) }, { name: 'Far End', at: at(-120, 170), kind: 'village' }];
      for (const seed of SEEDS) {
        const made = of({ places, lakes: [broad], between: 'wilderness' }, { cellSize: 5, seed });
        expect([made.problems.filter(({ code }) => code !== 'moved'), stepsTo(made, 'lake').slice(0, 3)], `seed ${seed}`).toEqual([[], [1, 1, 0]]);
        expect(stepsTo(made, 'lake')[3] ?? 20).toBeGreaterThan(2);
        const lakeOf = (place: number) => { const cells = new Set(around(made, place, 1).filter(cell => lookAt(made, cell) === 'lake')); for (const cell of cells) for (const next of neighborsOf(made.map, cell)) if (lookAt(made, next) === 'lake') cells.add(next); return cells; };
        const [first, second] = [lakeOf(made.places[0]), lakeOf(made.places[1])];
        expect([first.has(made.places[2]), first.size > second.size, second.size > 5], `seed ${seed}`).toEqual([true, true, true]);
      }
    });

    const petrel: WorldPlace = { name: 'Petrel', at: at(0, 0), kind: 'spot', bySea: true, afloat: true };
    it.each<[string, World]>([
      ['in the middle of a large map', { places: [petrel, dry], width: 700, height: 700 }],
      ['just off a harbour', { places: [petrel, { name: 'Saltmouth', at: at(2, 1), kind: 'town', bySea: true }, dry], width: 700, height: 700 }],
      ['where a harbour is', { places: [petrel, { name: 'Saltmouth', at: at(0, 0), kind: 'town', bySea: true }, dry], width: 700, height: 700 }],
      ['in the middle of a land', { places: [petrel, dry], grounds: [{ at: at(0, 0), radius: 150 }] }],
      ['behind a town', { places: [petrel, { name: 'Harrowgate', at: at(0, -20), kind: 'city' }, { name: 'High Keep', at: at(0, 22), kind: 'castle' }, { name: 'The Gap', at: at(-20, 0), kind: 'pass' }, { name: 'Millbrook', at: at(21, 0), kind: 'village' }, { ...dry, at: at(60, -90) }] }],
    ])('has a ship on a sea that comes in over an edge where no side has one: %s', (_where, world) => {
      for (const seed of SEEDS) {
        const made = of(world, { cellSize: 5, seed });
        expect([made.problems, stepsTo(made, 'sea').filter((_, i) => world.places[i].bySea)], `seed ${seed}`).toEqual([[], world.places.filter(({ bySea }) => bySea).map(({ afloat }) => (afloat ? 0 : 1))]);
        const sea = new Set([made.places[0]]);
        for (const cell of sea) for (const next of neighborsOf(made.map, cell)) if (lookAt(made, next) === 'sea') sea.add(next);
        const { cols, rows } = made.map;
        expect([...sea].some(cell => [0, cols - 1].includes(cell % cols) || [0, rows - 1].includes(Math.floor(cell / cols))), `seed ${seed}`).toBe(true);
      }
    });

    it('has a ship in the middle of a lake of its own where none is near, which is that of a village beside it too', () => {
      const places: WorldPlace[] = [{ name: 'The Punt', at: at(0, 0), kind: 'spot', byLake: true, afloat: true }, { name: 'Reed Landing', at: at(25, 5), kind: 'village', byLake: true }, { ...dry, at: at(60, -90) }];
      for (const seed of SEEDS) {
        const made = of({ places, between: 'wilderness', width: 400, height: 400 }, { cellSize: 5, seed });
        expect([made.problems, apart(between(made, 0, 1, 5), places[1].at) < 10, looksAround(made, made.places[0], 1).every(look => look === 'lake')], `seed ${seed}`).toEqual([[], true, true]);
        const lake = new Set([made.places[0]]);
        for (const cell of lake) for (const next of neighborsOf(made.map, cell)) if (lookAt(made, next) === 'lake') lake.add(next);
        expect(neighborsOf(made.map, made.places[1]).some(cell => lake.has(cell)), `seed ${seed}`).toBe(true);
      }
    });

    it.each<[string, number, boolean, string]>([['is put on the sea around a small one', 50, true, 'moved'], ['stays on land on a large one', 120, false, 'not-by-sea']])('tells of a ship that is said to be in the middle of an island, which %s', (_what, radius, isAfloat, code) => {
      for (const seed of SEEDS) {
        const made = of({ sea: ['south'], places: [petrel, { ...dry, at: at(300, -60) }], grounds: [{ at: at(0, 0), radius, island: true }] }, { cellSize: 5, seed });
        expect([lookAt(made, made.places[0]) === 'sea', made.problems.flatMap(problem => (problem.name === 'Petrel' ? [problem.code] : []))], `seed ${seed}`).toEqual([isAfloat, [code]]);
      }
    });
  });

  it('makes no sea of a bay that other land lies across', () => {
    const { map, problems } = of({ sea: ['south'], places: [{ name: 'Landlocked', at: at(0, 0), kind: 'town', bySea: true }], lakes: [{ name: 'The Broad', at: at(0, 130), radius: 80 }] }, { cellSize: 5 });
    expect(problems.map(sentenceOf)).toEqual(['Landlocked is not by the sea.']);
    const seaCells = map.cells.flatMap((look, cell) => (map.looks[look] === 'sea' ? [cell] : []));
    const reached = new Set(seaCells.filter(cell => cell >= map.cells.length - map.cols));
    for (const cell of reached) for (const next of neighborsOf(map, cell)) if (map.looks[map.cells[next]] === 'sea') reached.add(next);
    expect(reached.size).toBe(seaCells.length);
  });

  it('throws for what makes no sense, and says where it is', () => {
    const [city] = COUNTRY.places;
    const wrong = (world: Partial<World>, cellSize = 5) => () => of({ places: [city], ...world }, { cellSize });
    expect(wrong({ places: [] })).toThrow('`places` is []; it takes at least one.');
    expect(wrong({ places: [city, { ...city, at: at(NaN, 0) }] })).toThrow('`places[1].at`');
    expect(wrong({ places: [{ ...city, kind: 'metropolis' as 'city' }] })).toThrow('`places[0].kind` is "metropolis"; it takes one of city, town');
    expect(wrong({ grounds: [{ at: at(0, 0), radius: 5, height: 2 }] })).toThrow('`grounds[0].height` is 2; it takes a number from 0 to 1.');
    expect(wrong({ grounds: [{ at: at(0, 0), radius: 5, cover: { radius: 0, past: [] } }] })).toThrow('`grounds[0].cover.radius` is 0; it takes a number over 0.');
    expect(wrong({ grounds: [{ at: at(0, 0), radius: 5, island: true, cover: { radius: 5, past: [] } }] })).toThrow('it takes none where it is an island');
    expect(wrong({ grounds: [{ at: at(0, 0), radius: 5, cover: { radius: 5 } as never }] })).toThrow('`grounds[0].cover.past` is undefined; it takes a list of points.');
    expect(wrong({ grounds: [{ at: at(0, 0), radius: 5, cover: { radius: 5, past: [at(0, NaN)] } }] })).toThrow('`grounds[0].cover.past[0]`');
    expect(wrong({ lakes: [{ name: 'a', at: at(0, 0), radius: 0 }] })).toThrow('`lakes[0].radius`');
    expect(wrong({ rivers: [{ name: 'a', through: [] }] })).toThrow('`rivers[0].through`');
    expect(wrong({ sea: ['up' as 'north'] })).toThrow('`sea[0]`');
    expect(wrong({ lakes: [{ name: 'a', at: at(0, 0), radius: Infinity }] })).toThrow('`lakes[0].radius` is Infinity');
    expect(wrong({ climate: { temperature: 2, moisture: 0, mountains: 0 } })).toThrow('`climate.temperature` is 2; it takes a number from 0 to 1.');
    expect(wrong({}, 0)).toThrow('`cellSize` is 0');
    expect(wrong({}, Infinity)).toThrow('`cellSize` is Infinity');
    for (const [more, message] of [[{ villages: -1 }, '`villages` is -1'], [{ streams: 2.5 }, '`streams` is 2.5'], [{ seed: NaN }, '`seed` is NaN'], [{ scale: 'town' as 'village' }, '`scale` is "town"; it takes one of region, village.']] as const) expect(() => of(COUNTRY, { cellSize: 5, ...more })).toThrow(message);
    expect(wrong({ width: 1e6 }, 1)).toThrow('Take a larger one.');
  });
});
