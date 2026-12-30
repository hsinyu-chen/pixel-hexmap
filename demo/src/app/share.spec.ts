import { TestBed } from '@angular/core/testing';
import { STYLE_IDS, TERRAIN_KINDS } from 'pixel-hexmap';
import { paramsOf, recipeOf } from 'pixel-hexmap/draw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_BLOCKS, MOST_ADDED, MOST_BLOCKS, readBlockLook, type BlockLook } from './blocks';
import { MapState } from './map-state';
import { FRESH_SEED, madeOf } from './random-map';
import { packed, readShared, unpacked, type SharedMap } from './share';
import { READY_MAPS, whenReady } from './ready-maps';
import { CHANGED, EVERY_CELL, FULL, KINDS, RANDOM, READY_MADE } from './testing/links-of-28-kinds';

describe('a link', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [{ provide: FRESH_SEED, useValue: () => 'k7f3' }] }));
  const state = () => TestBed.inject(MapState);
  const VINEYARD = TERRAIN_KINDS.length;

  it('carries the map with all that decides how it looks', async () => {
    const one = state();
    one.styleId.set('parchment');
    one.set('density', 'dense');
    one.copy();
    one.set('style', 'gothic');
    one.rename('黑森林 🌲');
    one.copyAsRecipe();
    one.paint([3], true);
    one.fog.set(true);
    one.walk(40);
    const shared = one.shared();
    expect(await unpacked((await packed(shared))!)).toEqual(shared);
  });

  it('carries more than 36 blocks', async () => {
    const one = state();
    for (let i = 0; i < 30; i++) {
      one.copy();
      one.rename(`Wood ${i}`);
      one.paint([i], true);
    }
    const back = (await unpacked((await packed(one.shared()))!))!;
    expect(back.cells.slice(0, 30).map(place => back.blocks[place].name)).toEqual(Array.from({ length: 30 }, (_, i) => `Wood ${i}`));
  });

  it('carries every built-in picture as a recipe unchanged', () => {
    for (const style of STYLE_IDS) {
      for (const kind of TERRAIN_KINDS) {
        const look = readBlockLook(recipeOf(kind, { style }))!;
        expect(recipeOf(look)).toEqual(recipeOf(kind, { style }));
        expect(readBlockLook(JSON.parse(JSON.stringify(look)))).toEqual(look);
      }
    }
  });

  it('carries the recipe that is shown while another is half written', async () => {
    const one = state();
    one.take(VINEYARD);
    one.writeRecipe('{"ground": {"base": "#ff0000"}}');
    one.writeRecipe('{"ground": ');
    expect((await unpacked((await packed(one.shared()))!))!.blocks[VINEYARD].look).toMatchObject({ ground: { base: '#ff0000' } });
  });

  it('is short enough to send', async () => {
    const one = state();
    expect(one.random().land).toBe('continent');
    expect((await packed(one.shared()))!.length).toBeLessThan(1700);
    one.show(READY_MAPS.island());
    expect((await packed(one.shared()))!.length).toBeLessThan(1500);
  });

  describe('to a random map too large to carry each cell of', () => {
    it('carries what it was made with and what was painted on it, and is short', async () => {
      const one = state();
      one.makeRandom({ size: '300 × 300', towns: 30 });
      expect((await packed(one.shared()))!.length).toBeLessThan(1100);
      one.copy();
      one.paint([5, 700, 80_000], true);
      one.walk(400);
      const text = (await packed(one.shared()))!;
      expect(text.length).toBeLessThan(1200);
      const [shared, random] = [one.shared(), one.random()];
      expect(await unpacked(text)).toEqual({ ...shared, blocks: shared.blocks });
      one.makeRandom({ size: '36 × 22' });
      one.open((await unpacked(text))!);
      expect([one.shared(), one.random()]).toEqual([shared, random]);
      one.undo();
      expect(one.random().size).toBe('36 × 22');
    });

    it('is not read where that does not hold together', () => {
      const one = state();
      one.makeRandom({ size: '100 × 70' });
      const { cells: _cells, cols: _cols, rows: _rows, ...shared } = one.shared();
      const good = { v: 4, ...shared, painted: [0, 1] };
      expect(readShared(good)).toMatchObject({ cols: 100, rows: 70 });
      for (const wrong of [{ painted: [0] }, { painted: [7000, 1] }, { painted: [0, 99] }, { painted: null }, { random: null }, { v: 3 }]) expect(readShared({ ...good, ...wrong })).toBeNull();
    });
  });

  describe('to a ready-made map', () => {
    /** The page with Taiwan on it, whose blocks beside those of a kind alone stand behind one that was added. */
    async function painted(): Promise<MapState> {
      const one = state();
      one.copy();
      one.show(await whenReady('taiwan'));
      one.set('density', 'dense');
      one.take(VINEYARD + 1);
      one.remove();
      one.paint([5, 700, 80_000], true);
      return one;
    }

    it('carries what was painted on it, whatever became of its blocks, and is short', async () => {
      const one = await painted();
      const shared = one.shared();
      expect(shared).toMatchObject({ ready: { id: 'taiwan' }, cols: 571, rows: 775 });
      const text = (await packed(shared))!;
      expect(text.length).toBeLessThan(1500);
      expect(await unpacked(text)).toEqual(shared);
      one.makeRandom({});
      expect([one.ready(), one.shared().ready]).toEqual([null, undefined]);
      one.open((await unpacked(text))!);
      expect(one.shared()).toEqual(shared);
      one.undo();
      expect(one.ready()).toBeNull();
    });

    it('is not read where that does not hold together', async () => {
      const { cells: _cells, cols: _cols, rows: _rows, ...shared } = (await painted()).shared();
      const good = { v: 5, ...shared, places: Array<number>(18).fill(0), painted: [0, 1] };
      const taiwan = await whenReady('taiwan');
      expect(readShared(good, null, taiwan)).toMatchObject({ cols: 571, rows: 775, ready: { id: 'taiwan' } });
      expect(readShared(good)).toBeNull();
      for (const wrong of [{ painted: [0] }, { painted: [442_525, 1] }, { places: [0] }, { places: Array<number>(18).fill(99) }, { places: null }, { v: 3 }]) {
        expect(readShared({ ...good, ...wrong }, null, taiwan)).toBeNull();
      }
    });

    it('says so where that cannot be fetched, not that the link is broken', async () => {
      const text = (await packed((await painted()).shared()))!;
      vi.spyOn(READY_MAPS, 'taiwan').mockRejectedValueOnce(new Error('offline'));
      await expect(unpacked(text)).rejects.toThrow('offline');
    });
  });

  describe('made when there were fewer kinds', () => {
    const looksOf = ({ cells, blocks }: SharedMap) => cells.map(place => blocks[place].look);
    const painted = KINDS.map(kind => ({ kind }));

    it('has every kind in the cells it was in', async () => {
      expect(looksOf((await unpacked(EVERY_CELL))!)).toEqual([...painted, ...painted]);
    });

    it('has the names and the settings of its kinds, and as many blocks of its own as it had', async () => {
      const { blocks } = (await unpacked(CHANGED))!;
      expect(blocks.slice(0, BUILTIN_BLOCKS.length).filter(({ name }) => name)).toMatchObject(['forest', 'square', 'town', 'river', 'void'].map(kind => ({ from: kind, name: `My ${kind}`, look: { kind, tone: 'dark' } })));
      const full = (await unpacked(FULL))!;
      expect(full.blocks).toHaveLength(MOST_BLOCKS);
      expect(looksOf(full).slice(0, KINDS.length)).toEqual(painted);
    });

    it.each([[RANDOM, 500], [READY_MADE, 200_000]])('has what was painted over another map, and that map around it', async (link, at) => {
      const back = (await unpacked(link))!;
      expect(looksOf(back).slice(at, at + KINDS.length)).toEqual(painted);
      const under = back.ready ?? madeOf(back.random!);
      // A setting can be what a kind has without it by now.
      const drawnAs = (look: BlockLook) => JSON.stringify(['kind' in look ? look.kind : look, paramsOf(recipeOf(look))]);
      const [were, are] = [under.looks.map(look => drawnAs(readBlockLook(look)!)), back.blocks.map(({ look }) => drawnAs(look))];
      const changed = back.cells.flatMap((place, cell) => (are[place] === were[under.cells[cell]] ? [] : [cell]));
      expect(changed.filter(cell => cell < at || cell >= at + back.blocks.length)).toEqual([]);
      expect(back.cells.length).toBeGreaterThan(at + back.blocks.length);
    });
  });

  it.each(['', '%%%', 'abc', 'eJwDAAAAAAE'])('gives nothing for %j', async text => {
    expect(await unpacked(text)).toBeNull();
  });

  it('gives nothing for a text that unpacks to more than any map takes', async () => {
    const withText = (length: number): SharedMap => {
      const { blocks, ...shared } = state().shared();
      return { ...shared, blocks: [...blocks, { from: 'grass', number: 2, name: ' '.repeat(length), look: { kind: 'grass' } }] };
    };
    const linkOf = async (length: number) => {
      const bytes = await new Response(new Blob([JSON.stringify({ v: 3, ...withText(length) })]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
      return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_');
    };
    expect(await unpacked(await linkOf(1000))).not.toBeNull();
    expect(await unpacked(await linkOf(300_000))).toBeNull();
    expect(await packed(withText(300_000))).toBeNull();
  });

  describe('that somebody wrote', () => {
    const sparse = { from: 'forest', number: 2, look: { kind: 'forest', density: 'sparse' } };
    const FIRST_ADDED = BUILTIN_BLOCKS.length;
    const good = { v: 3, cols: 2, rows: 2, cells: [0, 0, FIRST_ADDED, FIRST_ADDED], blocks: [...BUILTIN_BLOCKS, sparse], style: 'gothic', scale: 'village', gridLines: false, fog: false, walked: [3] };

    it.each<[string, object | null]>([
      ['nothing', null],
      ['another version', { ...good, v: 2 }],
      ['no columns', { ...good, cols: 0 }],
      ['too many cells', { ...good, cols: 1000, rows: 1000 }],
      ['too few cells', { ...good, cells: [0, 0, 0] }],
      ['cells as a text', { ...good, cells: '0000' }],
      ['a block that does not exist', { ...good, cells: [0, 0, 0, FIRST_ADDED + 1] }],
      ['a cell that is no block', { ...good, cells: [0, 0, 0, -1] }],
      ['no blocks', { ...good, blocks: undefined }],
      ['too many blocks', { ...good, blocks: [...BUILTIN_BLOCKS, ...Array.from({ length: MOST_ADDED + 1 }, () => sparse)] }],
      ['a style that does not exist', { ...good, style: 'constructor' }],
    ])('is not read with %s', (_what, raw) => {
      expect(readShared(good)).not.toBeNull();
      expect(readShared(raw)).toBeNull();
    });

    it('is read by what its blocks come from, whichever kinds are missing in it and wherever they are', () => {
      const [grass, farmland, ...others] = BUILTIN_BLOCKS;
      const read = readShared({ ...good, cells: [0, 1, others.length, others.length + 1], blocks: [sparse, ...others, grass] })!;
      expect(read.blocks).toMatchObject([grass, farmland, ...others, sparse]);
      expect(read.cells).toEqual([FIRST_ADDED, 2, FIRST_ADDED - 1, 0]);
    });

    it('is read without what is wrong in it where it can be drawn all the same', () => {
      const blocks: unknown[] = [
        ...good.blocks,
        { from: 'vineyard', number: 1, name: ' My \n vines ', look: { ground: 'broken' } },
        { from: 'vineyard', number: 1, look: { ground: { base: '#ffffff' } } },
        { from: 'constructor', number: -3, name: 7, look: { ground: { base: '#000000' } } },
        { from: 'sea', number: 2, name: 'x'.repeat(100), look: { kind: 'forest', tone: 'loud', size: 'large' } },
        null,
      ];
      blocks[1] = { ...BUILTIN_BLOCKS[1], look: { kind: 'castle' } };
      blocks[2] = { ...BUILTIN_BLOCKS[2], look: { kind: 'forest' }, name: 'Park' };
      const cells = [0, 1, FIRST_ADDED + 1, FIRST_ADDED + 5];
      const read = readShared({ ...good, scale: 'town', walked: [9, -1, 'x', 1], cells, blocks })!;
      expect(read).toMatchObject({ cells, scale: 'region', walked: [1] });
      expect(read.blocks.slice(1, 3)).toEqual([BUILTIN_BLOCKS[1], { ...BUILTIN_BLOCKS[2], name: 'Park' }]);
      expect(read.blocks.slice(BUILTIN_BLOCKS.length)).toMatchObject([
        sparse,
        { from: 'grass', number: 2, name: 'My vines', look: { kind: 'grass' } },
        { from: 'vineyard', number: 1, look: { ground: { base: '#ffffff' } } },
        { from: 'recipe', number: 1, name: undefined, look: { ground: { base: '#000000' } } },
        { from: 'forest', number: 3, name: 'x'.repeat(40), look: { kind: 'forest', size: 'large' } },
        { from: 'grass', number: 3, look: { kind: 'grass' } },
      ]);
    });
  });
});
