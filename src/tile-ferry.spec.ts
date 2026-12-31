import { describe, expect, it } from 'vitest';
import type { BridgePiece } from './bridge-paint.js';
import { CLOSE, FAR_VIEWS } from './far-view.js';
import { colIn, extentOf, numberIn, rowIn } from './hex-layout.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import { insideOf, scenesOf, wholeBox, type HexScene } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { partOf } from './scene-part.js';
import { STYLE_IDS } from './styles.js';
import { bridgeInMountains, mapWithBridges, mapWithFerries } from './testing/bridge-maps.js';
import { letterMap, type At } from './testing/letter-map.js';
import { LEVELS, otherBlocks } from './testing/part-pictures.js';
import { changedBetween, firstDifference, wholePicture } from './testing/picture-compare.js';
import { Land } from './tile-land.js';
import { hash } from './tile-noise.js';
import { mapPainter } from './tile-paint.js';

const LOOKS: Readonly<Record<string, TerrainLook>> = { '.': 'plain', '~': 'river', s: 'sea', l: 'lake', '=': 'road', '#': 'wall', F: 'ferry', B: 'bridge', '^': 'mountain' };
const SIDE_NAMES = ['east', 'southeast', 'southwest', 'west', 'northwest', 'northeast'];
const mapOf = (rows: readonly string[], keepClear: readonly At[] = []) => letterMap(rows, LOOKS, keepClear);
const landOf = (map: HexMap, { side, view } = FAR_VIEWS[0]) => new Land(scenesOf(map)(side, view));
/** The sides that the ferries of a map have a jetty at, the one with the boat first. */
const jettiesOf = (...rows: readonly string[]) => scenesOf(mapOf(rows))(24).bridges.map(({ cell, ways }) => `${cell % rows[0].length},${Math.floor(cell / rows[0].length)}: ${ways.map(({ side }) => SIDE_NAMES[side]).join(', ')}`);
/** The pictures of a ferry in the only cell of `map` that has one: its jetties and, last, its boat. */
const piecesOf = (land: Land) => land.bridges!.stretchesIn(extentOf(land.scene))[0].pieces();
/** Rows with the `F` as `letter`. */
const withFor = (rows: readonly string[], letter: string) => rows.map(row => row.replaceAll('F', letter));

describe('where a ferry lands', () => {
  it('has a jetty on either bank of a river, where the road comes to it, and its boat at the one in the north', () => {
    expect(jettiesOf('..=..', '..=..', '~~F~~', '..=..', '.=...')).toEqual(['2,2: northeast, southeast']);
    expect(jettiesOf('..~..', '..~..', '==F==', '..~..', '..~..')).toEqual(['2,2: east, west']);
  });

  it('has one on the shore of a sea alone, and its boat at the one that a road comes to', () => {
    expect(jettiesOf('..=..', '..=..', 'ssFss', 'sssss')).toEqual(['2,2: northeast']);
    expect(jettiesOf('.....', '.....', '~~F~~', '..=..', '.=...')).toEqual(['2,2: southeast, northwest']);
  });

  it('has it in the middle of a shore without a way, on the edge of a wall only where there is nothing else', () => {
    expect(jettiesOf('.....', '...ss', '..Fss', '...ss', '.....')).toEqual(['2,2: west']);
    expect(jettiesOf('.....', '.....', '~~F~~', '.....', '.....')).toEqual(['2,2: northwest, southwest']);
    expect(jettiesOf('.....', '.#...', '~~F~~', '.....', '.....')).toEqual(['2,2: northeast, southwest']);
  });

  it('has none where nobody saw a shore, past the edge of the map and on the water', () => {
    expect(jettiesOf('?????', '?????', '~~F~~', '.....', '.....')).toEqual(['2,2: southwest']);
    expect(jettiesOf('~F~', '...')).toEqual(['1,0: southwest']);
    expect(jettiesOf('sss', 'sFs', 'sss')).toEqual(['1,1: ']);
    expect(jettiesOf('sss', 'sFB', 'sss')[0]).toBe('1,1: ');
  });

  it('has two beside each other each at a shore of its own', () => {
    expect(jettiesOf('.....', '.=...', '~~F~~', '~F~~~', '.=...', '.....')).toEqual(['2,2: northwest', '1,3: southwest']);
    expect(jettiesOf('.....', '.....', '~FF~~', '.....', '.....')).toEqual(['1,2: northwest, southwest', '2,2: northwest, southwest']);
  });
});

