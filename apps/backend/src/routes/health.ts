import { FastifyInstance } from 'fastify';
import { prisma } from '../config/prisma';
import { redis } from '../config/queue';

export async function healthRoute(fastify: FastifyInstance) {
  fastify.get('/health', async (_req, reply) => {
    const checks = await Promise.allSettled([
      prisma.$queryRaw`SELECT 1`,
      redis.ping(),
    ]);

    const db = checks[0].status === 'fulfilled' ? 'ok' : 'error';
    const cache = checks[1].status === 'fulfilled' ? 'ok' : 'error';
    const ok = db === 'ok' && cache === 'ok';

    return reply.status(ok ? 200 : 503).send({
      status: ok ? 'healthy' : 'degraded',
      db,
      cache,
      uptime: process.uptime(),
    });
  });
}
