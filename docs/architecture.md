# Architecture Notes

## System Overview

```
┌─────────────────────────────────────────────────────────┐
│                     Browser / Client                     │
│              Next.js 15 (Chat UI + Dashboard)            │
└───────────────────┬─────────────────────────────────────┘
                    │ HTTP / SSE
                    ▼
┌─────────────────────────────────────────────────────────┐
│                   Fastify Backend API                    │
│  POST /api/chat  ·  GET /api/conversations              │
│  POST /api/ingest/logs  ·  GET /api/dashboard/metrics   │
└────┬──────────────┬──────────────────────────────────────┘
     │              │
     ▼              ▼
┌─────────┐   ┌──────────────────────────────────────────┐
│ Provider│   │           Inference SDK Wrapper           │
│ Adapter │   │  - Captures: TTFT, latency, tokens, PII  │
│ Layer   │   │  - Ships logs async (fire-and-forget)     │
│         │   │  - Retries on failure (exp backoff)       │
│Anthropic│   └──────────────┬───────────────────────────┘
│OpenAI   │                  │ POST /api/ingest/logs
│Gemini   │                  ▼
└─────────┘   ┌──────────────────────────────────────────┐
              │         Ingestion API (Fastify)           │
              │  - API key auth                           │
              │  - Zod validation                         │
              │  - Enqueues to BullMQ (returns 202)       │
              └──────────────┬───────────────────────────┘
                             │
                             ▼
              ┌──────────────────────────────────────────┐
              │           Redis + BullMQ Queue            │
              │  Queue: inference-logs                    │
              │  Concurrency: 10 workers                  │
              │  Retry: 3x with exponential backoff       │
              └──────────────┬───────────────────────────┘
                             │
                             ▼
              ┌──────────────────────────────────────────┐
              │           Worker Process                  │
              │  - Persists InferenceLog                  │
              │  - Upserts ProviderMetrics (hourly)       │
              │  - Idempotent (requestId dedup)           │
              └──────────────┬───────────────────────────┘
                             │
                             ▼
              ┌──────────────────────────────────────────┐
              │              PostgreSQL                   │
              │  Conversation · Message                   │
              │  InferenceLog · ProviderMetrics           │
              └──────────────────────────────────────────┘
```

---

## Ingestion Flow

1. **Chat request** arrives at `POST /api/chat`
2. Backend resolves/creates the conversation in Postgres
3. Persists the user message
4. Creates/selects the LLM provider via the adapter factory
5. Wraps the stream with `InferenceSDK.wrapStream()`
6. SSE chunks flow to the browser as they arrive
7. On stream completion, SDK fires `shipLog()` in the background
8. `shipLog()` POSTs to `POST /api/ingest/logs` with an API key
9. Ingestion route validates with Zod, enqueues to BullMQ, returns 202
10. Worker picks up the job, upserts `InferenceLog`, updates `ProviderMetrics`

The critical path (steps 1–6) is never blocked by logging. If ingestion is down, the SDK retries silently with exponential backoff.

---

## Logging Strategy

The SDK wrapper (`packages/sdk`) is the single point of truth for metadata capture:

| Field | Source |
|-------|--------|
| `requestId` | `crypto.randomUUID()` per call |
| `sessionId` | Passed by caller (browser tab) |
| `conversationId` | Passed by caller |
| `provider` / `model` | Passed by caller |
| `ttftMs` | Wall-clock from first streaming chunk |
| `latencyMs` | Wall-clock from start to stream end |
| `inputTokens` / `outputTokens` | Provider response metadata |
| `status` | `success`, `error`, or `cancelled` (AbortError) |
| `inputPreview` / `outputPreview` | First 200 chars, PII-redacted |

**PII Redaction** happens at the SDK layer before any data leaves the process:
- Emails → `[REDACTED_EMAIL]`
- Phone numbers → `[REDACTED_PHONE]`
- Credit card patterns → `[REDACTED_CARD]`

---

## Queue Design

