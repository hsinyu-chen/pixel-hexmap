import { BrowserIndexedDBStorage, LLMProviderRegistry } from '@hcs/llm-core';
import { GeminiProvider } from '@hcs/llm-provider-gemini';
import { LlamaCppProvider } from '@hcs/llm-provider-llama-cpp';
import { OpenAIProvider, OpenAIResponsesProvider } from '@hcs/llm-provider-openai';
import type { Connection } from './asking';
import { MODELS_DATABASE } from './saved-models';

// Everything here comes with the library: load this file with `import()`.

export const MODEL_STORAGE = new BrowserIndexedDBStorage(MODELS_DATABASE);

export const PROVIDERS = new LLMProviderRegistry();
for (const provider of [new LlamaCppProvider(), new OpenAIProvider(), new OpenAIResponsesProvider(), new GeminiProvider()]) PROVIDERS.register(provider);

/** The way to the model that is saved as `id`; undefined when it is there no more. */
export async function connect(id: string): Promise<Connection | undefined> {
  const saved = await MODEL_STORAGE.getById(id);
  const provider = saved && PROVIDERS.getProvider(saved.provider);
  return provider && { provider, settings: saved.settings };
}
