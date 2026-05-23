import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { logQueue } from '../config/queue';
import { env } from '../config/env';

const logSchema = z.object({
  requestId: z.string(),
  sessionId: z.string(),
  conversationId: z.string().uuid().optional(),
  provider: z.enum(['anthropic', 'openai', 'gemini']),
  model: z.string(),
  latencyMs: z.number().int().nonnegative().optional(),
  ttftMs: z.number().int().nonnegative().optional(),
  inputTokens: z.number().int().nonnegative().optional(),
  outputTokens: z.number().int().nonnegative().optional(),
  totalTokens: z.number().int().nonnegative().optional(),
  status: z.enum(['success', 'error', 'cancelled']),
  errorMessage: z.string().optional(),
  retryCount: z.number().int().default(0),
  streamEnabled: z.boolean().default(false),
  inputPreview: z.string().max(500).optional(),
  outputPreview: z.string().max(500).optional(),
  piiRedacted: z.boolean().default(false),
  startedAt: z.string().datetime(),
  completedAt: z.string().datetime().optional(),
});

export async function ingestRoutes(fastify: FastifyInstance) {
  fastify.addHook('preHandler', async (req, reply) => {
    const key = req.headers['x-api-key'];
    if (key !== env.ingestionApiKey) {
      return reply.status(401).send({ ok: false, error: 'Unauthorized' });
    }
  });

  // POST /api/ingest/logs
  fastify.post('/logs', async (req, reply) => {
    const parsed = logSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(422).send({ ok: false, error: parsed.error.flatten() });
    }

    await logQueue.add('process-log', parsed.data, {
      jobId: parsed.data.requestId, // deduplicate by request ID
    });

    return reply.status(202).send({ ok: true, data: { queued: true } });
  });
}
