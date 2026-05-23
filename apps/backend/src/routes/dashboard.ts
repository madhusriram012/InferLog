import { FastifyInstance } from 'fastify';
import { prisma } from '../config/prisma';
import type { DashboardMetrics } from '@inferlog/shared';

export async function dashboardRoutes(fastify: FastifyInstance) {
  // GET /api/dashboard/metrics
  fastify.get('/metrics', async (req, reply) => {
    const q = req.query as any;
    const provider = q.provider as string | undefined;
    const from = q.from ? new Date(q.from) : new Date(Date.now() - 24 * 3600 * 1000);
    const to = q.to ? new Date(q.to) : new Date();

    const where = {
      createdAt: { gte: from, lte: to },
      ...(provider ? { provider } : {}),
    };

    const [logs, recentFailures] = await Promise.all([
      prisma.inferenceLog.findMany({ where, orderBy: { createdAt: 'desc' } }),
      prisma.inferenceLog.findMany({
        where: { ...where, status: 'error' },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);

    const total = logs.length;
    const successLogs = logs.filter((l) => l.status === 'success' && l.latencyMs);
    const avgLatencyMs = successLogs.length
      ? Math.round(successLogs.reduce((s, l) => s + (l.latencyMs ?? 0), 0) / successLogs.length)
      : 0;
    const errorCount = logs.filter((l) => l.status === 'error').length;
    const errorRate = total > 0 ? errorCount / total : 0;
    const durationMin = (to.getTime() - from.getTime()) / 60000;
    const throughputPerMinute = durationMin > 0 ? total / durationMin : 0;

    // Provider breakdown
    const provMap: Record<string, number> = {};
    for (const l of logs) provMap[l.provider] = (provMap[l.provider] ?? 0) + 1;
    const providerBreakdown = Object.entries(provMap).map(([provider, count]) => ({
      provider,
      count,
      pct: total > 0 ? Math.round((count / total) * 100) : 0,
    }));

    // Model breakdown
    const modelMap: Record<string, number> = {};
    for (const l of logs) modelMap[l.model] = (modelMap[l.model] ?? 0) + 1;
    const modelBreakdown = Object.entries(modelMap).map(([model, count]) => ({ model, count }));

    // Latency by hour (last 24h, 1h buckets)
    const latencyByHour = buildHourlyBuckets(logs, from, to, (bucket) => {
      const latencies = bucket.filter((l) => l.latencyMs).map((l) => l.latencyMs!);
      return latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
    }).map((b) => ({ hour: b.hour, avgLatencyMs: b.value }));

    const requestsByHour = buildHourlyBuckets(logs, from, to, (b) => b.length).map((b) => ({
      hour: b.hour,
      count: b.value,
    }));

    const metrics: DashboardMetrics = {
      totalRequests: total,
      avgLatencyMs,
      errorRate,
      throughputPerMinute: Math.round(throughputPerMinute * 100) / 100,
      providerBreakdown,
      modelBreakdown,
      latencyByHour,
      requestsByHour,
      recentLogs: recentFailures.map((l) => ({
        ...l,
        latencyMs: l.latencyMs ?? undefined,
        ttftMs: l.ttftMs ?? undefined,
        inputTokens: l.inputTokens ?? undefined,
        outputTokens: l.outputTokens ?? undefined,
        totalTokens: l.totalTokens ?? undefined,
        errorMessage: l.errorMessage ?? undefined,
        conversationId: l.conversationId ?? undefined,
        inputPreview: l.inputPreview ?? undefined,
        outputPreview: l.outputPreview ?? undefined,
        completedAt: l.completedAt?.toISOString(),
        startedAt: l.startedAt.toISOString(),
        createdAt: l.createdAt.toISOString(),
        status: l.status as 'success' | 'error' | 'cancelled',
      })),
    };

    return reply.send({ ok: true, data: metrics });
  });
}

function buildHourlyBuckets<T>(
  logs: { createdAt: Date }[],
  from: Date,
  to: Date,
  reducer: (bucket: { createdAt: Date }[]) => number
) {
  const hours: { hour: string; value: number }[] = [];
  const cur = new Date(from);
  cur.setMinutes(0, 0, 0);
  while (cur <= to) {
    const next = new Date(cur.getTime() + 3600000);
    const bucket = logs.filter((l) => l.createdAt >= cur && l.createdAt < next);
    hours.push({ hour: cur.toISOString(), value: reducer(bucket) });
    cur.setTime(next.getTime());
  }
  return hours;
}
