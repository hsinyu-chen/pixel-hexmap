import { TestBed } from '@angular/core/testing';
import { TERRAIN_KINDS, UNSEEN, type TerrainKind, type TerrainLook, type WrittenRecipe } from 'pixel-hexmap';
import { recipeOf } from 'pixel-hexmap/draw';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILTIN_BLOCKS, MOST_ADDED, MOST_BLOCKS, type Block } from './blocks';
import { MapState, asItComes } from './map-state';
import { FIRST_RANDOM, FRESH_SEED } from './random-map';
import { packed, readShared, unpacked } from './share';
import { READY_MAPS, whenReady } from './ready-maps';

const WHITE = '{"ground": {"base": "#ffffff"}}';

describe('MapState', () => {
  let drawn: number;
  beforeEach(() => {
    drawn = 0;
    TestBed.configureTestingModule({ providers: [{ provide: FRESH_SEED, useValue: () => `seed${++drawn}` }] });
  });

  const state = () => TestBed.inject(MapState);
  const onIsland = () => {
    const one = state();
    one.show(READY_MAPS.island());
    one.forget();
    return one;
  };
  const placeOf = (kind: TerrainKind) => TERRAIN_KINDS.indexOf(kind);
  const VINEYARD = TERRAIN_KINDS.length;
  const called = ({ from, number, name }: Block) => name ?? `${from} ${number}`;
  const added = (one: MapState) => one.blocks().slice(TERRAIN_KINDS.length).map(called);
  const base = ({ look }: Block) => (look as WrittenRecipe).ground.base;
  const cellsOf = (one: MapState, place: number) => one.cells().flatMap((at, cell) => (at === place ? [cell] : []));

  describe('with a ready-made map', () => {
    it('shows it, and brings back with Undo what was there', async () => {
      const one = state();
      const before = one.shared();
      one.show(await whenReady('taiwan'));
      expect([one.ready(), one.styleId(), one.opened().isFar]).toEqual([expect.objectContaining({ id: 'taiwan' }), 'modern', true]);
      one.undo();
      expect(one.shared()).toEqual(before);
      expect([one.ready(), one.opened().isFar]).toEqual([null, false]);
    });

    it('is as it comes until anything about it is changed', async () => {
      const one = state();
      const map = await whenReady('taiwan');
      one.show(map);
      const isAsItCame = () => one.isAs(asItComes(map));
      expect(isAsItCame()).toBe(true);
      const changes: (() => void)[] = [() => one.paint([0], true), () => one.set('density', 'dense'), () => one.copy()];
      for (const change of changes) {
        change();
        expect(isAsItCame()).toBe(false);
        one.undo();
        expect(isAsItCame()).toBe(true);
      }
      one.fog.set(true);
      expect(isAsItCame()).toBe(false);
    });

    it('comes without the blocks of another one, but for those that somebody changed', async () => {
      const one = state();
      const [taiwan, kingdom] = [await whenReady('taiwan'), await whenReady('kingdom')];
      const painted = (await unpacked((await packed(asItComes(taiwan)))!))!;
      for (const begin of [() => one.show(taiwan), () => one.open(asItComes(taiwan)), () => one.open(painted)]) {
        begin();
        expect(added(one).length).toBeGreaterThan(1);
        one.show(kingdom);
        expect(one.isAs(asItComes(kingdom))).toBe(true);
      }
      one.show(taiwan);
      one.take(VINEYARD + 1);
      one.rename('Mine');
      one.show(kingdom);
      expect(added(one)).toEqual(['vineyard 1', 'Mine']);
    });

    it('has no fog and no grid lines on one that is to be looked at alone, and what there was after Undo', async () => {
      const one = state();
      one.fog.set(true);
      one.gridLines.set(true);
      one.show(await whenReady('kingdom'));
      expect([one.near() !== null, one.fog(), one.gridLines()]).toEqual([true, false, false]);
      one.undo();
      expect([one.near(), one.fog(), one.gridLines()]).toEqual([null, true, true]);
      one.show(await whenReady('kingdom'));
      one.another();
      one.fog.set(true);
      one.gridLines.set(true);
      one.undo();
      expect([one.near() !== null, one.fog(), one.gridLines()]).toEqual([true, false, false]);
    });
  });

  describe('that waits for a map', () => {
    it('gives it once it is there, or says what went wrong', async () => {
      const one = state();
      const coming = one.awaited(Promise.resolve('map'));
      expect([one.isMaking(), one.isOpening()]).toEqual([true, true]);
      expect([await coming, one.isMaking()]).toEqual(['map', false]);
      await expect(one.awaited(Promise.reject(new Error('offline')))).rejects.toThrow('offline');
      expect(one.isMaking()).toBe(false);
    });

    it('gives nothing where another map came before it, or Undo gave it up', async () => {
      const one = state();
      const givenUp = [() => one.another(), () => one.undo(), () => void one.awaited(Promise.resolve('later'))];
      for (const giveUp of givenUp) {
        const late = one.awaited(Promise.reject(new Error('offline')));
        giveUp();
        expect(await late).toBeUndefined();
      }
    });
  });

  it('makes a very large map in a worker, shows it once it is there, and drops it when something else is asked for', () => {
    const workers: { posted?: unknown; isEnded?: boolean; onmessage?: (event: object) => void }[] = [];
    vi.stubGlobal('Worker', class {
      isEnded = false;
      posted: unknown;
      constructor() { workers.push(this); }
      postMessage(settings: unknown) { this.posted = settings; }
      terminate() { this.isEnded = true; }
    });
    const one = state();
    const before = one.cells();
    one.makeRandom({ size: '1000 × 1000' });
    expect([one.isMaking(), one.cells(), one.asked().size, one.random().size]).toEqual([true, before, '1000 × 1000', FIRST_RANDOM.size]);
    one.makeRandom({ seed: 'large' });
    expect(workers.map(({ isEnded }) => isEnded)).toEqual([true, false]);
    expect(workers[1].posted).toEqual({ ...FIRST_RANDOM, size: '1000 × 1000', seed: 'large' });
    workers[1].onmessage!({ data: { cols: 2, rows: 1, cells: [0, 1], looks: ['sea', 'grass'], walked: [1] } });
    expect([one.isMaking(), one.size(), one.cells(), one.random().seed]).toEqual([false, { cols: 2, rows: 1 }, [placeOf('sea'), placeOf('grass')], 'large']);
    one.makeRandom({ seed: 'other' });
    one.undo();
    expect([one.isMaking(), workers[2].isEnded, one.random().seed]).toEqual([false, true, 'large']);
    one.undo();
    expect(one.cells()).toEqual(before);
    one.makeRandom({ size: '1000 × 1000' });
    one.copy();
    one.remove();
    expect([one.isMaking(), workers[3].isEnded]).toEqual([true, false]);
    one.show(READY_MAPS.island());
    expect([one.isMaking(), workers[3].isEnded]).toEqual([false, true]);
    vi.unstubAllGlobals();
  });

  it('starts with every kind of terrain, the vineyard, the forest to paint with, and a random map that is no step to undo', () => {
    const one = state();
    expect(one.blocks().slice(0, VINEYARD).map(({ look }) => look)).toEqual(TERRAIN_KINDS.map(kind => ({ kind })));
    expect(added(one)).toEqual(['vineyard 1']);
    expect(called(one.block())).toBe('forest 1');
    expect(one.random()).toEqual({ ...FIRST_RANDOM, seed: 'seed1' });
    expect([one.isRandom(), one.canUndo()]).toEqual([true, false]);
    const { size, cells } = one;
    expect(new Set(cells()).size).toBeGreaterThan(5);
    expect(cells()).toHaveLength(size().cols * size().rows);
  });

  it('takes a stroke back at once, and one that changed nothing with the one before it', () => {
    const one = state();
    const start = one.cells();
    one.take(placeOf('snow'));
    one.paint([1, 2], true);
    one.paint([3], false);
    one.paint([1], true);
    one.styleId.set('oasis');
    expect(one.cells()[2]).toBe(placeOf('snow'));
    one.undo();
    expect(one.cells()).toBe(start);
    expect(one.canUndo()).toBe(false);
    expect(one.styleId()).toBe('oasis');
  });

  it('brings back the map that another took the place of', () => {
    const one = state();
    const before = one.shared();
    const looks: TerrainLook[] = [{ kind: 'forest', density: 'sparse' }];
    expect(one.show({ cols: 2, rows: 1, cells: [0, 0], looks, scale: 'village', walked: [1] })).toBe(true);
    expect(one.shared()).toMatchObject({ cols: 2, rows: 1, cells: [VINEYARD + 1, VINEYARD + 1], scale: 'village', walked: [1] });
    one.undo();
    expect(one.shared()).toEqual(before);
  });

  describe('with a random map', () => {
    it('makes another each time with the settings there are, and brings the one before back with its settings', () => {
      const one = state();
      const start = one.shared();
      one.makeRandom({ land: 'inland', seed: 'a' });
      const [first, settings] = [one.shared(), one.random()];
      one.another();
      expect(one.random()).toEqual({ ...settings, seed: one.random().seed });
      expect(one.cells()).not.toEqual(first.cells);
      one.undo();
      expect([one.shared(), one.random()]).toEqual([first, settings]);
      one.undo();
      expect([one.shared(), one.canUndo()]).toEqual([start, false]);
    });

    it('takes a change that goes on back at once', () => {
      const one = state();
      const [start, settings] = [one.shared(), one.random()];
      const turn = Symbol();
      for (const moisture of [0.1, 0.2, 0.3]) one.makeRandom({ moisture }, turn);
      one.undo();
      expect([one.shared(), one.random(), one.canUndo()]).toEqual([start, settings, false]);
    });

    it('draws it with the blocks of its kinds as they are set, and adds none, however many there are', () => {
      const one = state();
      one.set('density', 'dense');
      while (!one.isFull()) one.copy();
      const blocks = one.blocks();
      one.scale.set('village');
      one.another();
      expect(one.blocks()).toEqual(blocks);
      expect(one.cells()).toContain(placeOf('forest'));
      expect(Math.max(...one.cells())).toBeLessThan(TERRAIN_KINDS.length);
      expect(one.scale()).toBe('region');
    });

    it('knows its own map from one that was painted over and from any other', () => {
      const one = state();
      one.paint([0, 1], true);
      expect(one.isRandom()).toBe(false);
      one.undo();
      expect(one.isRandom()).toBe(true);
      one.show(READY_MAPS.village());
      expect(one.isRandom()).toBe(false);
      one.undo();
      one.another();
      expect(one.isRandom()).toBe(true);
    });

    it('leaves its settings out of a link', () => {
      const one = state();
      const keys = Object.keys(one.shared());
      one.another();
      expect(Object.keys(one.shared())).toEqual(keys);
    });
  });

  it('brings back all that opening a link changed', () => {
    const one = state();
    one.copy();
    one.set('tone', 'dark');
    const before = one.shared();
    one.open({ ...before, cols: 1, rows: 1, cells: [0], style: 'space', blocks: before.blocks.slice(0, BUILTIN_BLOCKS.length), fog: true, walked: [0] });
    expect(called(one.block())).toBe('forest 1');
    one.undo();
    expect(one.shared()).toEqual(before);
  });

  describe('with a copy', () => {
    it('sets it apart from what it is a copy of, on every cell painted with it', () => {
      const one = state();
      one.copy();
      expect(called(one.block())).toBe('forest 2');
      one.set('density', 'dense');
      one.paint([0, 1], true);
      one.take(placeOf('forest'));
      one.paint([2], true);
      expect(one.blocks()[one.cells()[0]].look).toEqual({ kind: 'forest', density: 'dense' });
      expect(one.blocks()[one.cells()[2]].look).toEqual({ kind: 'forest' });
      one.take(one.cells()[0]);
      one.set('style', 'gothic');
      expect(one.map().looks[one.cells()[1]]).toEqual({ kind: 'forest', style: 'gothic', density: 'dense' });
      one.reset();
      expect(one.block().look).toEqual({ kind: 'forest' });
    });

    it('sets a copied recipe apart, too', () => {
      const one = state();
      one.take(VINEYARD);
      one.copy();
      one.set('tone', 'dark');
      expect([one.blocks()[VINEYARD].look, one.block().look].map(look => (look as WrittenRecipe).tone)).toEqual([undefined, 'dark']);
      expect(JSON.parse(one.recipeText()!)).toMatchObject({ tone: 'dark' });
    });

    it('counts a setting put back to normal as none', () => {
      const one = state();
      one.set('size', 'large');
      one.set('size', 'normal');
      expect(one.block().look).toEqual({ kind: 'forest' });
    });

    it('keeps a setting at normal where the look has another without it', () => {
      const one = state();
      one.take(TERRAIN_KINDS.indexOf('city'));
      one.set('density', 'normal');
      expect(one.block().look).toEqual({ kind: 'city', density: 'normal' });
    });

    it('gives each a name of its own', () => {
      const one = state();
      one.copy();
      one.copy();
      one.rename('  Dark \n wood ');
      one.copy();
      one.copy();
      expect(added(one)).toEqual(['vineyard 1', 'forest 2', 'Dark wood', 'Dark wood 2', 'Dark wood 3']);
      one.rename('x'.repeat(50));
      expect(one.block().name).toBe('x'.repeat(40));
      one.copy();
      expect(one.block().name).toBe(`${'x'.repeat(38)} 2`);
      one.rename(' ');
      expect(called(one.block())).toBe('forest 6');
    });

    it('makes one with the recipe of a built-in picture in the style of the map', () => {
      const one = state();
      one.styleId.set('gothic');
      one.set('tone', 'dark');
      expect(one.recipeText()).toBeNull();
      const drawn = recipeOf(one.block().look, one.style());
      one.copyAsRecipe();
      expect(called(one.block())).toBe('forest 2');
      expect(recipeOf(one.block().look)).toEqual(drawn);
      expect(JSON.parse(one.recipeText()!)).toEqual(one.block().look);
    });

    it('takes no more than there is room for', () => {
      const one = state();
      for (let i = 0; i < MOST_ADDED + 5; i++) one.copy();
      expect(one.blocks()).toHaveLength(MOST_BLOCKS);
      const [before, blocks] = [one.shared(), one.blocks()];
      one.copyAsRecipe();
      expect(one.show({ cols: 1, rows: 1, cells: [0], looks: [{ kind: 'sea', tone: 'warm' }] })).toBe(false);
      expect(one.shared()).toEqual(before);
      expect(one.blocks()).toBe(blocks);
    });
  });

  describe('that removes a block', () => {
    it('gives the cells of a kind with settings back to that kind, and leaves the others with theirs', () => {
      const one = onIsland();
      one.take(placeOf('swamp'));
      one.copy();
      const swamp2 = one.chosen();
      one.paint([0], true);
      one.take(placeOf('sea'));
      one.copy();
      one.paint([1], true);
      one.take(swamp2);
      const fields = cellsOf(one, VINEYARD);
      one.remove();
      expect(added(one)).toEqual(['vineyard 1', 'sea 2']);
      expect(called(one.block())).toBe('swamp 1');
      expect(one.cells().slice(0, 2).map(place => called(one.blocks()[place]))).toEqual(['swamp 1', 'sea 2']);
      expect(cellsOf(one, VINEYARD)).toEqual(fields);
    });

    it('changes no cell where the block is nowhere on the map', () => {
      const one = onIsland();
      const cells = one.cells();
      one.take(placeOf('swamp'));
      one.copy();
      one.remove();
      expect(one.cells()).toBe(cells);
    });

    it('turns the cells of a recipe to grass', () => {
      const one = onIsland();
      const fields = cellsOf(one, VINEYARD);
      expect(fields.length).toBeGreaterThan(3);
      one.take(VINEYARD);
      one.remove();
      expect(new Set(fields.map(cell => one.cells()[cell]))).toEqual(new Set([placeOf('grass')]));
      expect(called(one.block())).toBe('grass 1');
      expect(added(one)).toEqual([]);
    });

    it('keeps those that are always there', () => {
      const one = state();
      one.remove();
      expect(one.blocks()).toHaveLength(VINEYARD + 1);
      expect(one.canUndo()).toBe(false);
    });
  });

  it.each<[string, (one: MapState) => void, string]>([
    ['a copy', one => one.copy(), 'forest 1'],
    ['a copy as a recipe', one => one.copyAsRecipe(), 'forest 1'],
    ['a removal', one => one.remove(), 'grass 1'],
    ['a name', one => one.rename('Wine'), 'vineyard 1'],
    ['a setting', one => one.set('size', 'large'), 'vineyard 1'],
    ['a recipe', one => ['{', WHITE.slice(0, -1), WHITE].forEach(text => one.writeRecipe(text)), 'vineyard 1'],
  ])('takes back %s, and chooses the forest where the chosen block is gone', (what, act, chosen) => {
    const one = state();
    if (!what.startsWith('a copy')) one.take(VINEYARD);
    const before = one.shared();
    act(one);
    expect(one.shared()).not.toEqual(before);
    one.undo();
    expect(one.shared()).toEqual(before);
    expect(called(one.block())).toBe(chosen);
    expect(one.canUndo()).toBe(false);
  });

  it('takes the reset of settings back', () => {
    const one = state();
    one.set('density', 'dense');
    one.reset();
    one.undo();
    expect(one.block().look).toEqual({ kind: 'forest', density: 'dense' });
  });

  describe('where a recipe is written', () => {
    it('keeps the last look that could be read, and the text as it is typed', () => {
      const one = state();
      one.take(VINEYARD);
      for (const text of [WHITE, WHITE.slice(0, 20), '']) {
        one.writeRecipe(text);
        expect(one.recipeText()).toBe(text);
        expect(base(one.block())).toBe('#ffffff');
      }
    });

    it('goes back to what could be read once another block is chosen', () => {
      const one = state();
      one.take(VINEYARD);
      one.writeRecipe(WHITE);
      one.writeRecipe('{"ground": ');
      one.take(VINEYARD);
      expect(one.recipeText()).toBe('{"ground": ');
      one.take(placeOf('sea'));
      one.take(VINEYARD);
      expect(JSON.parse(one.recipeText()!)).toMatchObject({ ground: { base: '#ffffff' } });
    });

    it('keeps a half-written text through the undo of a stroke, and drops it with its own', () => {
      const one = state();
      one.take(VINEYARD);
      const before = one.recipeText();
      one.writeRecipe('{');
      one.paint([0], true);
      one.undo();
      expect(one.recipeText()).toBe('{');
      one.undo();
      expect(one.recipeText()).toBe(before);
    });

    describe('and only half', () => {
      const HALF = '{"ground": {"base": "#12';
      const halfWritten = () => {
        const one = state();
        one.take(VINEYARD);
        one.writeRecipe(WHITE);
        one.writeRecipe(HALF);
        return one;
      };

      it('keeps the text while other maps are loaded, and when they are undone', () => {
        const one = halfWritten();
        one.another();
        expect(one.recipeText()).toBe(HALF);
        one.show(READY_MAPS.village());
        expect(one.recipeText()).toBe(HALF);
        one.undo();
        one.undo();
        expect(one.recipeText()).toBe(HALF);
      });

      it('keeps the text through a link that has the same block, and brings it back after one with another', () => {
        const one = halfWritten();
        const link = JSON.stringify({ v: 3, ...one.shared() });
        one.open(readShared(JSON.parse(link))!);
        expect(one.recipeText()).toBe(HALF);
        one.open(readShared(JSON.parse(link.replace('#ffffff', '#abcdef')))!);
        expect(JSON.parse(one.recipeText()!)).toMatchObject({ ground: { base: '#abcdef' } });
        one.undo();
        expect(one.recipeText()).toBe(HALF);
        expect(base(one.block())).toBe('#ffffff');
      });

      it('keeps the text through a new name and its undo', () => {
        const one = halfWritten();
        one.rename('Wine');
        expect(one.recipeText()).toBe(HALF);
        one.undo();
        expect(one.recipeText()).toBe(HALF);
      });

      it('writes a setting in its place, which undo takes back', () => {
        const one = halfWritten();
        one.set('tone', 'dark');
        expect(JSON.parse(one.recipeText()!)).toMatchObject({ ground: { base: '#ffffff' }, tone: 'dark' });
        one.set('tone', 'normal');
        expect(JSON.parse(one.recipeText()!)).toEqual(one.block().look);
        one.undo();
        one.undo();
        expect(one.recipeText()).toBe(HALF);
        expect(base(one.block())).toBe('#ffffff');
      });

      it('gives the text to no other block of the same content', () => {
        const one = state();
        one.take(VINEYARD);
        one.writeRecipe(WHITE);
        one.copy();
        const same = one.chosen();
        one.take(VINEYARD);
        one.writeRecipe(HALF);
        one.set('tone', 'dark');
        one.take(same);
        one.undo();
        expect(one.chosen()).toBe(same);
        expect(JSON.parse(one.recipeText()!)).toEqual(one.block().look);
      });
    });

    it('takes back only what was typed since anything else was done', () => {
      const one = state();
      one.take(VINEYARD);
      one.writeRecipe(WHITE);
      one.set('tone', 'dark');
      one.writeRecipe(WHITE.replace('ffffff', '000000'));
      one.undo();
      expect(one.block().look).toMatchObject({ ground: { base: '#ffffff' }, tone: 'dark' });
    });
  });

  describe('with a map that brings its looks', () => {
    it('takes the blocks that are there, adds what is missing once, and nothing the second time', () => {
      const one = state();
      one.take(placeOf('forest'));
      one.set('tone', 'dark');
      const looks: TerrainLook[] = ['sea', { kind: 'forest', tone: 'dark', size: 'normal' }, { kind: 'forest', density: 'sparse' }, JSON.parse(WHITE), 'desert', { density: 'sparse', kind: 'forest' }];
      const map = { cols: 5, rows: 1, cells: [0, 1, 2, 3, 5], looks };
      one.show(map);
      expect(one.cells().map(place => called(one.blocks()[place]))).toEqual(['sea 1', 'forest 1', 'forest 2', 'recipe 1', 'forest 2']);
      expect(added(one)).toEqual(['vineyard 1', 'forest 2', 'recipe 1']);
      const before = one.blocks();
      one.show(map);
      expect(one.blocks()).toEqual(before);
    });

    it('takes the block of a kind as it is set for one without settings, and adds one with others', () => {
      const one = state();
      one.set('density', 'dense');
      one.copy();
      one.reset();
      const before = one.blocks();
      one.show({ cols: 3, rows: 1, cells: [0, 1, 2], looks: ['forest', { kind: 'forest' }, { kind: 'forest', density: 'normal' }] });
      expect(one.cells()).toEqual([placeOf('forest'), placeOf('forest'), placeOf('forest')]);
      expect(one.blocks()).toEqual(before);
      one.show({ cols: 1, rows: 1, cells: [0], looks: [{ kind: 'forest', density: 'sparse' }] });
      expect(called(one.blocks()[one.cells()[0]])).toBe('forest 3');
    });

    it('gives what has no look the colour it has on that map', () => {
      const one = state();
      one.show({ cols: 3, rows: 1, cells: [0, 1, 2], looks: ['plain', null, undefined] });
      expect(one.cells().map(place => base(one.blocks()[place]))).toEqual([0, 1, 2].map(index => recipeOf('plain', {}, index).ground.base));
      const dark: TerrainLook = { kind: 'plain', tone: 'dark' };
      one.show({ cols: 1, rows: 1, cells: [1], looks: ['sea', dark] });
      expect(recipeOf(one.blocks()[one.cells()[0]].look)).toEqual(recipeOf(dark, {}, 1));
    });
  });

  it('adds a made block, takes it unless somebody did something meanwhile, and gives it a name of its own', () => {
    const one = state();
    const look: WrittenRecipe = JSON.parse(WHITE);
    expect(one.addMade(look, ' Glass \n desert ', one.moment())).toMatchObject({ from: 'recipe', number: 1, name: 'Glass desert' });
    expect(called(one.block())).toBe('Glass desert');
    const moment = one.moment();
    one.paint([0], true);
    expect(one.addMade(look, 'Glass desert', moment)).toMatchObject({ number: 2, name: 'Glass desert 2' });
    expect(called(one.block())).toBe('Glass desert');
    one.undo();
    expect(added(one)).toEqual(['vineyard 1', 'Glass desert']);
    while (!one.isFull()) one.copy();
    expect(one.addMade(look, 'More', one.moment())).toBeNull();
    expect(one.blocks()).toHaveLength(MOST_BLOCKS);
  });

  it.each([
    ['A junkyard of rusty metal and old machine parts', 'A junkyard of rusty metal and old'],
    ['A junkyard of rusty metal and old engine parts', 'A junkyard of rusty metal and old engine'],
    ['Glass '.repeat(2) + 'x'.repeat(40), 'Glass Glass ' + 'x'.repeat(28)],
    ['綠洲 ' + '沙'.repeat(50), '綠洲 ' + '沙'.repeat(37)],
  ])('cuts a long name at the end of a word where it can: %s', (sentence, name) => {
    const one = state();
    expect(one.addMade(one.block().look, sentence, one.moment())!.name).toBe(name);
  });

  it('lays the fog over what is out of sight, twice where it is half forgotten, and the same while somebody paints', () => {
    const one = TestBed.inject(MapState);
    one.show({ cols: 30, rows: 1, cells: Array<number>(30).fill(0), looks: ['grass'], walked: [0, 10, 20] });
    expect(one.filters()).toEqual([null]);
    one.fog.set(true);
    const [, once, twice] = one.filters();
    expect([once, twice].map(filter => filter!.cells)).toEqual([[...Array.from({ length: 5 }, (_, at) => at), ...Array.from({ length: 9 }, (_, at) => at + 6), 16, 24], [4, 6, 14, 16, 24]]);
    one.paint([1], true);
    expect(one.filters()[1]!.cells).toBe(once!.cells);
    one.walk(21);
    expect(one.filters()[1]!.cells).not.toBe(once!.cells);
  });

  it('hides under the fog what nobody came near, and walks until a block is taken', () => {
    const one = onIsland();
    one.fog.set(true);
    expect(one.tool()).toBe('explore');
    const seen = () => Array.from(one.map().cells).filter(place => place !== UNSEEN).length;
    const before = seen();
    one.walk(0);
    expect(seen()).toBeGreaterThan(before);
    expect(one.here()).toBe(0);
    expect(one.map().keepClear, 'houses step aside for whoever walks').toBeUndefined();
    expect(one.blockAt(0)?.from).toBe('sea');
    expect(one.blockAt(one.cells().length - 1)).toBeNull();
    one.take(placeOf('road'));
    expect(one.tool()).toBe('paint');
  });
});
