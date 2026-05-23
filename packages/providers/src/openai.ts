import OpenAI from 'openai';
import type { LLMMessage, LLMProvider, StreamChunk, CompletionResult } from './interface';

export class OpenAIProvider implements LLMProvider {
  private client: OpenAI;
  private model: string;

  constructor(apiKey: string, model = 'gpt-4.1') {
    this.client = new OpenAI({ apiKey });
    this.model = model;
  }

  async *stream(messages: LLMMessage[], signal?: AbortSignal): AsyncGenerator<StreamChunk> {
    const stream = await this.client.chat.completions.create(
      { model: this.model, messages, stream: true, max_tokens: 2048 },
      { signal }
    );

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      const done = chunk.choices[0]?.finish_reason != null;
      if (delta) yield { text: delta, done: false };
      if (done) yield { text: '', done: true };
    }
  }

  async complete(messages: LLMMessage[], signal?: AbortSignal): Promise<CompletionResult> {
    const response = await this.client.chat.completions.create(
      { model: this.model, messages, max_tokens: 2048 },
      { signal }
    );
    return {
      text: response.choices[0].message.content ?? '',
      inputTokens: response.usage?.prompt_tokens ?? 0,
      outputTokens: response.usage?.completion_tokens ?? 0,
      totalTokens: response.usage?.total_tokens ?? 0,
    };
  }
}
