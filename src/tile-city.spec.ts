import { describe, expect, it } from 'vitest';
import { centerOf, neighborsOf } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { TerrainLook } from './looks.js';
import { letterMap, type At } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference, pixelWords, wholePicture } from './testing/picture-compare.js';
import { CLOSE, FAR_VIEWS } from './far-view.js';
import { LanePlan, planOf, type LaneRule } from './tile-lanes.js';
import { Land } from './tile-land.js';
import { lookOf } from './tile-look.js';
import { hash } from './tile-noise.js';
import { landPainter, paintSample, piecesOf } from './tile-paint.js';
import { usefulParams } from './tile-params.js';
import { rgbOf } from './tile-pixels.js';
import { TILE_PARAMS, CELL_SIDE, readTileRecipe, type TileLanes, type TileParams, type TileRecipe } from './tile-recipe.js';
import { hexScene, wholeBox } from './hex-scene.js';

const paved = (base: string): TileRecipe['ground'] => ({ base, layers: [{ pattern: 'blotches', color: '#777066', size: 5, amount: 3 }] });

/** A city of each form. */
const CITY_LOOKS = {
  gabled: {
    height: 5, liquid: false, ground: paved('#8d7c68'),
    props: [{ name: 'tree', amount: 3, grows: false, width: 7, height: 9, shapes: [{ kind: 'ellipse', x: 0, y: 0, w: 7, h: 9, color: '#2f6b3a', glow: false }] }],
    buildings: { form: 'gabled', walls: ['#e2d2b0', '#cdb48c'], roofs: ['#c8603a', '#7d5d44'], beams: '#5a3f2e', storeys: 2, width: 9 },
  },
  curved: { height: 5, liquid: false, ground: paved('#a89c84'), props: [], buildings: { form: 'curved', walls: ['#f1e8d6'], roofs: ['#6f818f', '#5c6d7b'], beams: '#8a3a2c', storeys: 1, width: 12 } },
  flat: { height: 5, liquid: false, ground: paved('#4a4c52'), props: [], layout: 'rows', buildings: { form: 'flat', walls: ['#8d9092', '#8a6f63'], signs: ['#a34b3c'], storeys: 3, width: 11 } },
  tower: { height: 5, liquid: false, ground: paved('#171925'), props: [], buildings: { form: 'tower', walls: ['#14151f', '#1f2030'], windows: ['#e9f2ff'], signs: ['#2de2e6', '#a03cd8'], storeys: 12, width: 8 } },
  spire: { height: 5, liquid: false, ground: paved('#3d3e44'), props: [], buildings: { form: 'spire', walls: ['#6c7a8b', '#343e4c'], roofs: ['#55606f', '#7a2f36'], windows: ['#ffc861'], storeys: 12, width: 10 } },
} as const satisfies Readonly<Record<string, TileRecipe>>;

const FORMS = ['gabled', 'curved', 'flat', 'tower', 'spire'] as const;
type Form = typeof FORMS[number];

/** `c` is the city, `n` the same with nothing over it; `?` was never seen. */
function landOf(rows: readonly string[], form: Form, { marked = [], ...params }: TileParams & { readonly marked?: readonly At[] } = {}): Land {
  const looks: Record<string, TerrainLook> = { g: 'grass', c: { ...CITY_LOOKS[form], ...params }, n: { ...CITY_LOOKS[form], ...params, above: 'none' }, k: 'structure', r: 'road', w: 'wall', d: 'gate', s: 'river', m: 'mountain', t: 'town' };
  return new Land(hexScene(letterMap(rows, looks, marked)));
}

/** A city with everything in and around it that a city can meet. */
const ALL = [
  'ggmmmggggggggg',
  'gmmmmmccccccgg',
  'gmmmcccccccccg',
  'rrrrrrrrcccccg',
  'ggccccccrccc?g',
  'gcctcccccrcc??',
  'gcccccccccrcc?',
  'gccckccccccrgg',
  'gwwwwwwdcccrgg',
  'gccccccrssssss',
  'ggcccccrccccgg',
  'gggmmggrccgggg',
];
const MARKED = [[4, 6], [6, 10]] as const satisfies readonly At[];

const housesOf = (land: Land) => Array.from(land.scene.terrain, (_, cell) => land.city!.housesOf(cell)).flat();

