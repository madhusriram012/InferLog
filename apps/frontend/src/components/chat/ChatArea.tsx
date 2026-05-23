'use client';
import { useState, useRef, useEffect, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api, streamChat } from '@/lib/api';
import { ChatMessage } from './ChatMessage';
import { ChatInput } from './ChatInput';
import { randomUUID } from '@/lib/utils';
import type { Message } from '@inferlog/shared';

const PROVIDERS = {
  anthropic: { label: 'Anthropic', models: ['claude-sonnet-4-20250514', 'claude-haiku-4-5-20251001'] },
  openai: { label: 'OpenAI', models: ['gpt-4.1', 'gpt-4o-mini'] },
  gemini: { label: 'Gemini', models: ['gemini-2.0-flash', 'gemini-2.5-pro'] },
};

interface Props {
  conversationId?: string;
  onConversationCreated: (id: string) => void;
}

interface UIMessage extends Partial<Message> {
  role: 'user' | 'assistant';
  content: string;
  streaming?: boolean;
}

export function ChatArea({ conversationId, onConversationCreated }: Props) {
  const [messages, setMessages] = useState<UIMessage[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [provider, setProvider] = useState<keyof typeof PROVIDERS>('anthropic');
  const [model, setModel] = useState(PROVIDERS.anthropic.models[0]);
  const [error, setError] = useState<string | null>(null);
  const sessionId = useRef(randomUUID());
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const { data: convData } = useQuery({
    queryKey: ['conversation', conversationId],
    queryFn: () => api.getConversation(conversationId!),
    enabled: !!conversationId,
  });

  useEffect(() => {
    if (convData?.messages) {
      setMessages(convData.messages);
      setProvider(convData.provider ?? 'anthropic');
      setModel(convData.model ?? PROVIDERS[convData.provider as keyof typeof PROVIDERS]?.models[0] ?? '');
    }
  }, [convData]);

  useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      setError(null);
    }
  }, [conversationId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleProviderChange = useCallback((val: string) => {
    const [prov, mdl] = val.split('|');
    setProvider(prov as keyof typeof PROVIDERS);
    setModel(mdl);
  }, []);

  const handleSend = useCallback(
    async (text: string) => {
      if (streaming || !text.trim()) return;
      setError(null);
      setStreaming(true);

      const userMsg: UIMessage = { role: 'user', content: text, id: randomUUID(), createdAt: new Date().toISOString() };
      setMessages((prev) => [...prev, userMsg, { role: 'assistant', content: '', streaming: true }]);

      const ctrl = new AbortController();
      abortRef.current = ctrl;

      try {
        let activeConvId = conversationId;
        const gen = streamChat({ conversationId, message: text, provider, model, sessionId: sessionId.current });

        for await (const chunk of gen) {
          if (ctrl.signal.aborted) break;
          if (chunk.conversationId && !activeConvId) {
            activeConvId = chunk.conversationId;
            onConversationCreated(chunk.conversationId);
          }
          if (chunk.text) {
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.streaming) last.content += chunk.text ?? '';
              return next;
            });
          }
          if (chunk.done) {
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              if (last?.streaming) last.streaming = false;
              return next;
            });
          }
          if (chunk.error) setError(chunk.error);
        }
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setError(err?.message ?? 'Something went wrong');
          setMessages((prev) => prev.filter((m) => !m.streaming));
        }
      } finally {
        setStreaming(false);
        abortRef.current = null;
      }
    },
    [streaming, conversationId, provider, model, onConversationCreated]
  );

  const handleCancel = useCallback(() => {
    abortRef.current?.abort();
    setStreaming(false);
    setMessages((prev) => {
      const next = [...prev];
      const last = next[next.length - 1];
      if (last?.streaming) { last.streaming = false; last.content += ' [cancelled]'; }
      return next;
    });
  }, []);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-3 px-5 py-3 bg-white border-b border-neutral-200 shrink-0">
        <span className="text-sm font-medium text-neutral-700 flex-1">
          {convData?.title ?? 'New conversation'}
        </span>
        <select
          className="text-xs border border-neutral-200 rounded-lg px-2 py-1.5 bg-white text-neutral-700 focus:outline-none focus:ring-1 focus:ring-blue-500"
          value={`${provider}|${model}`}
          onChange={(e) => handleProviderChange(e.target.value)}
          disabled={streaming}
        >
          {Object.entries(PROVIDERS).map(([key, { label, models }]) => (
            <optgroup key={key} label={label}>
              {models.map((m) => (
                <option key={m} value={`${key}|${m}`}>{m}</option>
              ))}
            </optgroup>
          ))}
        </select>
        {streaming && (
          <button
            onClick={handleCancel}
            className="text-xs px-2.5 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition-colors flex items-center gap-1"
          >
            <span className="w-1.5 h-1.5 rounded-sm bg-red-500 inline-block" />
            Stop
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full gap-3 text-center">
            <div className="text-4xl">💬</div>
            <p className="text-sm font-medium text-neutral-700">Start a conversation</p>
            <p className="text-xs text-neutral-400 max-w-xs">All requests are logged with latency, tokens, and metadata. PII is automatically redacted.</p>
          </div>
        )}
        {messages.map((msg, i) => (
          <ChatMessage key={msg.id ?? i} message={msg} />
        ))}
        {error && (
          <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <ChatInput onSend={handleSend} disabled={streaming} />
    </div>
  );
}
