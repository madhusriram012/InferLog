import { config } from 'dotenv';
import { resolve } from 'path';

config({ path: resolve(__dirname, '../.env') });
config({ path: resolve(__dirname, '../../../.env') });
import { Worker, Job } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaClient } from '@prisma/client';
import type { SDKLogPayload } from '@inferlog/shared';

const redis = new IORedis(process.env.REDIS_URL!, {
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
});

const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
});

const LOG_QUEUE = 'inference-logs';

async function processLog(job: Job<SDKLogPayload>) {
  const d = job.data;

  // Upsert the inference log
  await prisma.inferenceLog.upsert({
    where: { requestId: d.requestId },
    create: {
      requestId: d.requestId,
      sessionId: d.sessionId,
      conversationId: d.conversationId,
      provider: d.provider,
      model: d.model,
      latencyMs: d.latencyMs,
      ttftMs: d.ttftMs,
      inputTokens: d.inputTokens,
      outputTokens: d.outputTokens,
      totalTokens: d.totalTokens,
      status: d.status,
      errorMessage: d.errorMessage,
      retryCount: d.retryCount ?? 0,
      streamEnabled: d.streamEnabled ?? false,
      inputPreview: d.inputPreview,
      outputPreview: d.outputPreview,
      piiRedacted: d.piiRedacted ?? false,
      startedAt: new Date(d.startedAt),
      completedAt: d.completedAt ? new Date(d.completedAt) : null,
    },
    update: {}, // Don't overwrite existing records (idempotent)
  });

  // Update hourly provider metrics (upsert)
  const hour = new Date(d.startedAt);
  hour.setMinutes(0, 0, 0);

  await prisma.providerMetrics.upsert({
    where: { provider_model_date: { provider: d.provider, model: d.model, date: hour } },
    create: {
      provider: d.provider,
      model: d.model,
      date: hour,
      totalRequests: 1,
      successCount: d.status === 'success' ? 1 : 0,
      errorCount: d.status === 'error' ? 1 : 0,
      totalLatencyMs: BigInt(d.latencyMs ?? 0),
      totalTokens: BigInt(d.totalTokens ?? 0),
      avgLatencyMs: d.latencyMs ?? null,
      errorRate: d.status === 'error' ? 1 : 0,
    },
    update: {
      totalRequests: { increment: 1 },
      successCount: { increment: d.status === 'success' ? 1 : 0 },
      errorCount: { increment: d.status === 'error' ? 1 : 0 },
      totalLatencyMs: { increment: BigInt(d.latencyMs ?? 0) },
      totalTokens: { increment: BigInt(d.totalTokens ?? 0) },
    },
  });

  // Recalculate derived metrics
  const metrics = await prisma.providerMetrics.findUnique({
    where: { provider_model_date: { provider: d.provider, model: d.model, date: hour } },
  });
  if (metrics && metrics.totalRequests > 0) {
    await prisma.providerMetrics.update({
      where: { provider_model_date: { provider: d.provider, model: d.model, date: hour } },
      data: {
        avgLatencyMs: Number(metrics.totalLatencyMs) / metrics.totalRequests,
        errorRate: metrics.errorCount / metrics.totalRequests,
      },
    });
  }
}

const worker = new Worker(LOG_QUEUE, processLog, {
  connection: redis,
  concurrency: 10,
});

worker.on('completed', (job) => {
  console.log(`[worker] Job ${job.id} completed`);
});

worker.on('failed', (job, err) => {
  console.error(`[worker] Job ${job?.id} failed: ${err.message}`);
});

async function shutdown() {
  console.log('[worker] Shutting down...');
  await worker.close();
  await prisma.$disconnect();
  redis.disconnect();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

console.log('[worker] Listening for inference-log jobs...');