BullMQ was chosen over a raw pub/sub for:
- **Persistence**: jobs survive Redis restarts (AOF/RDB)
- **Retry logic**: built-in exponential backoff, max attempts
- **Observability**: failed job archive, queue metrics
- **Deduplication**: `jobId = requestId` prevents double-writes on SDK retry

Queue configuration:
```ts
defaultJobOptions: {
  attempts: 3,
  backoff: { type: 'exponential', delay: 1000 },
  removeOnComplete: 100,  // keep last 100 for debugging
  removeOnFail: 500,       // keep last 500 failures
}
```

---

## Retry Strategy

| Layer | Strategy |
|-------|----------|
| SDK → Ingestion | 3 retries, exponential backoff (500ms base), 5s timeout |
| BullMQ → Worker | 3 retries, exponential backoff (1s base) |
| Worker → Postgres | Prisma connection pool handles transient failures |
| Provider calls | AbortController (cancel on client disconnect) |

---

## Database Schema Decisions

**Why `ProviderMetrics` as a separate table?**
Rather than aggregating at query time (which gets expensive at scale), the worker maintains pre-computed hourly buckets. Dashboard reads are O(1) per filter, not O(n) across all logs.

**Why UUIDs?**
UUIDs allow the SDK to generate `requestId` client-side without a round-trip, enabling optimistic deduplication at the queue level.

**Index strategy:**
- `InferenceLog`: indexed on `provider`, `model`, `status`, `createdAt`, `sessionId` — covers all dashboard filter combinations
- `ProviderMetrics`: unique on `(provider, model, date)` for upsert performance
- `Message`: indexed on `conversationId` for paginated history loads

---

## Streaming Architecture

Server-Sent Events (SSE) were chosen over WebSockets because:
- Unidirectional (server → client) fits the LLM use case perfectly
- HTTP/2 multiplexing handles many concurrent streams efficiently
- Native browser `EventSource` support, no library needed
- Simpler to proxy/load-balance than WebSocket upgrades

The `AbortController` pattern ensures provider streams are cancelled when the client disconnects, preventing wasted compute.

---

## Scaling Considerations

**Horizontal scaling (stateless):**
- Backend: multiple instances behind a load balancer; no local state
- Worker: scale by replicas based on queue depth (e.g., KEDA on K8s)
- Ingestion: part of backend, scales with it

**Database:**
- Read replicas for dashboard queries (separate connection string)
- Partition `InferenceLog` by `createdAt` monthly for logs > 100M rows
- `ProviderMetrics` stays small (provider × model × hours)

**Redis:**
- BullMQ scales horizontally; multiple worker replicas consume from the same queue
- For high throughput, use Redis Cluster

**Rate limiting:**
- Add `@fastify/rate-limit` on ingestion endpoint to prevent log flooding
- SDK-side batching (collect 50ms of logs, send in one request) reduces write pressure

---

## Production Considerations

1. **Secrets**: Use Vault or K8s Secrets for API keys — never commit `.env`
2. **TLS**: Terminate at load balancer level; internal services communicate over private network
3. **Monitoring**: Export BullMQ metrics to Prometheus; dashboard can be extended with Grafana
4. **Log rotation**: Set `removeOnComplete`/`removeOnFail` to prevent Redis OOM
5. **PII audit**: Periodically verify redaction coverage; add new patterns as needed
6. **Backpressure**: If queue depth exceeds threshold, drop SDK logs gracefully (non-blocking)
7. **Database migrations**: Use `prisma migrate deploy` in CI/CD; never `db push` in production

---

## Future Improvements

- **Batched SDK shipping**: buffer 50ms of logs and send as a batch to reduce HTTP overhead
- **Cost tracking**: map token counts to provider pricing for per-conversation cost estimates
- **Alerting**: webhook or email alerts when error rate exceeds threshold
- **Trace IDs**: propagate a `traceId` through the full stack for distributed tracing (OpenTelemetry)
- **SDK as npm package**: publish `@inferlog/sdk` for use in other services
- **K8s manifests**: Helm chart with HPA based on queue depth
- **Auth**: Add user accounts; scope conversations and logs to users
- **Export**: CSV/JSON export of inference logs for offline analysis