describe('the water of a ferry', () => {
  /** What the cells of a map show, but for which of its looks a ferry has. */
  const groundsOf = ({ terrain, land, ground, under }: HexScene) => [terrain, land, ground, under].map(list => [...list]);

  it.each([['river', '~'], ['sea', 's'], ['lake', 'l']])('is that of the %s it is in', (_, water) => {
    const rows = ['..=..', '..=..', '~~F~~', '..=..', '.=...'].map(row => row.replaceAll('~', water));
    expect(groundsOf(scenesOf(mapOf(rows))(24))).toEqual(groundsOf(scenesOf(mapOf(withFor(rows, water)))(24)));
  });

  it('is the one that more of is beside it, through others beside each other too, and its own on dry land', () => {
    const lookAt = (rows: readonly string[], [col, row]: At) => Object.keys(LOOKS)[scenesOf(mapOf(rows))(24).terrain[row * rows[0].length + col]];
    expect(lookAt(['.ss..', '.sF~~', '.....'], [2, 1])).toBe('s');
    expect(lookAt(['.....', '~FFF.', '.....'], [3, 1])).toBe('~');
    expect(lookAt(['.....', '..F..', '.....'], [2, 1])).toBe('F');
    expect(lookAt(['.....', '.=F=.', '.....'], [2, 1])).toBe('F');
  });

  it.each(LEVELS)('is painted as without it at $side pixels a cell, but for its jetties and its boat', ({ side, view }) => {
    const rows = ['.......', '.......', '~~~~~~~', '.......', 'ssssss.', 'ssssss.', 'ssssss.'];
    const at = (col: number, row: number, letter: string) => rows.map((line, i) => (i === row ? line.slice(0, col) + letter + line.slice(col + 1) : line));
    for (const [col, row, water] of [[3, 2, '~'], [2, 4, 's'], [5, 5, 's']] as const) {
      const [own, bare] = [at(col, row, 'F'), at(col, row, water)].map(some => landOf(mapOf(some), { side, view }));
      const [picture, without] = [own, bare].map(wholePicture);
      const { data } = without;
      for (const { left, top, pixels } of piecesOf(own)) for (let i = 0; i < pixels.width * pixels.height; i++) {
        const place = (top + Math.floor(i / pixels.width)) * without.width + left + i % pixels.width;
        if (pixels.data[i * 4 + 3] > 0) data.set(picture.data.subarray(place * 4, place * 4 + 4), place * 4);
      }
      expect(firstDifference(picture, without), `${col},${row}`).toBeNull();
    }
  });

  it('lies flat between mountains, where a river else climbs', () => {
    const rows = ['^^^~^^', '^^^~^^', '^^^F^^', '^^^~^^', '^^^~^^', '^^^~^^', '^^^~^^', '^^^~^^'];
    const { climbs } = landOf(mapOf(rows));
    const cellAt = (row: number) => row * 6 + 3;
    expect([1, 2, 3, 5].map(row => climbs!.climbs(cellAt(row)))).toEqual([false, false, false, true]);
  });
});

