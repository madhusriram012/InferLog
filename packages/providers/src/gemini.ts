import { GoogleGenerativeAI } from '@google/generative-ai';
import type { LLMMessage, LLMProvider, StreamChunk, CompletionResult } from './interface';

export class GeminiProvider implements LLMProvider {
  private genAI: GoogleGenerativeAI;
  private model: string;

  constructor(apiKey: string, model = 'gemini-2.0-flash') {
    this.genAI = new GoogleGenerativeAI(apiKey);
    this.model = model;
  }

  private toGeminiHistory(messages: LLMMessage[]) {
    // Gemini needs alternating user/model turns, last message is the prompt
    const history = messages.slice(0, -1).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    }));
    const last = messages[messages.length - 1];
    return { history, prompt: last.content };
  }

  async *stream(messages: LLMMessage[], signal?: AbortSignal): AsyncGenerator<StreamChunk> {
    const model = this.genAI.getGenerativeModel({ model: this.model });
    const { history, prompt } = this.toGeminiHistory(messages);
    const chat = model.startChat({ history });
    const result = await chat.sendMessageStream(prompt);
    for await (const chunk of result.stream) {
      const text = chunk.text();
      if (text) yield { text, done: false };
    }
    yield { text: '', done: true };
  }

  async complete(messages: LLMMessage[], signal?: AbortSignal): Promise<CompletionResult> {
    const model = this.genAI.getGenerativeModel({ model: this.model });
    const { history, prompt } = this.toGeminiHistory(messages);
    const chat = model.startChat({ history });
    const result = await chat.sendMessage(prompt);
    const text = result.response.text();
    const usage = result.response.usageMetadata;
    return {
      text,
      inputTokens: usage?.promptTokenCount ?? 0,
      outputTokens: usage?.candidatesTokenCount ?? 0,
      totalTokens: usage?.totalTokenCount ?? 0,
    };
  }
}
