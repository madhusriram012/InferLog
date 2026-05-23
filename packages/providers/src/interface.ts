// packages/providers/src/interface.ts
export interface StreamChunk {
  text: string;
  done: boolean;
}

export interface CompletionResult {
  text: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface LLMMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LLMProvider {
  stream(messages: LLMMessage[], signal?: AbortSignal): AsyncGenerator<StreamChunk>;
  complete(messages: LLMMessage[], signal?: AbortSignal): Promise<CompletionResult>;
}
