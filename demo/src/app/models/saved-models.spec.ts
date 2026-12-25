import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { BrowserIndexedDBStorage } from '@hcs/llm-core';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BUILT_IN, MODELS_DATABASE, SavedModels } from './saved-models';

describe('SavedModels', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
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
    expect([models.all(), models.chosen(), await indexedDB.databases()]).toEqual([[], null, []]);
    await save(new BrowserIndexedDBStorage(MODELS_DATABASE), '1', 'Work');
    await models.refresh();
    expect(models.all()).toEqual([{ id: '1', name: 'Work' }]);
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

  it('chooses nothing by itself', async () => {
    const storage = new BrowserIndexedDBStorage(MODELS_DATABASE);
    const models = TestBed.inject(SavedModels);
    for (const id of ['1', '2']) {
      await save(storage, id, id);
      await models.refresh();
      expect([models.chosen(), models.toAsk(), models.isLost()]).toEqual([null, null, false]);
    }
  });

  it('keeps the choice for the next visit, whatever comes and goes', async () => {
    const storage = new BrowserIndexedDBStorage(MODELS_DATABASE);
    await save(storage, '1', 'Work');
    const models = TestBed.inject(SavedModels);
    await models.refresh();
    models.choose('1');
    expect(Object.values(localStorage)).toEqual(['1']);
    TestBed.resetTestingModule();
    const later = TestBed.inject(SavedModels);
    // It is not called gone before it was looked for.
    expect([later.chosen(), later.toAsk(), later.isLost()]).toEqual(['1', null, false]);
    await save(storage, '2', 'Home');
    await later.refresh();
    expect(later.toAsk()).toBe('1');
    await storage.delete('1');
    await later.refresh();
    expect([later.toAsk(), later.isLost()]).toEqual([null, true]);
    await save(storage, '1', 'Work');
    await later.refresh();
    expect([later.toAsk(), later.isLost()]).toEqual(['1', false]);
  });

  it('keeps the list there was where it cannot be read', async () => {
    await save(new BrowserIndexedDBStorage(MODELS_DATABASE), '1', 'Work');
    const models = TestBed.inject(SavedModels);
    await models.refresh();
    models.choose('1');
    const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new Error('no'); });
    await models.refresh();
    expect([models.toAsk(), models.all().length]).toEqual(['1', 1]);
    open.mockRestore();
  });

  it('does not call the chosen one gone where the first reading fails', async () => {
    await save(new BrowserIndexedDBStorage(MODELS_DATABASE), '1', 'Work');
    TestBed.inject(SavedModels).choose('1');
    TestBed.resetTestingModule();
    const open = vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new Error('no'); });
    const models = TestBed.inject(SavedModels);
    await models.refresh();
    expect([models.toAsk(), models.isLost(), models.isUnread()]).toEqual([null, false, true]);
    models.choose(BUILT_IN);
    expect(models.isUnread()).toBe(false);
    models.choose('1');
    open.mockRestore();
    await models.refresh();
    expect([models.toAsk(), models.isLost(), models.isUnread()]).toEqual(['1', false, false]);
  });

  it('does not turn back to the choice before when the new one cannot be kept', () => {
    const models = TestBed.inject(SavedModels);
    models.choose('1');
    const keep = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    models.choose('2');
    expect(models.chosen()).toBe('2');
    keep.mockRestore();
    TestBed.resetTestingModule();
    expect(TestBed.inject(SavedModels).chosen()).toBeNull();
  });

  it('does not lose the one that was just connected to a reading that began before', async () => {
    const models = TestBed.inject(SavedModels);
    const early = models.refresh();
    models.add({ id: '1', name: 'Work' });
    await early;
    expect([models.toAsk(), models.all()]).toEqual(['1', [{ id: '1', name: 'Work' }]]);
  });

  it('chooses for as long as the page is open in a browser that keeps nothing', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new Error('denied'); });
    const models = TestBed.inject(SavedModels);
    models.add({ id: '1', name: 'Work' });
    expect(models.toAsk()).toBe('1');
    vi.restoreAllMocks();
  });
});
