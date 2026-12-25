import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { BrowserIndexedDBStorage } from '@hcs/llm-core';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILT_IN, MODELS_DATABASE, SavedModels } from './saved-models';

describe('SavedModels', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  const save = (storage: BrowserIndexedDBStorage, id: string, name: string) => storage.save({ id, name, provider: 'openai', settings: { apiKey: 'test-only' } });

  it('finds what the library saves, by its name and without its key', async () => {
    const storage = new BrowserIndexedDBStorage(MODELS_DATABASE);
    await save(storage, '1', 'Work');
    await save(storage, '2', 'Home');
    const models = TestBed.inject(SavedModels);
    await models.refresh();
    expect(models.all()).toEqual([{ id: '2', name: 'Home' }, { id: '1', name: 'Work' }]);
  });

  it('finds nothing at first, and leaves the database for the library to make', async () => {
    const models = TestBed.inject(SavedModels);
    await models.refresh();
    expect([models.all(), models.chosen(), await indexedDB.databases()]).toEqual([[], undefined, []]);
    await save(new BrowserIndexedDBStorage(MODELS_DATABASE), '1', 'Work');
    await models.refresh();
    expect(models.chosen()).toBe('1');
  });

  it('knows a browser that keeps nothing for the page', async () => {
    const models = TestBed.inject(SavedModels);
    await models.refresh();
    expect(models.areKept()).toBe(true);
    const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    await models.refresh();
    expect([models.areKept(), models.all()]).toEqual([false, []]);
    open.mockRestore();
  });

  const [a, b, c] = ['a', 'b', 'c'].map(id => ({ id, name: id }));

  it('chooses the first one for somebody who chose none, and the one that was just added', () => {
    const models = TestBed.inject(SavedModels);
    models.hasBuiltIn.set(true);
    expect(models.chosen()).toBeUndefined();
    models.all.set([a, c]);
    expect(models.chosen()).toBe('a');
    models.all.set([a, b, c]);
    expect(models.chosen()).toBe('b');
    models.chosen.set('c');
    models.all.set([a, { ...c, name: 'other' }]);
    expect(models.chosen()).toBe('c');
  });

  it.each([
    ['another', [a]], ['several others', [a, b]], ['none', []], ['another that came with that', [a, { id: 'd', name: 'd' }]],
  ])('chooses no other one in the place of a saved one that is gone: with %s left', (_, left) => {
    const models = TestBed.inject(SavedModels);
    for (const hasBuiltIn of [true, false]) {
      models.hasBuiltIn.set(hasBuiltIn);
      models.all.set([a, b, c]);
      models.chosen.set('c');
      models.all.set(left);
      expect([models.chosen(), models.isNone()]).toEqual([null, left.length === 0 && !hasBuiltIn]);
    }
  });

  it.each([['none', []], ['one', [a]], ['several', [a, b]]])('chooses no saved one in the place of the one in the browser: with %s', (_, saved) => {
    const models = TestBed.inject(SavedModels);
    models.hasBuiltIn.set(true);
    models.all.set(saved);
    models.chosen.set(BUILT_IN);
    models.hasBuiltIn.set(false);
    expect(models.chosen()).toBeNull();
    models.hasBuiltIn.set(true);
    expect(models.chosen()).toBeNull();
  });

  it('chooses for somebody whose model is gone the one they connect next, but not among several that are back', () => {
    const models = TestBed.inject(SavedModels);
    models.all.set([a, b]);
    models.chosen.set('b');
    models.all.set([]);
    expect(models.chosen()).toBeNull();
    models.all.set([a, b]);
    expect(models.chosen()).toBeNull();
    models.all.set([a, b, c]);
    expect(models.chosen()).toBe('c');
  });
});
