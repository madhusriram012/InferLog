export type { LLMProvider, StreamChunk, CompletionResult, LLMMessage } from './interface';
export { AnthropicProvider } from './anthropic';
export { OpenAIProvider } from './openai';
export { GeminiProvider } from './gemini';

import type { LLMProvider } from './interface';
import { AnthropicProvider } from './anthropic';
import { OpenAIProvider } from './openai';
import { GeminiProvider } from './gemini';
import type { Provider } from '@inferlog/shared';

interface ProviderConfig {
  anthropicApiKey?: string;
  openaiApiKey?: string;
  geminiApiKey?: string;
}

export function createProvider(
  provider: Provider,
  model: string,
  config: ProviderConfig
): LLMProvider {
  switch (provider) {
    case 'anthropic':
      if (!config.anthropicApiKey) throw new Error('ANTHROPIC_API_KEY not set');
      return new AnthropicProvider(config.anthropicApiKey, model);
    case 'openai':
      if (!config.openaiApiKey) throw new Error('OPENAI_API_KEY not set');
      return new OpenAIProvider(config.openaiApiKey, model);
    case 'gemini':
      if (!config.geminiApiKey) throw new Error('GEMINI_API_KEY not set');
      return new GeminiProvider(config.geminiApiKey, model);
    default:
      throw new Error(`Unknown provider: ${provider}`);
  }
}
