// packages/shared/src/types.ts
export type Provider = 'anthropic' | 'openai' | 'gemini';

export interface Message {
  id: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  title: string;
  provider: Provider;
  model: string;
  createdAt: string;
  updatedAt: string;
  messages?: Message[];
  _count?: { messages: number };
}

export interface InferenceLog {
  id: string;
  requestId: string;
  sessionId: string;
  conversationId?: string;
  provider: Provider;
  model: string;
  latencyMs?: number;
  ttftMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  status: 'success' | 'error' | 'cancelled';
  errorMessage?: string;
  retryCount: number;
  streamEnabled: boolean;
  inputPreview?: string;
  outputPreview?: string;
  piiRedacted: boolean;
  startedAt: string;
  completedAt?: string;
  createdAt: string;
}

export interface SDKLogPayload {
  requestId: string;
  sessionId: string;
  conversationId?: string;
  provider: Provider;
  model: string;
  latencyMs?: number;
  ttftMs?: number;
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  status: 'success' | 'error' | 'cancelled';
  errorMessage?: string;
  retryCount?: number;
  streamEnabled?: boolean;
  inputPreview?: string;
  outputPreview?: string;
  piiRedacted?: boolean;
  startedAt: string;
  completedAt?: string;
}

export interface ChatRequest {
  conversationId?: string;
  message: string;
  provider: Provider;
  model: string;
  sessionId?: string;
}

export interface MetricsFilters {
  provider?: Provider;
  model?: string;
  from?: string; // ISO
  to?: string;   // ISO
}

export interface DashboardMetrics {
  totalRequests: number;
  avgLatencyMs: number;
  errorRate: number;
  throughputPerMinute: number;
  providerBreakdown: { provider: string; count: number; pct: number }[];
  modelBreakdown: { model: string; count: number }[];
  latencyByHour: { hour: string; avgLatencyMs: number }[];
  requestsByHour: { hour: string; count: number }[];
  recentLogs: InferenceLog[];
}

export interface ApiResponse<T> {
  data: T;
  ok: true;
}

export interface ApiError {
  ok: false;
  error: string;
  code?: string;
}

export type ApiResult<T> = ApiResponse<T> | ApiError;

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}