describe('LanePlan', () => {
  const rules = {
    net: { way: 'net', quarter: 56, closed: 0.2, widest: 8, squares: 0.15 },
    streets: { way: 'streets', block: 54, street: 5, row: 24, foot: 19 },
  } as const satisfies Readonly<Record<string, LaneRule>>;

  it.each(Object.entries(rules))('goes by the place alone: %s', (_, rule) => {
    const [one, other] = [new LanePlan(rule), new LanePlan(rule)];
    const places = Array.from({ length: 30 }, (_, i) => [i % 6, Math.floor(i / 6)] as const);
    const drawn = places.map(place => one.pieceAt(...place));
    expect([...places].reverse().map(place => other.pieceAt(...place))).toEqual([...drawn].reverse());
    expect(planOf({ ...rule })).toBe(planOf(rule));
  });

  it.each(Object.entries(rules))('finds every piece of a quarter: %s', (_, rule) => {
    const plan = new LanePlan(rule);
    const quarters = new Set([4, 5, 6].flatMap(row => [4, 5, 6].flatMap(col => [...plan.pieceAt(col, row).quarters])));
    const all = Array.from({ length: 20 * 20 }, (_, i) => ({ col: i % 20 - 4, row: Math.floor(i / 20) - 4 }));
    for (const quarter of quarters) {
      const has = all.filter(({ col, row }) => plan.pieceAt(col, row).quarters.includes(quarter)).map(({ col, row }) => `${col},${row}`);
      expect(plan.piecesOf(quarter).map(({ col, row }) => `${col},${row}`).sort()).toEqual(has.sort());
    }
  });

  it('has lanes of many widths, all the way down the map and across it', () => {
    const plan = planOf(rules.net);
    const widths = new Set<number>();
    for (let y = 0; y < 400; y += 7) {
      for (let x = 0, wide = 0; x < 400; x++) {
        if (plan.isLane(x, y)) wide++;
        else if (wide > 0) [wide] = [0, widths.add(wide)];
      }
    }
    expect(widths.size).toBeGreaterThan(10);
  });
});

