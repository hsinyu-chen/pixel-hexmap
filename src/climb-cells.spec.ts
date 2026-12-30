import { describe, expect, it } from 'vitest';
import { CLIMB_ROOM, ClimbCells } from './climb-cells.js';
import { cellsIn } from './hex-layout.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import { scenesOf, type HexScene } from './hex-scene.js';
import { letterMap, seenAs } from './testing/letter-map.js';
import { MOUNTAIN_LOOKS as LOOKS, cellsOf, partAround, wildMountains } from './testing/mountain-ways.js';
import { hash } from './tile-noise.js';

const LETTERS = Object.keys(LOOKS);

const sceneOf = (map: HexMap): HexScene => scenesOf(map)(12);

/** `rows` with `^` for each cell that climbs. */
function climbing(rows: readonly string[], looks = LOOKS): string[] {
  const cells = cellsOf(sceneOf(letterMap(rows, looks)));
  return rows.map((row, r) => [...row].map((letter, c) => (cells.climbs(r * row.length + c) ? '^' : letter)).join(''));
}

describe('a cell of a way or a water', () => {
  it.each<[string, readonly string[], readonly string[]]>([
    ['more than half of the land beside it is mountains', ['mmmmmm', 'rrrrrr', 'gmgmgm'], ['mmmmmm', '^^^^^^', 'gmgmgm']],
    ['higher mountains are among them', ['mmmMMM', 'wwwwww', 'gMgmgM'], ['mmmMMM', '^^^^^^', 'gMgmgM']],
    ['what is not seen does not count', ['mmmmmm', 'rrrrrr', 'g.g.g.'], ['mmmmmm', '^^^^^r', 'g.g.g.']],
    ['another way beside it does not count', ['mgmgmg', 'rrrrrr', 'mtmtmt'], ['mgmgmg', '^^^^^r', 'm^m^mt']],
    ['a flat way beside it does not count', ['mgmgmg', 'rrrrrr', 'msmsms'], ['mgmgmg', '^^^^^r', 'msmsms']],
    ['a river beside it does not count', ['mgmgmg', 'rrrrrr', 'mwmwmw'], ['mgmgmg', '^^^^^r', 'mwmwmw']],
    ['a lake says that it does', ['mmmmmm', 'nnnnnn', 'mmmmmm'], ['mmmmmm', '^^^^^^', 'mmmmmm']],
    ['its water parts into three cells that all touch', ['mmmmmm', 'mmwwmm', 'mmmwmm', 'mmmmmm'], ['mmmmmm', 'mm^^mm', 'mmm^mm', 'mmmmmm']],
    ['three waters meet in four cells side by side', ['mmmmmmm', 'mmmwmmm', 'mmmwmmm', 'mmmwwmm', 'mmwwwmm', 'mmwmwmm', 'mmwmwmm', 'mmmmmmm'], ['mmmmmmm', 'mmm^mmm', 'mmm^mmm', 'mmm^^mm', 'mm^^^mm', 'mm^m^mm', 'mm^m^mm', 'mmmmmmm']],
    ['one more is as good', ['mmmmm', 'ggrrg', 'mmmmm'], ['mmmmm', 'gg^^g', 'mmmmm']],
  ])('climbs where %s', (_where, rows, climbed) => {
    expect(climbing(rows)).toEqual(climbed);
  });

  it.each<[string, readonly string[]]>([
    ['half of the land beside it is something else', ['mmmmmm', 'rrrrrr', 'gggggg']],
    ['half of the land beside it is a lake', ['mgmgmg', 'rrrrrr', 'mlmlml']],
    ['a single mountain is all that is seen beside it', ['.m...m', 'rrrrrr', '......']],
    ['the hills beside it are as high as mountains', ['hhhhhh', 'rrrrrr', 'hhhhhh', 'gggggg', 'mmmmmm']],
    ['it is a pass of one cell', ['mmmmm', 'ggrgg', 'mmmmm']],
    ['its look is to stay level', ['mmmmmm', 'ssssss', 'mmmmmm']],
    ['it is a lake', ['mmmmmm', 'llllll', 'mmmmmm']],
    ['four cells of water lie side by side', ['mmmmmm', 'mmmmmm', 'mmwwmm', 'mmwwmm', 'mmmmmm', 'mmmmmm']],
    ['the water is two cells wide', ['mmmmm', 'wwwww', 'wwwww', 'mmmmm']],
  ])('is flat where %s', (_where, rows) => {
    expect(climbing(rows)).toEqual(rows);
  });

  it('is flat where a river is a pond of four cells on its way, and climbs before and after that', () => {
    const rows = ['mmmmmmm', 'mmwmmmm', 'mmwmmmm', 'mmmwwmm', 'mmmwwmm', 'mmmmwmm', 'mmmmwmm', 'mmmmmmm'];
    expect(climbing(rows)).toEqual(['mmmmmmm', 'mm^mmmm', 'mm^mmmm', 'mmmwwmm', 'mmmwwmm', 'mmmm^mm', 'mmmm^mm', 'mmmmmmm']);
  });

  it('goes by its own look, also beside another of the same ground', () => {
    const rows = ['mmmmm', 'rrrrr', 'mmmmm', 'sssss', 'mmmmm'];
    const { ground } = sceneOf(letterMap(rows, LOOKS));
    expect(ground[5]).toBe(ground[15]);
    expect(climbing(rows)).toEqual(['mmmmm', '^^^^^', 'mmmmm', 'sssss', 'mmmmm']);
    expect(climbing(['mmmmmmmm', 'rrrsrrrr', 'mmmmmmmm'])).toEqual(['mmmmmmmm', '^^^s^^^^', 'mmmmmmmm']);
  });
});