describe('the boat of a ferry', () => {
  const LAYOUTS: Readonly<Record<string, readonly string[]>> = {
    'over a river': ['..=...', '..=...', '~~F~~~', '..=...', '..=...'], 'over one down the map': ['..~...', '..~...', '==F===', '..~...', '..~...'], 'without a road': ['......', '......', '~~~F~~', '......', '......'],
    'on the north of a sea': ['..=...', '..=...', 'ssFsss', 'ssssss', 'ssssss'], 'on the south of one': ['ssssss', 'ssssss', 'sssFss', '...=..', '...=..'],
    'on the east of one': ['ssss..', 'ssss..', 'sssF==', 'ssss..', 'ssss..'], 'on the west of one': ['..ssss', '..ssss', '==Fsss', '..ssss', '..ssss'], 'far from land': ['ssssss', 'ssssss', 'ssFsss', 'ssssss', 'ssssss'],
  };
  /** The views from farther and farther away, and a map that is as large as those but drawn as from close by. */
  const views = [...LEVELS.filter(({ side }) => side > 2).map(at => ['', at] as const), ...[16, 12, 8, 6, 4].map(side => [' of a map drawn small', { side, view: CLOSE }] as const)];
  const cases = Object.entries(LAYOUTS).flatMap(([name, rows]) => views.map(([how, at]) => [name, `${at.side}`, how, rows, at] as const));

  it.each(cases)('is whole %s at %s pixels a cell%s, in all styles, and lies in the water', (_name, _side, _how, rows, at) => {
    const { side } = at;
    for (const style of STYLE_IDS) {
      const land = landOf({ ...mapOf(rows), style }, at);
      const [stretch] = land.bridges!.stretchesIn(extentOf(land.scene));
      const box = insideOf({ left: stretch.box.left * side, top: stretch.box.top * side, right: stretch.box.right * side, bottom: stretch.box.bottom * side }, land.scene);
      const { left, top, pixels: { width, height, data } } = stretch.pieces().at(-1)!;
      let [out, foot] = [0, 0];
      for (let i = 0; i < width * height; i++) {
        if (data[i * 4 + 3] < 255) continue;
        const [x, y] = [left + i % width, top + Math.floor(i / width)];
        if (x < box.left || y < box.top || x >= box.right || y >= box.bottom) out++;
        foot = Math.max(foot, y);
      }
      expect(out, style).toBe(0);
      const middle = left + (width >> 1);
      if (side === 24 || (at.view === CLOSE && rows[1].includes('ss'))) expect([land.showsWater(middle, foot), land.showsWater(middle, foot - 2)], style).toEqual([true, true]);
    }
  });

  it.each(LEVELS.slice(0, 2))('is all on the water of a river one cell wide at $side pixels a cell, off its jetties and on the same side of them as from close by, in all styles', at => {
    const rivers: Readonly<Record<string, readonly string[]>> = {
      'straight down': ['cccc~cc', 'ccc~ccc', 'cccc~cc', '===F===', 'cccc~cc', 'ccc~ccc', 'cccc~cc'], 'to the southwest': ['ccccc~c', 'cccc~cc', 'cccc~cc', '===F===', 'ccc~ccc', 'cc~cccc', 'cc~cccc'],
      'out of a wider one': ['cc=~~=c', 'cc=~~=c', 'ccc=~=c', 'cc==F==', 'ccc=~=c', 'cc=~ccc', 'cc~~ccc'], 'across': ['ccc=ccc', 'ccc=ccc', 'ccc=ccc', '~~~F~~~', 'ccc=ccc', 'ccc=ccc', 'ccc=ccc'],
      'around a corner': ['ccc~ccc', 'ccc~ccc', 'cccc~cc', '==cF~~~', '===cccc', 'ccccccc', 'ccccccc'],
    };
    const solidOf = ({ left, top, pixels: { width, height, data } }: BridgePiece) => Array.from({ length: width * height }, (_, i) => i).filter(i => data[i * 4 + 3] === 255).map(i => [left + i % width, top + Math.floor(i / width)] as const);
    const sideOf = (pieces: readonly BridgePiece[], axis: 0 | 1) => {
      const [boat, jetty] = [pieces.at(-1)!, pieces[0]].map(solidOf).map(some => some.reduce((sum, one) => sum + one[axis], 0) / some.length);
      return Math.sign(boat - jetty);
    };
    for (const [name, rows] of Object.entries(rivers)) for (const style of STYLE_IDS) {
      const map = { ...letterMap(rows, { ...LOOKS, c: 'city' }), style };
      const land = landOf(map, at), pieces = piecesOf(land), told = `${style} ${name}`;
      const [boat, ...jetties] = [pieces.at(-1)!, ...pieces.slice(0, -1)].map(solidOf);
      expect(boat.filter(([x, y]) => !land.showsWater(x, y)), told).toEqual([]);
      const gap = Math.min(...jetties.flat().map(([x, y]) => Math.min(...boat.map(([boatX, boatY]) => Math.max(Math.abs(boatX - x), Math.abs(boatY - y))))));
      expect(gap, told).toBeGreaterThan(1);
      const axis = name === 'across' ? 0 : 1;
      expect(sideOf(pieces, axis), told).toBe(sideOf(piecesOf(landOf(map)), axis));
    }
  });

  it('is there but in a cell that is to be kept clear, and on a map so small that it would hide the river', () => {
    const rows = LAYOUTS['over a river'];
    expect(piecesOf(landOf(mapOf(rows))).length).toBe(3);
    expect(piecesOf(landOf(mapOf(rows, [[2, 2]]))).length).toBe(2);
    expect(piecesOf(landOf(mapOf(rows), FAR_VIEWS.at(-1)!)).length).toBe(2);
  });

  it('lies apart from the one of the ferry on the other shore of a river two cells wide', () => {
    for (const rows of [['..=..', '..=..', '~~F~~', '~~F~~', '..=..', '..=..'], ['..~~..', '..~~..', '==FF==', '..~~..', '..~~..']]) for (const style of STYLE_IDS) {
      const land = landOf({ ...mapOf(rows), style });
      const [one, other] = land.bridges!.stretchesIn(extentOf(land.scene)).map(stretch => {
        const { left, top, pixels: { width, height, data } } = stretch.pieces().at(-1)!;
        return Array.from({ length: width * height }, (_, i) => i).filter(i => data[i * 4 + 3] === 255).map(i => `${left + i % width},${top + Math.floor(i / width)}`);
      });
      expect(one.filter(at => other.includes(at)), `${style} ${rows[2]}`).toEqual([]);
    }
  });

  it('goes to the west of a jetty on a shore in the south also on a map drawn small', () => {
    for (const side of [24, 12, 6, 4]) {
      const [jetty, boat] = piecesOf(landOf(mapOf(['ssssss', 'ssssss', 'sssFss', '...=..', '...=..']), { side, view: CLOSE }));
      expect(boat.left + boat.pixels.width / 2, `${side}`).toBeLessThan(jetty.left + jetty.pixels.width / 2);
    }
  });

  it('goes to the north of a jetty across the map, on either shore and in a wide river as well', () => {
    for (const rows of [['ssss..', 'ssss..', 'sssF==', 'ssss..', 'ssss..'], ['..ssss', '..ssss', '==Fsss', '..ssss', '..ssss'], ['..~~..', '..~~..', '==F~==', '..~~..', '..~~..']]) for (const style of STYLE_IDS) for (const at of LEVELS.slice(0, 2)) {
      const pieces = piecesOf(landOf({ ...mapOf(rows), style }, at));
      expect(pieces.at(-1)!.top + pieces.at(-1)!.pixels.height, `${style} ${rows[2]} ${at.side}`).toBeLessThan(pieces[0].top + pieces[0].pixels.height);
    }
  });

  it('has its lamps lit at night', () => {
    const litOf = (style: (typeof STYLE_IDS)[number]) => {
      const land = landOf({ ...mapOf(LAYOUTS['far from land']), style });
      return mapPainter(land)(wholeBox(land.scene)).lights?.data.some(value => value > 0) ?? false;
    };
    expect([litOf('modern'), litOf('gothic'), litOf('medieval')]).toEqual([true, true, false]);
  });

  /** How much of the pictures of the ferry on a map shows, of the one that shows least. */
  const shownOf = (land: Land) => {
    const picture = wholePicture(land);
    return Math.min(...piecesOf(land).map(({ left, top, pixels: { width, height, data } }) => {
      const all = Array.from({ length: width * height }, (_, i) => i).filter(i => data[i * 4 + 3] === 255);
      const isShown = (i: number) => {
        const at = ((top + Math.floor(i / width)) * picture.width + left + i % width) * 4;
        return [0, 1, 2].every(channel => picture.data[at + channel] === data[i * 4 + channel]);
      };
      return all.filter(isShown).length / all.length;
    }));
  };

  it('is not hidden by houses to the south', () => {
    const rows = [1, 2, 3, 4, 5, 6, 7].map(row => (row === 4 ? '~~~~F~~~' : 'cccc=ccc'));
    expect(shownOf(landOf(letterMap(rows, { ...LOOKS, c: 'city' })))).toBeGreaterThan(0.9);
  });

  it.each(LEVELS.slice(0, 2))('is hidden neither by high mountains nor by a river that climbs between them, and nor are its jetties, at $side pixels a cell', at => {
    for (const way of ['r', 's', 'm'] as const) for (const isAcross of [true, false]) for (const off of [-2, -1, 0, 1, 2]) {
      expect(shownOf(landOf(bridgeInMountains(way, 1, isAcross, 'ferry', { off }), at)), `${way} ${isAcross} ${off}`).toBeGreaterThan(0.85);
    }
  });
});

