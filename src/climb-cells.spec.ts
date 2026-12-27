import { describe, expect, it } from 'vitest';
import { CLIMB_ROOM, ClimbCells } from './climb-cells.js';
import { colIn, numberIn, rowIn } from './hex-layout.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import { scenesOf, type HexScene } from './hex-scene.js';
import type { Look } from './looks.js';
import { partOf } from './scene-part.js';
import { letterMap, seenAs } from './testing/letter-map.js';
import { Bands } from './tile-bands.js';
import { hash, noise } from './tile-noise.js';

/** Mountains, and higher ones; hills as high as they get; ways, waters and what they meet, `s` and `l` flat ones with the ground of `r` and `n`; a way with peaks of its own. */
const LOOKS: Readonly<Record<string, Look>> = {
  m: 'mountain', M: { kind: 'mountain', size: 'large' }, h: { kind: 'hills', size: 'large' }, g: 'grass',
  r: { kind: 'road', climb: 'natural' }, s: { kind: 'road', climb: 'level' }, t: { kind: 'track', climb: 'natural' },
  w: { kind: 'river', climb: 'natural' }, l: 'lake', n: { kind: 'lake', climb: 'natural' }, x: 'wall', G: 'gate',
  p: { ground: { base: '#806040', layers: [] }, height: 3, liquid: false, strip: { width: 4 }, climb: 'natural', props: [{ name: 'heap', amount: 4, width: 24, height: 20, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 24, h: 20, color: '#707070' }] }] },
};
const LETTERS = Object.keys(LOOKS);

const sceneOf = (map: HexMap): HexScene => scenesOf(map)(12);
const cellsOf = (scene: HexScene) => ClimbCells.of(scene, Bands.of(scene))!;

/** `rows` with `^` for each cell that climbs. */
function climbing(rows: readonly string[]): string[] {
  const cells = cellsOf(sceneOf(letterMap(rows, LOOKS)));
  return rows.map((row, r) => [...row].map((letter, c) => (cells.climbs(r * row.length + c) ? '^' : letter)).join(''));
}

