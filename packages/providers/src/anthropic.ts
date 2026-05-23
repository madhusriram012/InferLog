import Anthropic from '@anthropic-ai/sdk';
import type { LLMMessage, LLMProvider, StreamChunk, CompletionResult } from './interface';

export class AnthropicProvider implements LLMProvider {
  private client: Anthropic;
  private model: string;

  constructor(apiKey: string, model = 'claude-sonnet-4-20250514') {
    this.client = new Anthropic({ apiKey });
    this.model = model;
  }

  async *stream(messages: LLMMessage[], signal?: AbortSignal): AsyncGenerator<StreamChunk> {
    const stream = await this.client.messages.create(
      {
        model: this.model,
        max_tokens: 2048,
        messages,
      },
      { signal }
    );

    // @ts-ignore — SDK stream type
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield { text: event.delta.text, done: false };
      }
      if (event.type === 'message_stop') {
        yield { text: '', done: true };
      }
    }
  }

  async complete(messages: LLMMessage[], signal?: AbortSignal): Promise<CompletionResult> {
    const response = await this.client.messages.create(
      { model: this.model, max_tokens: 2048, messages },
      { signal }
    );
    const text = response.content[0].type === 'text' ? response.content[0].text : '';
    return {
      text,
      inputTokens: response.usage.input_tokens,
      outputTokens: response.usage.output_tokens,
      totalTokens: response.usage.input_tokens + response.usage.output_tokens,
    };
  }
}