describe('a map with ferries', () => {
  it.each(LEVELS)('is the same from parts of it at $side pixels a cell', at => {
    expect(otherBlocks(mapWithFerries(3 + at.level, 34, 30), at)).toEqual([]);
  });

  it.each(LEVELS)('is painted anew wherever a cell that changes makes it another at $side pixels a cell', ({ side, view, level }) => {
    const map = mapWithFerries(20 + level, 40, 36);
    const before = landOf(map, { side, view });
    const picture = wholePicture(before);
    const ferries = before.scene.bridges.filter(({ of }) => before.scene.looks[of].ferry).map(({ cell }) => cell);
    for (let i = 0; i < 6; i++) {
      const cell = i % 2 === 0 ? ferries[Math.floor(hash(i, 1, 7) * ferries.length)] : Math.floor(hash(i, 2, 7) * map.cells.length);
      const cells = Array.from(map.cells, (look, at) => (at === cell ? (look + 1 + i) % map.looks.length : look));
      const next = landOf({ ...map, cells }, { side, view });
      const box = changedBetween(before, next);
      const now = wholePicture(next);
      const shown = { ...now, data: picture.data.slice() };
      if (box) for (let y = box.top; y < box.bottom; y++) shown.data.set(now.data.subarray((y * now.width + box.left) * 4, (y * now.width + box.right) * 4), (y * now.width + box.left) * 4);
      expect(firstDifference(shown, now), `cell ${cell}`).toBeNull();
    }
  });

  it('is painted anew where a ferry becomes one of another style, or gets another colour', () => {
    const rows = ['..=...', '..=...', '~~F~~~', '..=...', '..=...'];
    const looksWith = (F: TerrainLook) => letterMap(rows, { ...LOOKS, F });
    const before = landOf(looksWith('ferry'));
    for (const other of [{ kind: 'ferry', style: 'oasis' }, { kind: 'ferry', tone: 'dark' }] as const) {
      const next = landOf(looksWith(other));
      const [was, now] = [before, next].map(wholePicture);
      expect(firstDifference(was, now)).not.toBeNull();
      expect(changedBetween(before, next)).not.toBeNull();
    }
    expect(changedBetween(before, landOf(looksWith({ kind: 'ferry' })))).toBeNull();
  });

  it('has its bridges as they are without ferries', () => {
    const map = mapWithBridges(5, 40, 30);
    const isFerry = (look: number, cell: number) => (map.looks[look] === 'river' || map.looks[look] === 'sea') && hash(cell, 1, 9) < 0.1;
    const withSome = { ...map, looks: [...map.looks, 'ferry' as const], cells: Array.from(map.cells, (look, cell) => (isFerry(look, cell) ? map.looks.length : look)) };
    const [bare, own] = [map, withSome].map(each => scenesOf(each)(24));
    const crossed = own.bridges.filter(({ of }) => own.looks[of].bridge);
    // Where several waters are around a ferry it can be of another one than the map had there, which a bridge does not tell apart.
    expect(own.bridges.length).toBeGreaterThan(crossed.length + 10);
    expect(crossed).toEqual(bare.bridges);
  });

  it('has all that is drawn of a ferry in the box of that, which is what is painted anew', () => {
    const outOf = (land: Land) => {
      const { side } = land.scene;
      return land.bridges!.stretchesIn(extentOf(land.scene)).flatMap(({ box, pieces }) => pieces().filter(({ left, top, pixels: { width, height, data } }) =>
        Array.from({ length: width * height }, (_, i) => i).some(i => data[i * 4 + 3] > 0 && !(left + i % width >= box.left * side && left + i % width < box.right * side && top + Math.floor(i / width) >= box.top * side && top + Math.floor(i / width) < box.bottom * side))));
    };
    const seas = ['..ss....', '==Fs....', '..ss....', '..s.....', '.sssssss', 'ssssssss', 'ssssssss'];
    const maps = [mapWithFerries(7, 40, 36), mapWithFerries(8, 40, 36), ...STYLE_IDS.flatMap(style => [seas, seas.map(row => [...row].reverse().join(''))].map(rows => ({ ...mapOf(rows), style })))];
    for (const at of [...FAR_VIEWS, ...[12, 8, 6, 5, 4].map(side => ({ side, view: CLOSE }))]) for (const map of maps) expect(outOf(landOf(map, at)).length, `${at.side} ${map.style}`).toBe(0);
  });

  it('gives a part of it those of its ferries', () => {
    const whole = scenesOf(mapWithFerries(5, 60, 50))(24);
    const part = partOf(whole, { west: 21, north: 13, east: 40, south: 32 });
    const placed = ({ bridges, ...scene }: HexScene) => bridges.map(({ cell, ...bridge }) => ({ at: [colIn(scene, cell), rowIn(scene, cell)], ...bridge }));
    expect(part.bridges.length).toBeGreaterThan(20);
    expect(placed(part)).toEqual(placed(whole).filter(({ at: [col, row] }) => numberIn(part, col, row) >= 0));
  });

  it('is nothing where nobody has been', () => {
    const map = mapWithFerries(5, 20, 20);
    expect(scenesOf({ ...map, cells: Array<number>(400).fill(UNSEEN) })(24).bridges).toEqual([]);
  });
});