describe('a cell of a way or a water', () => {
  it.each<[string, readonly string[], readonly string[]]>([
    ['more than half of the land beside it is mountains', ['mmmmmm', 'rrrrrr', 'gmgmgm'], ['mmmmmm', '^^^^^^', 'gmgmgm']],
    ['higher mountains are among them', ['mmmMMM', 'wwwwww', 'gMgmgM'], ['mmmMMM', '^^^^^^', 'gMgmgM']],
    ['what is not seen does not count', ['mmmmmm', 'rrrrrr', 'g.g.g.'], ['mmmmmm', '^^^^^r', 'g.g.g.']],
    ['another way beside it does not count', ['mgmgmg', 'rrrrrr', 'mtmtmt'], ['mgmgmg', '^^^^^r', 'm^m^mt']],
    ['a flat way beside it does not count', ['mgmgmg', 'rrrrrr', 'msmsms'], ['mgmgmg', '^^^^^r', 'msmsms']],
    ['a river beside it does not count', ['mgmgmg', 'rrrrrr', 'mwmwmw'], ['mgmgmg', '^^^^^r', 'm^m^mw']],
    ['a lake says that it does', ['mmmmmm', 'nnnnnn', 'mmmmmm'], ['mmmmmm', '^^^^^^', 'mmmmmm']],
    ['its water parts into three cells that all touch', ['mmmmmm', 'mmwwmm', 'mmmwmm', 'mmmmmm'], ['mmmmmm', 'mm^^mm', 'mmm^mm', 'mmmmmm']],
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
    ['the water is two cells wide', ['mmmmm', 'wwwww', 'wwwww', 'mmmmm']],
  ])('is flat where %s', (_where, rows) => {
    expect(climbing(rows)).toEqual(rows);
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

  it('is flat on both sides of a way that is', () => {
    expect(climbing(['mmwmm', 'mmwmm', 'sssss', 'mmwmm', 'mmwmm'])).toEqual(['mm^mm', 'mmwmm', 'sssss', 'mmwmm', 'mm^mm']);
  });

  it('climbs beside a way that is flat but does not cross it', () => {
    expect(climbing(['mmmmmm', 'wwwwww', 'ssssss', 'mmmmmm'])).toEqual(['mmmmmm', '^^^^^w', 'ssssss', 'mmmmmm']);
  });

  it('is flat where it goes around the end of one, as wide as both are', () => {
    expect(climbing(['mmmmmw', 'mmmmwm', 'mmmwmm', 'mwwmmm', 'mwmmmm'])).toEqual(['mmmmm^', 'mmmm^m', 'mmm^mm', 'm^^mmm', 'm^mmmm']);
    expect(climbing(['mmmmmw', 'mmmmwm', 'rrrwmm', 'mwwmmm', 'mwmmmm'])).toEqual(['mmmmm^', 'mmmm^m', '^^^wmm', 'mwwmmm', 'mwmmmm']);
  });

  it('has the way flat where its look is to stay level, whichever way it runs', () => {
    expect(climbing(['mmmlmmm', 'rrrrrrr', 'mmlmmmm'])).toEqual(['mmmlmmm', '^^r^^^^', 'mmlmmmm']);
    expect(climbing(['mmmlmmm', 'rrrrrrr', 'mmmlmmm'])).toEqual(['mmmlmmm', '^^rr^^^', 'mmmlmmm']);
  });

  it('has the way flat where it is wider than a cell on one side', () => {
    expect(climbing(['mmwwmm', 'mmwwmm', 'rrrrrr', 'mwmmmm', 'mwmmmm'])).toEqual(['mmwwmm', 'mmwwmm', '^^r^^^', 'mwmmmm', 'm^mmmm']);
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

/** Mountains with much running through them that turns, meets and ends at every second cell or so, and a wall, a lake and a dark cell here and there. */
function wild(seed: number, cols: number, rows: number): HexMap {
  const letterAt = (cell: number) => {
    const [col, row] = [cell % cols, Math.floor(cell / cols)];
    if (hash(cell, 1, seed) < 0.45 * noise(col / 6, row / 6, seed) + 0.1) return 'rrrrrrwwwwwwwwtsslnxxG'[Math.floor(hash(cell, 2, seed) * 22)];
    return hash(cell, 3, seed) < 0.78 ? 'mM'[Math.floor(hash(cell, 4, seed) * 2)] : 'gh.'[Math.floor(hash(cell, 5, seed) * 3)];
  };
  return letterMap(Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_, col) => letterAt(row * cols + col)).join('')), LOOKS);
}

describe('a part of a map', () => {
  it('has the same cells climb as all of the map, with as many cells around it as they go by', () => {
    let climbed = 0;
    for (let seed = 0; seed < 12; seed++) {
      const whole = sceneOf(wild(seed, 44, 41));
      const [all, { risen }] = [cellsOf(whole), cellsOf(whole)];
      for (let at = 0; at < 120; at++) {
        const cell = Math.floor(hash(at, 6, seed) * whole.terrain.length);
        if (!whole.looks[whole.terrain[cell]]?.climbs) continue;
        const [col, row] = [colIn(whole, cell), rowIn(whole, cell)];
        const part = partOf(whole, { west: col - CLIMB_ROOM, north: row - CLIMB_ROOM, east: col + CLIMB_ROOM, south: row + CLIMB_ROOM });
        const [own, here] = [cellsOf(part), numberIn(part, col, row)];
        expect(own.climbs(here), `${col},${row} of ${seed}`).toBe(all.climbs(cell));
        expect(own.risen.terrain[here], `${col},${row} of ${seed}`).toBe(risen.terrain[cell]);
        if (all.climbs(cell)) climbed++;
      }
    }
    expect(climbed).toBeGreaterThan(80);
  });

  it('needs more than four cells around one where a gap, a bridge and a bend of a river follow each other', () => {
    const whole = sceneOf(letterMap(['mmmmmmmmm', 'mmmmmmmmm', 'mmmmwmmmm', 'mmmrmmmmm', 'mmmwmmmmm', 'mmlrmmmmm', 'mmmrwmmmm', 'mmwmmmmmm', 'mmmmmmmmm'], LOOKS));
    const climbsWith = (room: number) => {
      const part = partOf(whole, { west: 4 - room, north: 2 - room, east: 4 + room, south: 2 + room });
      return cellsOf(part).climbs(numberIn(part, 4, 2));
    };
    const climbs = cellsOf(whole).climbs(2 * 9 + 4);
    expect([climbsWith(4), climbsWith(CLIMB_ROOM)]).toEqual([!climbs, climbs]);
  });
});

describe('a cell that climbs', () => {
  it('goes on to do so whatever other mountains come into sight', () => {
    let climbed = 0;
    for (let seed = 20; seed < 26; seed++) {
      const map = wild(seed, 24, 22);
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
});
