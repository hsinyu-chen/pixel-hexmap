import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { BrowserIndexedDBStorage } from '@hcs/llm-core';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MODELS_DATABASE, SavedModels } from './saved-models';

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

  it('chooses the one that was just added, and another when the chosen one is gone', () => {
    const models = TestBed.inject(SavedModels);
    const [a, b, c] = ['a', 'b', 'c'].map(id => ({ id, name: id }));
    models.all.set([a, c]);
    expect(models.chosen()).toBe('a');
    models.all.set([a, b, c]);
    expect(models.chosen()).toBe('b');
    models.chosen.set('c');
    models.all.set([a, { ...c, name: 'other' }]);
    expect(models.chosen()).toBe('c');
    models.all.set([a]);
    expect(models.chosen()).toBe('a');
    models.all.set([]);
    expect(models.chosen()).toBeUndefined();
  });
});
