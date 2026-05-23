# Inferlog — LLM Inference Logging Platform

A production-grade, multi-provider LLM chatbot with end-to-end inference logging, an event-driven ingestion pipeline, and a real-time metrics dashboard.

<img width="1435" height="854" alt="Screenshot 2026-05-23 at 9 58 33 PM" src="https://github.com/user-attachments/assets/9f7bfacf-bf1a-4838-841f-05a390d5f206" />


```
docker compose up --build
```

That's it. The full stack starts: frontend, backend, worker, Postgres, Redis, and seed data.

---

## Architecture

```
Browser (Next.js 15)
  ├── Chat UI (SSE streaming, conversation history, cancel)
  └── Dashboard (latency, errors, throughput, provider breakdown)
         │
         ▼ HTTP / SSE
Fastify Backend
  ├── POST /api/chat          → LLM provider (Anthropic/OpenAI/Gemini)
  ├── GET  /api/conversations → Postgres
  ├── POST /api/ingest/logs   → BullMQ queue      ← SDK ships here async
  └── GET  /api/dashboard/metrics → Postgres
         │
         ▼ BullMQ + Redis
Worker Process
  ├── Upserts InferenceLog
  └── Maintains ProviderMetrics (hourly buckets)
         │
         ▼
PostgreSQL
  ├── Conversation
  ├── Message
  ├── InferenceLog
  └── ProviderMetrics
```

The **SDK wrapper** sits transparently around every LLM call. It captures TTFT, latency, token usage, and status — then ships logs **asynchronously** (fire-and-forget with retry), so inference is never blocked.

---

## Features

### Chatbot
- Multi-turn conversations with persistent history
- Resume conversations from the sidebar
- List and delete conversations
- **Cancel streaming generation** mid-response
- Streaming SSE responses with visual cursor
- Markdown rendering (code blocks, bold, lists)
- Short-term context memory (last 10 turns)
- Loading + error states

### SDK / Logging
- Captures: request ID, session ID, conversation ID, provider, model, latency, TTFT, token counts, timestamps, status, errors, stream flag, input/output previews
- **PII redaction** before any data leaves the process (emails, phones, credit cards → `[REDACTED]`)
- Async shipping — never blocks inference
- Exponential backoff retry (3 attempts)
- Idempotent by `requestId`

### Ingestion Pipeline
- Zod-validated payloads
- API key authentication
- BullMQ queue (Redis-backed, persistent)
- Worker enriches and persists to Postgres
- Hourly `ProviderMetrics` pre-aggregation

### Dashboard
- Total requests, avg latency, error rate, throughput
- Latency over time (line chart)
- Provider distribution (pie chart)
- Requests per hour (bar chart)
- Recent inference log table with status badges
- Filters: provider, time range (1h / 24h / 7d)

### Multi-Provider Support
| Provider | Models |
|----------|--------|
| Anthropic | claude-sonnet-4-20250514, claude-haiku-4-5-20251001 |
| OpenAI | gpt-4.1, gpt-4o-mini |
| Gemini | gemini-2.0-flash, gemini-2.5-pro |

---

## Project Structure

```
inferlog/
├── apps/
│   ├── frontend/          Next.js 15, Tailwind, Recharts
│   ├── backend/           Fastify API (chat, ingestion, dashboard)
│   └── worker/            BullMQ consumer
├── packages/
│   ├── sdk/               Inference logging SDK wrapper
│   ├── shared/            TypeScript types shared across apps
│   └── providers/         LLM provider adapters (Anthropic, OpenAI, Gemini)
├── prisma/
│   ├── schema.prisma      Full schema with indexes
│   └── seed.ts            Realistic seed data
├── docs/
│   └── architecture.md    Deep architecture notes
├── docker-compose.yml
└── .env.example
```

---

## Quick Start (Docker)

```bash
# 1. Clone
git clone https://github.com/your-org/inferlog.git
cd inferlog

# 2. Configure (at least one LLM key required)
cp .env.example .env
# Edit .env — add ANTHROPIC_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY

# 3. Start everything
docker compose up --build

# Access:
#   Frontend:  http://localhost:3000
#   Backend:   http://localhost:4000
#   Health:    http://localhost:4000/health
```

---

## Local Development

### Prerequisites
- Node.js 20+
- PostgreSQL 16+
- Redis 7+
- pnpm (optional, npm works too)

