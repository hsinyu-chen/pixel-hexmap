import { Component, inject, output } from '@angular/core';
import { DEFAULT_LLM_TRANSLATIONS, LLM_STORAGE_TOKEN, LLM_TRANSLATIONS, ZH_LLM_TRANSLATIONS, type LLMTranslations } from '@hcs/llm-angular-common';
import { LLMSettingsComponent } from '@hcs/llm-angular-settings';
import { GeminiConfigComponent } from '@hcs/llm-angular-ui-gemini';
import { LlamaConfigComponent } from '@hcs/llm-angular-ui-llama-cpp';
import { OpenAIConfigComponent, OpenAIResponsesConfigComponent } from '@hcs/llm-angular-ui-openai';
import { LLMManager, type ILLMStorage } from '@hcs/llm-core';
import { Language } from '../language';
import { MODEL_STORAGE, PROVIDERS } from './connections';
import { SavedModels, type SavedModel } from './saved-models';

const FORMS = {
  'llama.cpp': LlamaConfigComponent, openai: OpenAIConfigComponent, 'openai-responses': OpenAIResponsesConfigComponent, gemini: GeminiConfigComponent,
};
for (const [name, form] of Object.entries(FORMS)) PROVIDERS.registerUIComponent(PROVIDERS.getProvider(name)!.settingsComponentId!, form);

/** The store of the models for the library's screen, which tells nobody what is saved there: this one says so where that is a new one. */
function storageWith(added: (model: SavedModel) => void): ILLMStorage {
  return {
    getAll: () => MODEL_STORAGE.getAll(),
    getById: id => MODEL_STORAGE.getById(id),
    delete: id => MODEL_STORAGE.delete(id),
    subscribe: changed => MODEL_STORAGE.subscribe(changed),
    save: async config => {
      const isNew = await MODEL_STORAGE.getById(config.id) === undefined;
      await MODEL_STORAGE.save(config);
      if (isNew) added(config);
    },
  };
}

/** The texts of the library's screen in the language of the page: it reads them each time it renders, so they change with that. */
function textsIn({ id }: Language): LLMTranslations {
  return { get settings() { return (id() === 'zh-TW' ? ZH_LLM_TRANSLATIONS : DEFAULT_LLM_TRANSLATIONS).settings; } };
}

/** The library's own screen to connect models with, over the whole window and in the language of the page. */
@Component({
  selector: 'app-model-settings',
  imports: [LLMSettingsComponent],
  template: '<hcs-llm-settings [showPricing]="false" [showRateLimits]="false" (settingsClosed)="closed.emit()" />',
  providers: [
    {
      provide: LLM_STORAGE_TOKEN,
      useFactory: () => {
        const models = inject(SavedModels);
        return storageWith(model => models.add(model));
      },
    },
    { provide: LLMManager, useFactory: () => new LLMManager(inject(LLM_STORAGE_TOKEN), PROVIDERS) },
    { provide: LLM_TRANSLATIONS, useFactory: () => textsIn(inject(Language)) },
  ],
})
export class ModelSettings {
  readonly closed = output();
}
