import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../config/prisma';

export async function conversationRoutes(fastify: FastifyInstance) {
  // GET /api/conversations
  fastify.get('/', async (req, reply) => {
    const query = (req.query as any);
    const page = parseInt(query.page ?? '1');
    const pageSize = parseInt(query.pageSize ?? '20');

    const [conversations, total] = await Promise.all([
      prisma.conversation.findMany({
        orderBy: { updatedAt: 'desc' },
        take: pageSize,
        skip: (page - 1) * pageSize,
        include: { _count: { select: { messages: true } } },
      }),
      prisma.conversation.count(),
    ]);

    return reply.send({
      ok: true,
      data: { data: conversations, total, page, pageSize, hasMore: page * pageSize < total },
    });
  });

  // GET /api/conversations/:id
  fastify.get<{ Params: { id: string } }>('/:id', async (req, reply) => {
    const conv = await prisma.conversation.findUnique({
      where: { id: req.params.id },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!conv) return reply.status(404).send({ ok: false, error: 'Not found' });
    return reply.send({ ok: true, data: conv });
  });

  // DELETE /api/conversations/:id
  fastify.delete<{ Params: { id: string } }>('/:id', async (req, reply) => {
    await prisma.conversation.delete({ where: { id: req.params.id } }).catch(() => null);
    return reply.send({ ok: true, data: null });
  });
}
