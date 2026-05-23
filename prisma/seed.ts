import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'crypto';

const prisma = new PrismaClient();

const PROVIDERS = ['anthropic', 'openai', 'gemini'] as const;
const MODELS: Record<string, string[]> = {
  anthropic: ['claude-sonnet-4-20250514', 'claude-haiku-4-5-20251001'],
  openai: ['gpt-4.1', 'gpt-4o-mini'],
  gemini: ['gemini-2.0-flash', 'gemini-2.5-pro'],
};
const SAMPLE_MESSAGES = [
  ['Explain the difference between RAG and fine-tuning', 'RAG retrieves context at inference time while fine-tuning bakes knowledge into weights. Use RAG for dynamic or frequently updated knowledge, fine-tuning for consistent style or domain adaptation.'],
  ['What is TTFT and why does it matter?', 'Time-to-first-token measures latency from request to first streaming byte. It directly impacts perceived responsiveness — users feel a 200ms TTFT as nearly instant, while 2s feels sluggish even if total latency is similar.'],
  ['How does BullMQ handle job failures?', 'BullMQ retries failed jobs with exponential backoff by default. You configure maxAttempts and backoff strategy per queue. Failed jobs beyond the limit move to the failed set for inspection.'],
];

async function main() {
  console.log('Seeding database...');

  for (let i = 0; i < 6; i++) {
    const provider = PROVIDERS[i % 3];
    const models = MODELS[provider];
    const model = models[i % models.length];
    const sample = SAMPLE_MESSAGES[i % SAMPLE_MESSAGES.length];

    const conv = await prisma.conversation.create({
      data: {
        id: randomUUID(),
        title: sample[0].slice(0, 40),
        provider,
        model,
        createdAt: new Date(Date.now() - i * 3600000),
      },
    });

    await prisma.message.createMany({
      data: [
        { id: randomUUID(), conversationId: conv.id, role: 'user', content: sample[0] },
        { id: randomUUID(), conversationId: conv.id, role: 'assistant', content: sample[1] },
      ],
    });

    const latency = Math.floor(Math.random() * 1500) + 400;
    await prisma.inferenceLog.create({
      data: {
        requestId: `req_seed_${randomUUID().slice(0, 8)}`,
        sessionId: `sess_seed_${i}`,
        conversationId: conv.id,
        provider,
        model,
        latencyMs: latency,
        ttftMs: Math.floor(latency * 0.25),
        inputTokens: Math.floor(Math.random() * 50) + 10,
        outputTokens: Math.floor(Math.random() * 120) + 30,
        totalTokens: Math.floor(Math.random() * 170) + 40,
        status: Math.random() > 0.1 ? 'success' : 'error',
        streamEnabled: true,
        inputPreview: sample[0].slice(0, 100),
        outputPreview: sample[1].slice(0, 100),
        startedAt: new Date(Date.now() - i * 3600000),
        completedAt: new Date(Date.now() - i * 3600000 + latency),
      },
    });
  }

  // Seed hourly metrics for last 24h
  const now = new Date();
  for (let h = 0; h < 24; h++) {
    const date = new Date(now);
    date.setHours(now.getHours() - h, 0, 0, 0);
    for (const provider of PROVIDERS) {
      const model = MODELS[provider][0];
      const total = Math.floor(Math.random() * 80) + 10;
      const errors = Math.floor(total * 0.03);
      const avgLat = Math.floor(Math.random() * 800) + 600;
      await prisma.providerMetrics.upsert({
        where: { provider_model_date: { provider, model, date } },
        create: { provider, model, date, totalRequests: total, successCount: total - errors, errorCount: errors, totalLatencyMs: BigInt(total * avgLat), totalTokens: BigInt(total * 80), avgLatencyMs: avgLat, errorRate: errors / total },
        update: {},
      });
    }
  }

  console.log('Seed complete.');
}

main().catch(console.error).finally(() => prisma.$disconnect());
