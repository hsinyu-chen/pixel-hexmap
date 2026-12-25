import { Component, inject, output } from '@angular/core';
import { DEFAULT_LLM_TRANSLATIONS, LLM_STORAGE_TOKEN, LLM_TRANSLATIONS, ZH_LLM_TRANSLATIONS } from '@hcs/llm-angular-common';
import { LLMSettingsComponent } from '@hcs/llm-angular-settings';
import { GeminiConfigComponent } from '@hcs/llm-angular-ui-gemini';
import { LlamaConfigComponent } from '@hcs/llm-angular-ui-llama-cpp';
import { OpenAIConfigComponent, OpenAIResponsesConfigComponent } from '@hcs/llm-angular-ui-openai';
import { LLMManager } from '@hcs/llm-core';
import { Language } from '../language';
import { MODEL_STORAGE, PROVIDERS } from './connections';

const FORMS = {
  'llama.cpp': LlamaConfigComponent, openai: OpenAIConfigComponent, 'openai-responses': OpenAIResponsesConfigComponent, gemini: GeminiConfigComponent,
};
for (const [name, form] of Object.entries(FORMS)) PROVIDERS.registerUIComponent(PROVIDERS.getProvider(name)!.settingsComponentId!, form);

/** The library's own screen to connect models with, over the whole window and in the language the page has when it opens. */
@Component({
  selector: 'app-model-settings',
  imports: [LLMSettingsComponent],
  template: '<hcs-llm-settings [showPricing]="false" [showRateLimits]="false" (settingsClosed)="closed.emit()" />',
  providers: [
    { provide: LLM_STORAGE_TOKEN, useValue: MODEL_STORAGE },
    { provide: LLMManager, useFactory: () => new LLMManager(MODEL_STORAGE, PROVIDERS) },
    { provide: LLM_TRANSLATIONS, useFactory: () => (inject(Language).id() === 'zh-TW' ? ZH_LLM_TRANSLATIONS : DEFAULT_LLM_TRANSLATIONS) },
  ],
})
export class ModelSettings {
  readonly closed = output();
}