describe('a gap in a way that climbs', () => {
  it.each<[string, readonly string[], string]>([
    ['is closed where it is one cell', ['mmmgmmmm', 'rrrrrrrr', 'mmmmgmmm'], '^^^^^^^^'],
    ['is closed without any mountain in sight beside it', ['mmm..mmm', 'rrrrrrrr', 'mmm..mmm'], '^^^^^^^^'],
    ['stays where it is two cells', ['mmmmgmmm', 'rrrrrrrr', 'mmmmgmmm'], '^^^rr^^^'],
    ['stays where the look of the cell is to be level', ['mmmgmmmm', 'rrrsrrrr', 'mmmmgmmm'], '^^^s^^^^'],
    ['stays where the cell is of another way', ['mmmgmmmm', 'rrrtrrrr', 'mmmmgmmm'], '^^^t^^^^'],
    ['stays where a wall goes through', ['mmxmm', 'rrrrr', 'mmmxm'], '^^r^^'],
    ['stays where a gate is', ['mmxmm', 'rrGrr', 'mmmxm'], '^^G^^'],
  ])('%s', (_what, rows, climbed) => {
    expect(climbing(rows)[1]).toBe(climbed);
  });
});

describe('a river that a way goes over', () => {
  it('climbs under a way that does', () => {
    expect(climbing(['mmwmm', 'mmwmm', 'rrrrr', 'mmwmm', 'mmwmm'])).toEqual(['mm^mm', 'mm^mm', '^^^^^', 'mm^mm', 'mm^mm']);
  });

  it.each([['a way', 'sssss'], ['a wall', 'xxxxx'], ['a gate in a wall', 'xxGxx']])('is flat on both sides of %s that is', (_what, over) => {
    expect(climbing(['mmwmm', 'mmwmm', over, 'mmwmm', 'mmwmm'])).toEqual(['mm^mm', 'mmwmm', over, 'mmwmm', 'mm^mm']);
  });

  it('is flat where a single cell of it lies between two ways, which are flat for it', () => {
    expect(climbing(['mmmwmm', 'mmmwmm', 'rrrrrr', 'mmmwmm', 'rrrrrr', 'mmmwmm', 'mmmwmm'])).toEqual(['mmm^mm', 'mmmwmm', '^^^rrr', 'mmmwmm', '^^^rrr', 'mmmwmm', 'mmm^mm']);
  });

  it('has a way climb whose water goes under something flat next', () => {
    expect(climbing(['mmwmm', 'mmwmm', 'rrrrr', 'mmwmm', 'mmwmm', 'mmwmm', 'mmwmm'])).toEqual(['mm^mm', 'mm^mm', '^^^^^', 'mm^mm', 'mm^mm', 'mm^mm', 'mm^mm']);
    expect(climbing(['mmwmm', 'mmwmm', 'rrrrr', 'mmwmm', 'mmwmm', 'xxxxx', 'mmwmm'])).toEqual(['mm^mm', 'mm^mm', '^^^^^', 'mm^mm', 'mmwmm', 'xxxxx', 'mmwmm']);
  });

  it('climbs beside a way that is flat but does not cross it', () => {
    expect(climbing(['mmmmmm', 'wwwwww', 'ssssss', 'mmmmmm'])).toEqual(['mmmmmm', '^^^^^w', 'ssssss', 'mmmmmm']);
  });

  it('climbs where it goes around the end of one', () => {
    expect(climbing(['mmmmmw', 'mmmmwm', 'mmmwmm', 'mwwmmm', 'mwmmmm'])).toEqual(['mmmmm^', 'mmmm^m', 'mmm^mm', 'm^^mmm', 'm^mmmm']);
    expect(climbing(['mmmmmw', 'mmmmwm', 'rrrwmm', 'mwwmmm', 'mwmmmm'])).toEqual(['mmmmm^', 'mmmm^m', '^^^^mm', 'm^^mmm', 'm^mmmm']);
  });

  it('has the way flat where its look is to stay level, whichever way it runs', () => {
    expect(climbing(['mmmlmmm', 'rrrrrrr', 'mmlmmmm'])).toEqual(['mmmlmmm', '^^r^^^^', 'mmlmmmm']);
    expect(climbing(['mmmlmmm', 'rrrrrrr', 'mmmlmmm'])).toEqual(['mmmlmmm', '^^rr^^^', 'mmmlmmm']);
  });

  it('has the way flat where it is wider than a cell on one side', () => {
    expect(climbing(['mmwwmm', 'mmwwmm', 'rrrrrr', 'mwmmmm', 'mwmmmm'])).toEqual(['mmwwmm', 'mmwwmm', '^^r^^^', 'mwmmmm', 'm^mmmm']);
  });
});

