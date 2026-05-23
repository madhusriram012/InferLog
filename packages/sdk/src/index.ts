import { randomUUID } from 'crypto';
import type { Provider, SDKLogPayload } from '@inferlog/shared';
import type { LLMProvider, StreamChunk, LLMMessage } from '@inferlog/providers';

// PII patterns: email, phone, credit card
const PII_PATTERNS: [RegExp, string][] = [
  [/[\w.+\-]+@[\w\-]+\.[\w.\-]+/g, '[REDACTED_EMAIL]'],
  [/\b(\+?\d[\d\s\-()\u00AD.]{7,}\d)\b/g, '[REDACTED_PHONE]'],
  [/\b(?:\d{4}[- ]?){3}\d{4}\b/g, '[REDACTED_CARD]'],
];

export function redactPII(text: string): { redacted: string; found: boolean } {
  let out = text;
  let found = false;
  for (const [pattern, replacement] of PII_PATTERNS) {
    const next = out.replace(pattern, replacement);
    if (next !== out) found = true;
    out = next;
  }
  return { redacted: out, found };
}

export interface SDKConfig {
  ingestionUrl: string;
  ingestionApiKey: string;
  maxRetries?: number;
  retryDelayMs?: number;
  previewMaxChars?: number;
  onLog?: (payload: SDKLogPayload) => void;
}

export class InferenceSDK {
  private config: Required<SDKConfig>;

  constructor(config: SDKConfig) {
    this.config = {
      maxRetries: 3,
      retryDelayMs: 500,
      previewMaxChars: 200,
      onLog: () => {},
      ...config,
    };
  }

  /** Wrap a streaming LLM call with full metadata capture */
  async *wrapStream(
    provider: LLMProvider,
    messages: LLMMessage[],
    meta: {
      provider: Provider;
      model: string;
      sessionId: string;
      conversationId?: string;
    },
    signal?: AbortSignal
  ): AsyncGenerator<StreamChunk> {
    const requestId = randomUUID();
    const startedAt = new Date();
    let ttft: number | undefined;
    let fullOutput = '';
    let inputTokens: number | undefined;
    let outputTokens: number | undefined;
    let status: SDKLogPayload['status'] = 'success';
    let errorMessage: string | undefined;

    const userInput = messages[messages.length - 1]?.content ?? '';
    const { redacted: redactedInput, found: inputHasPII } = redactPII(userInput);

    try {
      for await (const chunk of provider.stream(messages, signal)) {
        if (ttft === undefined && chunk.text) {
          ttft = Date.now() - startedAt.getTime();
        }
        fullOutput += chunk.text;
        yield chunk;
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        status = 'cancelled';
      } else {
        status = 'error';
        errorMessage = err?.message ?? 'Unknown error';
      }
      throw err;
    } finally {
      const completedAt = new Date();
      const latencyMs = completedAt.getTime() - startedAt.getTime();
      const { redacted: redactedOutput, found: outputHasPII } = redactPII(
        fullOutput.slice(0, this.config.previewMaxChars)
      );

      const payload: SDKLogPayload = {
        requestId,
        sessionId: meta.sessionId,
        conversationId: meta.conversationId,
        provider: meta.provider,
        model: meta.model,
        latencyMs,
        ttftMs: ttft,
        inputTokens,
        outputTokens,
        totalTokens: (inputTokens ?? 0) + (outputTokens ?? 0) || undefined,
        status,
        errorMessage,
        streamEnabled: true,
        inputPreview: redactedInput.slice(0, this.config.previewMaxChars),
        outputPreview: redactedOutput,
        piiRedacted: inputHasPII || outputHasPII,
        startedAt: startedAt.toISOString(),
        completedAt: completedAt.toISOString(),
      };

      this.config.onLog(payload);
      // Fire-and-forget: never blocks inference
      this.shipLog(payload).catch(() => {});
    }
  }

  /** Wrap a non-streaming call */
  async wrap<T extends { text: string; inputTokens: number; outputTokens: number; totalTokens: number }>(
    fn: () => Promise<T>,
    meta: {
      provider: Provider;
      model: string;
      sessionId: string;
      conversationId?: string;
      userInput: string;
    }
  ): Promise<T> {
    const requestId = randomUUID();
    const startedAt = new Date();
    let status: SDKLogPayload['status'] = 'success';
    let errorMessage: string | undefined;
    let result: T | undefined;

    const { redacted: redactedInput, found: inputHasPII } = redactPII(meta.userInput);

    try {
      result = await fn();
      return result;
    } catch (err: any) {
      status = 'error';
      errorMessage = err?.message;
      throw err;
    } finally {
      const completedAt = new Date();
      const { redacted: redactedOutput, found: outputHasPII } = redactPII(
        result?.text?.slice(0, this.config.previewMaxChars) ?? ''
      );

      const payload: SDKLogPayload = {
        requestId,
        sessionId: meta.sessionId,
        conversationId: meta.conversationId,
        provider: meta.provider,
        model: meta.model,
        latencyMs: completedAt.getTime() - startedAt.getTime(),
        inputTokens: result?.inputTokens,
        outputTokens: result?.outputTokens,
        totalTokens: result?.totalTokens,
        status,
        errorMessage,
        streamEnabled: false,
        inputPreview: redactedInput.slice(0, this.config.previewMaxChars),
        outputPreview: redactedOutput,
        piiRedacted: inputHasPII || outputHasPII,
        startedAt: startedAt.toISOString(),
        completedAt: completedAt.toISOString(),
      };

      this.config.onLog(payload);
      this.shipLog(payload).catch(() => {});
    }
  }

  private async shipLog(payload: SDKLogPayload, attempt = 0): Promise<void> {
    try {
      const res = await fetch(`${this.config.ingestionUrl}/api/ingest/logs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.config.ingestionApiKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok && attempt < this.config.maxRetries) {
        await delay(this.config.retryDelayMs * 2 ** attempt);
        return this.shipLog(payload, attempt + 1);
      }
    } catch {
      if (attempt < this.config.maxRetries) {
        await delay(this.config.retryDelayMs * 2 ** attempt);
        return this.shipLog(payload, attempt + 1);
      }
    }
  }
}

function delay(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