```bash
# Install dependencies
npm install

# Start infrastructure
docker compose up postgres redis -d

# Set up database
cp .env.example .env   # fill in values
npm run db:push        # apply schema
npm run db:seed        # seed test data

# Run all services in parallel
npm run dev
```

Individual services:
```bash
# Backend only
cd apps/backend && npm run dev

# Worker only
cd apps/worker && npm run dev

# Frontend only
cd apps/frontend && npm run dev
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | ✅ | PostgreSQL connection string |
| `REDIS_URL` | ✅ | Redis connection string |
| `INGESTION_API_KEY` | ✅ | Shared secret for SDK → Ingestion auth |
| `ANTHROPIC_API_KEY` | One of three | Anthropic API key |
| `OPENAI_API_KEY` | One of three | OpenAI API key |
| `GEMINI_API_KEY` | One of three | Google Gemini API key |
| `PORT` | ❌ | Backend port (default: 4000) |
| `NEXT_PUBLIC_API_URL` | ❌ | Backend URL from browser (default: `/api` via rewrite) |
| `FRONTEND_URL` | ❌ | Frontend URL for CORS (default: `http://localhost:3000`) |

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/health` | Health check (DB + Redis) |
| `POST` | `/api/chat` | SSE streaming chat |
| `GET` | `/api/conversations` | List conversations (paginated) |
| `GET` | `/api/conversations/:id` | Get conversation with messages |
| `DELETE` | `/api/conversations/:id` | Delete conversation |
| `POST` | `/api/ingest/logs` | Ingest SDK log (API key required) |
| `GET` | `/api/dashboard/metrics` | Aggregated metrics (filterable) |

### POST /api/chat
```json
{
  "conversationId": "uuid (optional — omit to start new)",
  "message": "Your message here",
  "provider": "anthropic | openai | gemini",
  "model": "claude-sonnet-4-20250514",
  "sessionId": "browser-session-uuid"
}
```
Returns: `text/event-stream` with `data: { text, conversationId }` chunks, terminated by `data: { done: true }`.

### GET /api/dashboard/metrics
Query params: `provider`, `from` (ISO), `to` (ISO)

---

## Database Schema

### Key Design Decisions

**`InferenceLog` is append-only.** Logs are never updated after creation (except the initial upsert for idempotency). This makes the table easily partitionable by `createdAt`.

**`ProviderMetrics` pre-aggregates by hour.** Dashboard queries hit this small table instead of scanning all logs. The worker maintains these counters atomically with Prisma's `increment`.

**Soft context via `conversationId`.** `InferenceLog` references `Conversation` with `SET NULL` on delete — logs are preserved even if the conversation is deleted.

**UUIDs everywhere.** Allows the SDK to generate `requestId` client-side without a DB round-trip, enabling idempotent queue deduplication.

---

## Schema Decisions & Tradeoffs

| Decision | Tradeoff |
|----------|----------|
| SSE over WebSocket | Simpler infra, HTTP/2 multiplexing; no bidirectional needed for LLM |
| BullMQ over Kafka | Lower ops burden; sufficient for < 10k req/min; Kafka for higher throughput |
| Pre-aggregated metrics | Slightly stale (eventual); trades accuracy for query speed |
| PII redaction at SDK | Data never hits wire; regex patterns need maintenance |
| Monorepo (Turborepo) | Shared types eliminate drift; slight build complexity |

---

## What I'd Improve With More Time

1. **Batched SDK shipping** — buffer 50ms of logs, send in one HTTP call to reduce overhead at high throughput
2. **OpenTelemetry traces** — propagate `traceId` through provider calls for distributed tracing
3. **Cost estimation** — map token counts → USD per provider for per-conversation cost dashboards
4. **Alerting** — webhook/Slack notification when error rate or P99 latency crosses threshold
5. **Auth** — multi-user with per-user conversation scoping (NextAuth.js)
6. **K8s Helm chart** — HPA scaling worker on queue depth (KEDA)
7. **SDK npm package** — publish as `@inferlog/sdk` for use outside the monorepo
8. **More PII patterns** — SSN, IP addresses, passport numbers; configurable allow-list
9. **Conversation search** — full-text search over message content (pg `tsvector`)
10. **Export** — CSV/JSON download of logs for offline analysis