describe('City', () => {
  it.each(FORMS)('paints the same in pieces as whole, in any order: %s', form => {
    const whole = wholePicture(landOf(ALL, form, { marked: MARKED }));
    const land = landOf(ALL, form, { marked: MARKED });
    const pieces = [...piecesOf(wholeBox(land.scene), () => 48 * 61)].reverse();
    expect(differingPieces(landPainter(land), pieces, whole)).toEqual([]);
  });

  const others = ['g', 'c', 'k', 'r', 'w', 's', 'm', '?'];
  it.each(FORMS.flatMap(form => (['scattered', 'rows', 'each'] as const).map(layout => [form, layout] as const)))('changes nothing outside the box of a changed cell: %s, %s', (form, layout) => {
    const before = landOf(ALL, form, { layout });
    const was = wholePicture(before);
    for (const [i, cell] of [20, 47, 62, 75, 90, 103, 118, 131, 146, 153].entries()) {
      const [col, row] = [cell % 14, Math.floor(cell / 14)];
      const other = others[(i + form.length) % others.length];
      const next = landOf(ALL.map((line, r) => (r === row ? line.slice(0, col) + other + line.slice(col + 1) : line)), form, { layout });
      const box = changedBetween(before, next);
      const now = wholePicture(next);
      if (box) expect(differencesOutside(box, was, now).outside, `${col},${row} to ${other}`).toEqual([]);
      else expect(firstDifference(was, now)).toBeNull();
    }
  });

  it.each([9, 4])('changes nothing outside the box where flat things wider than a house of %i pixels stand in place of many', width => {
    const banner = { name: 'banner', amount: 9, grows: false, width: 24, height: 4, shapes: [{ kind: 'rect', x: 0, y: 0, w: 24, h: 4, color: '#ff00ff', glow: false }] } as const;
    const look = { ...CITY_LOOKS.gabled, props: [banner], buildings: { ...CITY_LOOKS.gabled.buildings, width }, size: 'large' } as const;
    const cityOf = (changed: number | null) => new Land(hexScene({ cols: 14, rows: 12, looks: [look, 'grass'], cells: Array.from({ length: 14 * 12 }, (_, cell) => (cell === changed ? 1 : 0)) }));
    const was = wholePicture(cityOf(null));
    for (const cell of [4, 14, 18, 79]) {
      const box = changedBetween(cityOf(null), cityOf(cell))!;
      expect(differencesOutside(box, was, wholePicture(cityOf(cell))).outside, `${cell}`).toEqual([]);
    }
  });

  it.each(FORMS.flatMap(form => TILE_PARAMS.layout.map(layout => [form, layout] as const)))('has no house wider than its recipe allows, also where a prop finds no room: %s, %s', (form, layout) => {
    const hall = { name: 'hall', amount: 9, grows: false, width: 14, height: 13, shapes: [{ kind: 'rect', x: 0, y: 0, w: 14, h: 13, color: '#ff00ff', glow: false }] } as const;
    const look = { ...CITY_LOOKS[form], props: [hall], buildings: { ...CITY_LOOKS[form].buildings, width: 6 }, layout };
    const land = new Land(hexScene(letterMap(ALL, { g: 'grass', c: look, r: 'road' })));
    const houses = housesOf(land);
    expect(houses.some(({ prop }) => prop)).toBe(true);
    expect(houses.filter(({ prop, plot }) => !prop && plot.width > Math.round(look.buildings.width * 1.55))).toEqual([]);
  });

  it.each(FORMS)('has the same houses in the same order whichever cells are asked for first: %s', form => {
    const rows = Array.from({ length: 24 }, () => 'c'.repeat(24));
    const [one, other] = [landOf(rows, form), landOf(rows, form)];
    const backwards = Array.from(one.scene.terrain.keys()).reverse().map(cell => other.city!.housesOf(cell)).reverse();
    expect(backwards.flat()).toEqual(housesOf(one));
  });

  it.each(FORMS)('is the same city under clouds, over part of it too, and they go over its roofs: %s', form => {
    const under = (above: 'clouds' | 'none', rows: readonly string[] = ALL) => landOf(rows, form, { marked: MARKED, above });
    const [cloudy, part, clear] = [under('clouds'), under('clouds', ALL.map(line => line.replace('ccc', 'ncn'))), under('none')];
    expect(housesOf(cloudy)).toEqual(housesOf(clear));
    expect(housesOf(part)).toEqual(housesOf(clear));
    const [picture, bare] = [cloudy, clear].map(land => pixelWords(wholePicture(land)));
    const { width } = wholePicture(clear);
    const covered = housesOf(clear).reduce((sum, house) => {
      const { pixels, left, top } = clear.city!.pieceOf(house);
      return sum + Array.from({ length: pixels.width * pixels.height }, (_, i) => i).filter(i => {
        const at = (top + Math.floor(i / pixels.width)) * width + left + i % pixels.width;
        return pixels.data[i * 4 + 3] === 255 && picture[at] !== bare[at];
      }).length;
    }, 0);
    expect(covered).toBeGreaterThan(500);
  });

  it.each(FORMS)('is painted the same in pieces as whole under clouds, and changes nothing outside the box of a changed cell there: %s', form => {
    const cloudy = (rows: readonly string[]) => landOf(rows, form, { marked: MARKED, above: 'clouds' });
    const before = cloudy(ALL);
    const was = wholePicture(before);
    expect(differingPieces(landPainter(cloudy(ALL)), [...piecesOf(wholeBox(before.scene), () => 48 * 61)].reverse(), was)).toEqual([]);
    for (const [cell, other] of [[62, 'n'], [90, 'g'], [103, '?'], [131, 'n'], [146, 'm'], [0, 'c'], [69, 'c']] as const) {
      const [col, row] = [cell % 14, Math.floor(cell / 14)];
      const next = cloudy(ALL.map((line, r) => (r === row ? line.slice(0, col) + other + line.slice(col + 1) : line)));
      expect(differencesOutside(changedBetween(before, next)!, was, wholePicture(next)).outside, `${col},${row} to ${other}`).toEqual([]);
    }
    const clear = landOf(ALL, form, { marked: MARKED });
    expect(differencesOutside(changedBetween(before, clear)!, was, wholePicture(clear)).outside).toEqual([]);
  });

  it('has spires that are darker at the foot, with a few lit windows and a narrower top storey, most but not all of them running to a point, and towers of which none does', () => {
    const [LIT] = CITY_LOOKS.spire.buildings.windows.map(rgbOf);
    const shapesOf = (form: Form) => {
      const land = landOf(Array.from({ length: 16 }, () => 'c'.repeat(16)), form);
      return housesOf(land).flatMap(house => {
        const { pixels: { width, height, data } } = land.city!.pieceOf(house);
        const rows = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => (y * width + x) * 4).filter(i => data[i + 3] === 255)).filter(row => row.length > 0);
        const bright = (row: readonly number[]) => row.reduce((sum, i) => sum + data[i] + data[i + 1] + data[i + 2], 0) / row.length;
        // Where a wall or the edge of the land cuts a house off, its top says nothing.
        const widest = Math.max(...rows.map(row => row.length));
        return rows.length > 24 ? [{
          isPointed: rows[3].length < widest / 2,
          isDarkBelow: bright(rows.at(-4)!) < bright(rows[Math.floor(rows.length / 2)]),
          isStepped: rows.filter(row => row.length === widest - 2).length > 5,
          lit: rows.flat().filter(i => LIT.every((part, at) => data[i + at] === part)).length / rows.flat().length,
        }] : [];
      });
    };
    const [spires, towers] = [shapesOf('spire'), shapesOf('tower')];
    expect(spires.length).toBeGreaterThan(50);
    const share = (houses: typeof spires, is: (house: typeof spires[number]) => boolean) => houses.filter(is).length / houses.length;
    expect(share(spires, ({ isPointed }) => isPointed)).toBeGreaterThan(0.5);
    expect(share(spires, ({ isPointed }) => isPointed)).toBeLessThan(0.75);
    expect(share(spires, ({ isStepped }) => isStepped)).toBeGreaterThan(0.5);
    expect(share(spires, ({ lit }) => lit > 0)).toBeGreaterThan(0.5);
    expect(Math.max(...spires.map(({ lit }) => lit))).toBeLessThan(0.1);
    expect(share(spires, ({ isDarkBelow }) => isDarkBelow)).toBeGreaterThan(0.9);
    expect(share(towers, ({ isPointed }) => isPointed)).toBeLessThan(0.1);
  });

  describe('with flat roofs', () => {
    const { buildings } = CITY_LOOKS.flat;
    const cityWith = (more: Partial<TileRecipe['buildings']>, params: TileParams = {}) => new Land(hexScene(letterMap(ALL, { g: 'grass', c: { ...CITY_LOOKS.flat, ...params, buildings: { ...buildings, ...more } }, r: 'road' })));
    type House = ReturnType<typeof housesOf>[number];
    const has = (land: Land, house: House, isIt: (r: number, g: number, b: number) => boolean) => {
      const { data } = land.city!.pieceOf(house).pixels;
      return Array.from({ length: data.length / 4 }, (_, i) => i * 4).some(i => data[i + 3] === 255 && isIt(data[i], data[i + 1], data[i + 2]));
    };

    it.each([{ width: 11, size: 'normal' }, { width: 4, size: 'normal' }, { width: 4, size: 'small' }] as const)('has solar panels on every roof with a colour for them, on the same houses as without: %o', ({ width, size }) => {
      const [bare, covered] = [{ width }, { width, panels: '#3a5aa8' }].map(more => cityWith(more, { size }));
      const isBlue = (r: number, _g: number, b: number) => b - r > 20;
      expect(housesOf(covered)).toEqual(housesOf(bare));
      expect(housesOf(covered).length).toBeGreaterThan(50);
      // A house of two columns is nothing but its sides.
      expect(housesOf(covered).filter(house => house.plot.width > 2 && !has(covered, house, isBlue))).toEqual([]);
      expect(housesOf(bare).filter(house => has(bare, house, isBlue))).toEqual([]);
    });

    it.each(TILE_PARAMS.size)('has shops on the ground floor of some with a colour for them, the others and all above the shops staying as they are: %s', size => {
      const [bare, shopping] = [{}, { shops: ['#00ff00'] }].map(more => cityWith(more, { size }));
      const houses = housesOf(shopping);
      expect(houses).toEqual(housesOf(bare));
      const isGreen = (r: number, g: number, b: number) => g - Math.max(r, b) > 60;
      const shops = houses.filter(house => has(shopping, house, isGreen));
      expect(shops.length / houses.length).toBeGreaterThan(0.1);
      expect(shops.length / houses.length).toBeLessThan(0.35);
      for (const house of houses) {
        const [was, now] = [bare, shopping].map(land => land.city!.pieceOf(house));
        if (!shops.includes(house)) expect(now).toEqual(was);
        else {
          const above = was.pixels.width * Math.floor(was.pixels.height / 2) * 4;
          expect(now.pixels.height).toBeGreaterThan(was.pixels.height);
          expect(now.pixels.data.slice(0, above)).toEqual(was.pixels.data.slice(0, above));
        }
      }
    });
  });

  it('changes little for a changed cell', () => {
    const rows = Array.from({ length: 24 }, () => 'c'.repeat(24));
    const [before, next] = [rows, rows.map((line, r) => (r === 12 ? `${line.slice(0, 12)}g${line.slice(13)}` : line))]
      .map(cells => new Land(hexScene(letterMap(cells, { g: 'grass', c: CITY_LOOKS.gabled }))));
    const box = changedBetween(before, next)!;
    expect(Math.max(box.right - box.left, box.bottom - box.top)).toBeLessThan(10 * CELL_SIDE);
  });

  it.each(FORMS.flatMap(form => ['rows', 'scattered', 'each'].flatMap(layout => TILE_PARAMS.size.map(size => [form, layout, size] as const))))('has a house in every patch, one of a single cell and under a marker too: %s, %s, %s', (form, layout, size) => {
    const rows = Array.from({ length: 24 }, (_, r) => Array.from({ length: 24 }, (_, c) => (r % 3 === 1 && (c % 4 === 1 || (r % 2 === 0 && c % 4 === 2)) ? 'c' : 'g')).join(''));
    for (const isMarked of [false, true]) {
      const cells = rows.flatMap((line, r) => [...line].flatMap((letter, c) => (letter === 'c' ? [[c, r] as const] : [])));
      const land = landOf(rows, form, { layout: layout as 'rows', size, density: 'sparse', marked: isMarked ? cells : [] });
      const { scene } = land;
      const built = new Set(housesOf(land).map(({ plot: { x, width }, foot }) => land.cellAt(x + (width >> 1), foot * CELL_SIDE - 1)));
      // The foot of one can be on what the ground of the city takes of the cell beside it.
      const near = (cell: number) => [cell, ...neighborsOf(scene, cell)].some(at => built.has(at));
      const bare = Array.from(scene.terrain.keys()).filter(cell => scene.looks[scene.terrain[cell]].city && !near(cell) && !neighborsOf(scene, cell).some(at => scene.terrain[at] === scene.terrain[cell]));
      expect(bare).toEqual([]);
    }
  });

  it.each(FORMS)('has its houses with straight edges too: %s', form => {
    const [normal, straight] = (['normal', 'straight'] as const).map(edge => housesOf(landOf(ALL, form, { edge })).length);
    expect(straight).toBeGreaterThan(normal * 0.6);
  });

  it.each(FORMS)('stands up in front of land with straight edges as of any other: %s', form => {
    const rows = [...Array<string>(4).fill('g'.repeat(16)), ...Array<string>(4).fill('c'.repeat(16))];
    const roomAlong = (edge: 'normal' | 'straight') => {
      const looks = [{ kind: 'desert', edge, spill: 'none' }, CITY_LOOKS[form]] as const;
      const land = new Land(hexScene({ cols: 16, rows: 8, looks, cells: [...rows.join('')].map(letter => (letter === 'c' ? 1 : 0)) }));
      return Math.max(...housesOf(land).filter(({ foot }) => foot < 5.5).map(({ plot }) => plot.room));
    };
    expect(roomAlong('straight')).toBeGreaterThan(roomAlong('normal') - 3);
  });

  it.each(FORMS.flatMap(form => (['normal', 'large'] as const).map(size => [form, size] as const)))('hides no marker and nothing large right north of it: %s, %s', (form, size) => {
    const [cols, north] = [32, 3];
    const problems: string[] = [];
    for (const first of [0, 1, 2, 3]) {
      const at = Array.from({ length: 7 }, (_, i) => first + i * 4);
      const row = Array.from({ length: cols }, (_, col) => (at.includes(col) && col % 8 < 4 ? 'k' : 'g')).join('');
      const rows = [...Array<string>(north).fill('g'.repeat(cols)), row, ...Array<string>(5).fill('c'.repeat(cols))];
      const land = landOf(rows, form, { size, marked: at.filter(col => row[col] === 'g').map(col => [col, north]) });
      const kept = at.flatMap(col => {
        const cell = north * cols + col;
        if (row[col] === 'k') return land.propsOf(cell).map(({ x, foot, prop: { height } }) => ({ x, y: foot - height / 2 }));
        return [centerOf(land.scene, cell)];
      });
      for (const house of housesOf(land)) {
        const { pixels, left, top } = land.city!.pieceOf(house);
        for (let i = 0; i < pixels.width * pixels.height; i++) {
          const [x, y] = [left + i % pixels.width + 0.5, top + Math.floor(i / pixels.width) + 0.5];
          if (pixels.data[i * 4 + 3] > 200 && kept.some(middle => Math.abs(x - middle.x * CELL_SIDE) < 4 && Math.abs(y - middle.y * CELL_SIDE) < 4)) problems.push(`${first}: ${x},${y}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it.each(FORMS)('puts no part of a house on a strip north of it, in the dark, off the map or over what else stands there: %s', form => {
    const land = landOf(ALL, form, { marked: MARKED });
    const { scene } = land;
    const castle = land.propsOf(ALL[0].length * 7 + 4)[0];
    const problems: string[] = [];
    for (const house of housesOf(land)) {
      const { pixels, left, top, foot } = land.city!.pieceOf(house);
      for (let i = 0; i < pixels.width * pixels.height; i++) {
        const [x, y] = [left + i % pixels.width, top + Math.floor(i / pixels.width)];
        // A shadow is no part of it.
        if (pixels.data[i * 4 + 3] < 200 || y >= foot * CELL_SIDE) continue;
        const terrain = land.terrainAt(x, y);
        if (terrain === UNSEEN || scene.looks[terrain].band) problems.push(`${x},${y}`);
        const isOverCastle = Math.abs(x + 0.5 - castle.x * CELL_SIDE) < 4 && Math.abs(y + 0.5 - (castle.foot - castle.prop.height / 2) * CELL_SIDE) < 4;
        if (isOverCastle) problems.push(`castle ${x},${y}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('is the same picture smaller where the map is too large for whole cells', () => {
    const rows = Array.from({ length: 160 }, (_, r) => (r < 14 ? `${'c'.repeat(14)}${'g'.repeat(146)}` : 'g'.repeat(160)));
    const land = landOf(rows, 'gabled');
    expect(land.scene.side).toBeLessThan(CELL_SIDE);
    const box = { left: 0, top: 0, right: 14 * land.scene.side, bottom: 14 * land.scene.side };
    const whole = landPainter(land)(box);
    expect(differingPieces(landPainter(landOf(rows, 'gabled')), [...piecesOf(box, () => 48 * 31)].reverse(), whole)).toEqual([]);
    expect(housesOf(land).length).toBeGreaterThan(400);
  });

  it.each(FORMS)('goes by its settings but for the land around it, and shows houses in a sample: %s', form => {
    expect(usefulParams(CITY_LOOKS[form])).toEqual(['density', 'size', 'layout', 'tone', 'edge', 'spill', 'above']);
    expect(usefulParams({ ...CITY_LOOKS[form], layout: 'each' })).toEqual(['size', 'layout', 'tone', 'edge', 'spill', 'above']);
    const { ground, height, liquid } = CITY_LOOKS[form];
    expect(firstDifference(paintSample(CITY_LOOKS[form]), paintSample({ ground, height, liquid, props: [] }))).not.toBeNull();
  });
});

describe('the lanes of a city', () => {
  const [BASE, JOINTS, EDGE, SOIL] = ['#a0a0a0', '#606060', '#203040', '#8d7c68'];
  const lanes = { base: BASE, layers: [{ pattern: 'bricks', color: JOINTS, size: 3, amount: 5 }], edge: EDGE } as const;
  const city = (form: Form, lanesOf: NonNullable<TileRecipe['buildings']>['lanes']): TileRecipe => ({ ...CITY_LOOKS[form], ground: { base: SOIL, layers: [] }, buildings: { ...CITY_LOOKS[form].buildings, lanes: lanesOf } });
  /** The colours of the ground of `recipe` on the lanes, beside them and elsewhere, `side` pixels a cell. */
  const coloursOf = (recipe: TileRecipe, side = CELL_SIDE, view = CLOSE) => {
    const look = lookOf(recipe, side, view);
    const found = { lane: new Set<string>(), beside: new Set<string>(), other: new Set<string>() };
    for (let y = 0; y < 200; y++) {
      for (let x = 0; x < 200; x++) {
        const at = [Math.floor(x / view.grows), Math.floor(y / view.grows)] as const;
        const { plan } = look.city!;
        found[plan.isLane(...at) ? 'lane' : plan.isBesideLane(...at) ? 'beside' : 'other'].add(look.ground(x, y, 0).join());
      }
    }
    return found;
  };
  const setOf = (...colors: string[]) => new Set(colors.map(color => rgbOf(color).join()));

  it.each(['flat', 'spire'] as const)('have the paving of their own, with an edge on the ground along them: %s', form => {
    expect(coloursOf(city(form, lanes))).toEqual({ lane: setOf(BASE, JOINTS), beside: setOf(EDGE), other: setOf(SOIL) });
    expect(coloursOf(city(form, { base: BASE, layers: [] }))).toEqual({ lane: setOf(BASE), beside: setOf(SOIL), other: setOf(SOIL) });
    expect(coloursOf(city(form, undefined))).toEqual({ lane: setOf(SOIL), beside: setOf(SOIL), other: setOf(SOIL) });
  });

  it('are of one colour without an edge where their lines would break into dots or cover all of them, from far away', () => {
    for (const { side, view } of FAR_VIEWS.filter(far => far.side < CELL_SIDE)) expect(coloursOf(city('spire', lanes), side, view), `${side}`).toEqual({ lane: setOf(BASE), beside: setOf(SOIL), other: setOf(SOIL) });
  });

  it('are in the tone of the city', () => {
    const [dark, plain] = [{ tone: 'dark' as const }, {}].map(tone => coloursOf({ ...city('flat', lanes), ...tone }));
    for (const where of ['lane', 'beside', 'other'] as const) expect([...dark[where]].some(color => plain[where].has(color)), where).toBe(false);
  });

  it('are a little lighter between pitched roofs, and have the light between towers over them', () => {
    const on = (form: Form, lanesOf?: TileLanes) => {
      const look = lookOf(city(form, lanesOf), CELL_SIDE);
      const at = Array.from({ length: 40_000 }, (_, i) => [i % 200, Math.floor(i / 200)] as const).filter(([x, y]) => look.city!.plan.isLane(x, y));
      return at.map(([x, y]) => look.ground(x, y, 0));
    };
    const sumOf = (colors: readonly (readonly number[])[]) => colors.flat().reduce((sum, part) => sum + part, 0);
    for (const form of ['gabled', 'curved', 'tower'] as const) {
      const [paved, bare] = [on(form, lanes), on(form)];
      // The specks of signs have most of the colour of the sign.
      expect(paved.filter((color, i) => color.join() !== bare[i].join()).length, form).toBeGreaterThan(paved.length * 0.95);
    }
    const plain = on('flat', { ...lanes, layers: [] });
    const trodden = on('gabled', { ...lanes, layers: [] });
    expect(sumOf(trodden) / trodden.length).toBeGreaterThan(sumOf(plain) / plain.length);
  });

  it('are left out without a colour, and a layer of them has none for the night', () => {
    const read = (raw: unknown) => readTileRecipe({ ground: { base: SOIL }, buildings: { form: 'flat', walls: ['#808080'], lanes: raw } });
    expect(read({ layers: [] }).recipe!.buildings).not.toHaveProperty('lanes');
    expect(read({ layers: [] }).problems).toHaveLength(1);
    expect(read(lanes)).toMatchObject({ recipe: { buildings: { lanes } }, problems: [] });
    expect(read({ base: BASE, layers: [{ ...lanes.layers[0], lit: '#ffffff' }] }).problems.map(({ path }) => path.join('.'))).toEqual(['buildings.lanes.layers.0.lit']);
  });
});

describe('City.takeOver', () => {
  /** The houses of every cell; which one is asked for first makes no difference. */
  function housesIn({ city, scene: { terrain } }: Land, isLastFirst = false): string[] {
    const cells = Array.from(terrain, (_, cell) => cell);
    if (isLastFirst) for (const cell of [...cells].reverse()) city!.housesOf(cell);
    return cells.map(cell => city!.housesOf(cell).map(({ of, plot, prop }) => JSON.stringify([of, plot, prop?.x, prop?.foot])).join());
  }
  const changed = (rows: readonly string[], [col, row]: At, to: string) => rows.map((line, r) => (r === row ? line.slice(0, col) + to + line.slice(col + 1) : line));

  function expectSameHouses(before: () => Land, next: () => Land): void {
    const [was, now] = [before(), next()];
    housesIn(was);
    changedBetween(was, now);
    expect(housesIn(now)).toEqual(housesIn(next(), true));
  }

  const modern = { g: 'grass', c: 'city', k: 'structure', w: 'wall', d: 'gate', s: 'river', t: 'town', r: 'track' } as const;
  it.each([
    ['whose ground goes on under all of a town', ['cttttttttttt', ...Array.from({ length: 8 }, () => 'tttttttttttt')], [9, 7], 'g'],
    ['whose ground reaches past gates', ['dddcddcccddccc', 'dddcddcccdddww', 'cdddddccdddddc', 'cdddddwcwwcdcd', 'cdddddddwwddcc'], [9, 2], 'w'],
    ['beside a road that sees the city come', ['gwr', 'wrr', 'cww', 'rww', 'wrr'], [0, 0], 'c'],
    ['whose streets run on past what changed', ['ssccccccckssc', 'sscccsccckkkc', 'ccssssssskkkk', 'ccsssscsskkkk', 'ccssskcccckkk', 'cckscccccsskk', 'sskcckksssskk', 'sckckkscccckk'], [3, 4], 'k'],
  ] as const)('finds the houses of a city %s', (_case, rows, at, to) => {
    const land = (lines: readonly string[]) => new Land(hexScene({ ...letterMap(lines, modern), style: 'modern' }));
    expectSameHouses(() => land(rows), () => land(changed(rows, at, to)));
  });

  it('finds the ground under something high that is gone once the land beside it is another', () => {
    const mast: TileRecipe = { height: 5, liquid: false, ground: paved('#777066'), size: 'large', props: [{ name: 'mast', amount: 1, grows: false, width: 12, height: 66, shapes: [{ kind: 'rect', x: 0, y: 0, w: 12, h: 66, color: '#555555', glow: false }] }] };
    const rows = ['mmccc', 'mmmmm', 'ccmmm', 'mmmcc', 'mcmmm'];
    const land = (lines: readonly string[]) => new Land(hexScene(letterMap(lines, { c: { ...CITY_LOOKS.curved, buildings: { ...CITY_LOOKS.curved.buildings, width: 4 } }, m: mast })));
    expectSameHouses(() => land(rows), () => land(changed(rows, [4, 4], 'c')));
  });

  it.each(FORMS)('finds the houses after one change upon another: %s', form => {
    let rows: readonly string[] = ALL;
    let before = landOf(rows, form);
    housesIn(before);
    for (let step = 0; step < 12; step++) {
      const by = (of: number, count: number) => Math.floor(hash(step, of, 5) * count);
      const at: At = [by(1, rows[0].length), by(2, rows.length)];
      rows = changed(rows, at, 'cccccngkrwdsmt?'[by(4, 15)]);
      const next = landOf(rows, form);
      changedBetween(before, next);
      expect(housesIn(next), `change ${step + 1} at ${at.join()}`).toEqual(housesIn(landOf(rows, form), true));
      before = next;
    }
  });
});

describe('readTileRecipe with buildings', () => {
  const city = { ground: { base: '#8d7c68' }, buildings: { form: 'gabled', walls: ['#e2d2b0'] } };

  it('fills in how high and how wide they are', () => {
    expect(readTileRecipe(city)).toEqual({ recipe: expect.objectContaining({ buildings: { form: 'gabled', walls: ['#e2d2b0'], storeys: 2, width: 9 } }) as unknown, problems: [] });
  });

  it.each(Object.entries({
    'a liquid': { liquid: true },
    'a strip': { strip: { width: 4 } },
    'a gate': { gate: { across: { width: 8, height: 8, shapes: [{ kind: 'rect', x: 0, y: 0, w: 8, h: 8, color: '#000000' }] } } },
    'props that grow': { props: [{ grows: true, width: 20, height: 18, amount: 4, shapes: [{ kind: 'peak', x: 0, y: 0, w: 20, h: 18, color: '#777777' }] }] },
  }))('leaves them out with %s', (_, other) => {
    const { recipe, problems } = readTileRecipe({ ...city, ...other });
    expect(recipe).not.toHaveProperty('buildings');
    expect(problems.map(({ path }) => path)).toEqual([['buildings']]);
  });

  it('leaves them out without a colour for the walls', () => {
    const { recipe, problems } = readTileRecipe({ ...city, buildings: { form: 'flat' } });
    expect(recipe).not.toHaveProperty('buildings');
    expect(problems.map(({ path }) => path.join('.'))).toEqual(['buildings.walls']);
  });
});
