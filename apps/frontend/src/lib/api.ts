const BASE = process.env.NEXT_PUBLIC_API_URL ?? '/api';

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const hasBody = options?.body != null;
  const res = await fetch(`${BASE}${path}`, {
    headers: {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...options?.headers,
    },
    ...options,
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error ?? 'Request failed');
  return json.data as T;
}

export const api = {
  getConversations: (page = 1) =>
    request<{ data: any[]; total: number; hasMore: boolean }>(`/conversations?page=${page}`),

  getConversation: (id: string) => request<any>(`/conversations/${id}`),

  deleteConversation: (id: string) =>
    request<null>(`/conversations/${id}`, { method: 'DELETE' }),

  getMetrics: (params?: { provider?: string; from?: string; to?: string }) => {
    const qs = new URLSearchParams(params as any).toString();
    return request<any>(`/dashboard/metrics${qs ? '?' + qs : ''}`);
  },
};

export async function* streamChat(body: {
  conversationId?: string;
  message: string;
  provider: string;
  model: string;
  sessionId?: string;
}): AsyncGenerator<{ text?: string; done?: boolean; error?: string; conversationId?: string }> {
  const res = await fetch(`${BASE}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok || !res.body) {
    throw new Error(`Chat failed: ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (line.startsWith('data: ')) {
        try {
          yield JSON.parse(line.slice(6));
        } catch {}
      }
    }
  }
}
