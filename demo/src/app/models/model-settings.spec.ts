import 'fake-indexeddb/auto';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Language } from '../language';
import { MODEL_STORAGE } from './connections';
import { ModelSettings } from './model-settings';

const KEY = 'test-only-key';

describe('ModelSettings', () => {
  let fixture: ComponentFixture<ModelSettings>;

  const host = () => fixture.nativeElement as HTMLElement;
  const field = (id: string) => host().querySelector<HTMLInputElement>(`#${id}`)!;
  const press = async (selector: string) => {
    host().querySelector<HTMLButtonElement>(selector)!.click();
    await fixture.whenStable();
  };
  const type = async (id: string, text: string) => {
    field(id).value = text;
    field(id).dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const take = async (provider: string) => {
    const select = host().querySelector<HTMLSelectElement>('#providerSelect')!;
    select.value = provider;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };

  beforeEach(async () => {
    localStorage.clear();
    for (const { id } of await MODEL_STORAGE.getAll()) await MODEL_STORAGE.delete(id);
    TestBed.inject(Language).choose('en');
    fixture = TestBed.createComponent(ModelSettings);
    await fixture.whenStable();
    await press('.primary-btn');
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('gives a key that was typed for one provider to no other, on the screen or in what is saved', async () => {
    await type('openaiKey', KEY);
    await type('openaiUrl', 'https://api.example.com/v1');
    for (const [provider, key] of [['openai-responses', 'responsesKey'], ['gemini', 'geminiKey']]) {
      await take(provider);
      expect(field(key).value, provider).toBe('');
    }
    await take('llama.cpp');
    expect(field('llamaUrl').value).toBe('');
    await take('openai');
    expect([field('openaiKey').value, field('openaiUrl').value]).toEqual([KEY, 'https://api.example.com/v1']);
    await take('gemini');
    await press('.final-actions .primary-btn');
    await vi.waitFor(async () => expect(await MODEL_STORAGE.getAll()).toHaveLength(1));
    const [saved] = await MODEL_STORAGE.getAll();
    expect(saved.provider).toBe('gemini');
    expect(JSON.stringify(saved)).not.toMatch(/test-only|example\.com/);
  });

  it('stays open and says why where a model cannot be saved', async () => {
    vi.spyOn(MODEL_STORAGE, 'save').mockRejectedValue(new Error('The disk is full.'));
    await press('.final-actions .primary-btn');
    await vi.waitFor(() => expect(host().querySelector('[role=alert]')!.textContent).toBe('The disk is full.'));
    expect(field('openaiKey')).not.toBeNull();
  });
});