describe('a cell beside a bridge', () => {
  const WITH_BRIDGE = { ...LOOKS, b: 'bridge' as const };

  it('is flat where it is a river, and climbs where it is the way that comes to the bridge', () => {
    expect(climbing(['mmwmm', 'mmwmm', 'rrbrr', 'mmwmm', 'mmwmm'], WITH_BRIDGE)).toEqual(['mm^mm', 'mmwmm', '^^b^^', 'mmwmm', 'mm^mm']);
  });

  it('goes by the land beside it without the bridge', () => {
    expect(climbing(['mmmmm', 'gmgmm', 'rrbbr', 'rmmmm', 'mmmmm'], WITH_BRIDGE)[2][1]).toBe('^');
    expect(climbing(['mmmmm', 'gmgmm', 'rrggr', 'rmmmm', 'mmmmm'], WITH_BRIDGE)[2][1]).toBe('r');
  });
});

describe('the scene with mountains where something climbs', () => {
  it('has the highest of those beside a cell in it, and all else as it was', () => {
    const rows = ['mmmMmm', 'rrrrrr', 'ggmmmg', '......'];
    const scene = sceneOf(letterMap(rows, LOOKS));
    const before = structuredClone([scene.terrain, scene.ground]);
    const { risen } = cellsOf(scene);
    const lettersOf = (list: Int16Array) => rows.map((row, r) => [...row].map((_, c) => LETTERS[list[r * row.length + c]] ?? '.').join(''));
    expect(lettersOf(risen.terrain)).toEqual(['mmmMmm', 'rmMMmr', 'ggmmmg', '......']);
    const climbs = (cell: number) => cell > 6 && cell < 11;
    for (const list of ['land', 'ground', 'under'] as const) expect([...risen[list]]).toEqual(Array.from(scene[list], (of, cell) => (climbs(cell) ? scene.land[0] : of)));
    expect([scene.terrain, scene.ground]).toEqual(before);
    expect(risen.under).toBe(risen.ground);
  });

  it('has the mountains of the cells beside a gap where there are none in sight', () => {
    const { risen } = cellsOf(sceneOf(letterMap(['mmm..MMM', 'rrrrrrrr', 'mmm..MMM'], LOOKS)));
    expect([...risen.terrain.slice(8, 16)].map(of => LETTERS[of]).join('')).toBe('mmmMMMMM');
  });

  it('has no peaks in it that stand along a way', () => {
    const rows = ['mmmmm', 'ppppp', 'mmmmm'];
    const scene = sceneOf(letterMap(rows, LOOKS));
    expect(climbing(rows)[1]).toBe('^^^^^');
    expect([...cellsOf(scene).risen.terrain]).toEqual(Array(15).fill(0));
  });

  it('is the scene itself where nothing climbs', () => {
    const scene = sceneOf(letterMap(['mmmmm', 'sssss', 'mgrgm', 'mmmmm'], LOOKS));
    expect(cellsOf(scene).risen).toBe(scene);
  });

  it('is nothing to ask for without mountains, without anything that climbs, or from far away', () => {
    const [flat, hilly, mountains] = [['mmm', 'sss'], ['hhh', 'rrr'], ['mmm', 'rrr']].map(rows => letterMap(rows, Object.fromEntries([...new Set(rows.join(''))].map(letter => [letter, LOOKS[letter]]))));
    const isNothing = (map: HexMap, side: number) => ClimbCells.of(scenesOf(map)(side), null) === null;
    expect([isNothing(flat, 24), isNothing(hilly, 24), isNothing(mountains, 24), isNothing(mountains, 6)]).toEqual([true, true, false, true]);
  });
});

