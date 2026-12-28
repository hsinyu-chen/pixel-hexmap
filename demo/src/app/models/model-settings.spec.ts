import 'fake-indexeddb/auto';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Language } from '../language';
import { eventually } from '../testing/eventually';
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
    await eventually(async () => expect(await MODEL_STORAGE.getAll()).toHaveLength(1));
    const [saved] = await MODEL_STORAGE.getAll();
    expect(saved.provider).toBe('gemini');
    expect(JSON.stringify(saved)).not.toMatch(/test-only|example\.com/);
  });

  it('changes its language with the page, in the form of the provider as well', async () => {
    const texts = () => ['h2', 'label[for=providerSelect]', 'label[for=openaiKey]', '.final-actions .primary-btn'].map(selector => host().querySelector(selector)!.textContent);
    expect(texts()).toEqual(['LLM Configuration Management', 'Provider:', 'API Key:', 'Save Changes']);
    await type('openaiKey', KEY);
    TestBed.inject(Language).choose('zh-TW');
    await fixture.whenStable();
    expect(texts()).toEqual(['LLM 設定管理', '供應商:', 'API 金鑰:', '儲存設定']);
    expect(field('openaiKey').value).toBe(KEY);
  });

  it('stays open and says why where a model cannot be saved', async () => {
    vi.spyOn(MODEL_STORAGE, 'save').mockRejectedValue(new Error('The disk is full.'));
    await press('.final-actions .primary-btn');
    await eventually(() => expect(host().querySelector('[role=alert]')!.textContent).toBe('The disk is full.'));
    expect(field('openaiKey')).not.toBeNull();
  });
});
