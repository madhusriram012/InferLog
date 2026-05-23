import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createProvider } from '@inferlog/providers';
import { InferenceSDK } from '@inferlog/sdk';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { randomUUID } from 'crypto';

const chatSchema = z.object({
  conversationId: z.string().uuid().optional(),
  message: z.string().min(1).max(8000),
  provider: z.enum(['anthropic', 'openai', 'gemini']),
  model: z.string().min(1),
  sessionId: z.string().optional(),
});

const sdk = new InferenceSDK({
  ingestionUrl: `http://localhost:${env.port}`,
  ingestionApiKey: env.ingestionApiKey,
});

export async function chatRoutes(fastify: FastifyInstance) {
  // POST /api/chat — returns SSE stream
  fastify.post<{ Body: z.infer<typeof chatSchema> }>('/', async (req, reply) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ ok: false, error: parsed.error.flatten() });
    }

    const { message, provider, model, sessionId } = parsed.data;
    let { conversationId } = parsed.data;
    const sid = sessionId ?? randomUUID();

    // Upsert conversation
    let conv = conversationId
      ? await prisma.conversation.findUnique({ where: { id: conversationId }, include: { messages: { orderBy: { createdAt: 'asc' }, take: 20 } } })
      : null;

    if (!conv) {
      conv = await prisma.conversation.create({
        data: { title: message.slice(0, 40), provider, model },
        include: { messages: true },
      });
      conversationId = conv.id;
    }

    await prisma.message.create({ data: { conversationId: conv.id, role: 'user', content: message } });

    const history = conv.messages.map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
    history.push({ role: 'user', content: message });

    // Keep last 10 turns for context window
    const messages = history.slice(-10);

    const llmProvider = createProvider(provider, model, {
      anthropicApiKey: env.anthropicApiKey,
      openaiApiKey: env.openaiApiKey,
      geminiApiKey: env.geminiApiKey,
    });

    reply.raw.setHeader('Content-Type', 'text/event-stream');
    reply.raw.setHeader('Cache-Control', 'no-cache');
    reply.raw.setHeader('Connection', 'keep-alive');
    reply.raw.setHeader('X-Conversation-Id', conversationId);

    const abortController = new AbortController();
    req.raw.on('close', () => abortController.abort());

    let fullText = '';

    try {
      const stream = sdk.wrapStream(
        llmProvider,
        messages,
        { provider, model, sessionId: sid, conversationId },
        abortController.signal
      );

      for await (const chunk of stream) {
        if (chunk.text) {
          fullText += chunk.text;
          reply.raw.write(`data: ${JSON.stringify({ text: chunk.text, conversationId })}\n\n`);
        }
        if (chunk.done) {
          reply.raw.write(`data: ${JSON.stringify({ done: true, conversationId })}\n\n`);
        }
      }

      await prisma.message.create({ data: { conversationId: conv.id, role: 'assistant', content: fullText } });
      // Update conversation title if it's the first real response
      if (conv.messages.length === 0) {
        await prisma.conversation.update({ where: { id: conv.id }, data: { title: message.slice(0, 40) } });
      }
    } catch (err: any) {
      if (err?.name !== 'AbortError') {
        reply.raw.write(`data: ${JSON.stringify({ error: 'Stream error', done: true })}\n\n`);
      }
    } finally {
      reply.raw.end();
    }
  });
}