describe('a part of a map', () => {
  it('has the same cells climb as all of the map, with as many cells around it as they go by', () => {
    let climbed = 0;
    for (let seed = 0; seed < 12; seed++) {
      const whole = sceneOf(wildMountains(seed, 44, 41));
      const [all, { risen }] = [cellsOf(whole), cellsOf(whole)];
      for (let at = 0; at < 120; at++) {
        const cell = Math.floor(hash(at, 6, seed) * whole.terrain.length);
        if (!whole.looks[whole.terrain[cell]]?.climbs) continue;
        const [part, here] = partAround(whole, cell, CLIMB_ROOM);
        const own = cellsOf(part);
        expect(own.climbs(here), `${cell} of ${seed}`).toBe(all.climbs(cell));
        expect(own.risen.terrain[here], `${cell} of ${seed}`).toBe(risen.terrain[cell]);
        if (all.climbs(cell)) climbed++;
      }
    }
    expect(climbed).toBeGreaterThan(80);
  });

  it('needs all of those cells where bridges and gaps follow each other', () => {
    const rows = ['mmmmmmmmmmmm', 'mmmmmwmmmmmm', 'mmmmmmwrmmmm', 'mmmmmgrmmmmm', 'mmmmmwwrmmmm', 'mmmmmwmrwwmm', 'mmmmmmwwrmmm', 'mmmmmmgwmmmm', 'mmmmmmmmwmmm', 'mmmmmmmwwwmm', 'mmmmmmmmwmmm', 'mmmmmmmmwmmm', 'mmmmmmmmmmmm'];
    const whole = sceneOf(letterMap(rows, LOOKS));
    const climbsWith = (room: number) => {
      const [part, cell] = partAround(whole, 2 * 12 + 6, room);
      return cellsOf(part).climbs(cell);
    };
    expect([cellsOf(whole).climbs(2 * 12 + 6), climbsWith(CLIMB_ROOM), climbsWith(CLIMB_ROOM - 1)]).toEqual([true, true, false]);
  });
});

describe('how far inside the mountains a cell is', () => {
  it('grows with the way to all that is no mountain, whatever kind of mountain and way is between', () => {
    const cells = cellsOf(sceneOf(letterMap(['gmmmmmmm', 'gmmmmmmm', 'gmMmMmMm', 'grrrrrrr', 'gmMmMmMm', 'gmmmmmmm', 'gmmmmmmm'], LOOKS)));
    const inside = [25, 26, 27, 28].map(cell => cells.insideOf(cell));
    expect(inside[0]).toBeCloseTo((0.5 - 0.35) / 1.4, 9);
    expect(inside[1]).toBeGreaterThan(inside[0]);
    expect(inside.slice(2)).toEqual([1, 1]);
  });
});

describe('a cell that climbs', () => {
  it('goes on to do so whatever other mountains come into sight', () => {
    let climbed = 0;
    for (let seed = 20; seed < 26; seed++) {
      const map = wildMountains(seed, 24, 22);
      const isMountain = (cell: number) => 'mM'.includes(LETTERS[map.cells[cell]] ?? '.');
      const cells = Array.from(map.cells, (_, cell) => cell);
      const hidden = cells.filter(isMountain).sort((a, b) => hash(a, 7, seed) - hash(b, 7, seed));
      const seen = new Set(cells.filter(cell => !isMountain(cell) && map.cells[cell] !== UNSEEN));
      let before: number[] = [];
      while (hidden.length > 0) {
        hidden.splice(0, 5).forEach(cell => seen.add(cell));
        const now = cellsOf(sceneOf(seenAs(map, seen)));
        expect(before.filter(cell => !now.climbs(cell))).toEqual([]);
        before = cells.filter(cell => now.climbs(cell));
      }
      climbed += before.length;
    }
    expect(climbed).toBeGreaterThan(150);
  });

  it('are found in a rectangle, also one past the map, as if each cell in it was looked at', () => {
    let some = 0;
    for (const [seed, room] of [[61, 0], [62, 4], [63, 9]]) {
      const map = wildMountains(seed, 60, 44);
      // Nothing climbs in the west of it.
      const whole = sceneOf({ ...map, cells: Array.from(map.cells, (of, cell) => (cell % 60 < 30 ? 0 : of)) });
      const [scene] = partAround(whole, 22 * 60 + 30, 30 - room);
      const cells = cellsOf(scene);
      for (let i = 0; i < 200; i++) {
        const [west, north] = [hash(i, 1, seed) * 66 - 4, hash(i, 2, seed) * 50 - 4];
        const rect = { west, north, east: west + 9 * hash(i, 3, seed), south: north + 7 * hash(i, 4, seed) };
        const found = cells.near(rect, cell => [cell]);
        expect(found).toEqual(cellsIn(scene, rect).filter(cell => cells.climbs(cell)));
        some += found.length;
      }
    }
    expect(some).toBeGreaterThan(500);
  });
});
