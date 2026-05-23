import { config } from 'dotenv';
import { resolve } from 'path';

// Load .env from the app directory first, then fall back to repo root
config({ path: resolve(__dirname, '../.env') });
config({ path: resolve(__dirname, '../../../.env') });
import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import { chatRoutes } from './routes/chat';
import { conversationRoutes } from './routes/conversations';
import { ingestRoutes } from './routes/ingest';
import { dashboardRoutes } from './routes/dashboard';
import { healthRoute } from './routes/health';
import { validateEnv } from './config/env';

validateEnv();

const server = Fastify({
  logger: {
    transport: process.env.NODE_ENV !== 'production'
      ? { target: 'pino-pretty', options: { colorize: true } }
      : undefined,
  },
});

async function bootstrap() {
  await server.register(helmet, { contentSecurityPolicy: false });
  await server.register(cors, {
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3000',
    credentials: true,
  });

  await server.register(healthRoute);
  await server.register(chatRoutes, { prefix: '/api/chat' });
  await server.register(conversationRoutes, { prefix: '/api/conversations' });
  await server.register(ingestRoutes, { prefix: '/api/ingest' });
  await server.register(dashboardRoutes, { prefix: '/api/dashboard' });

  const port = parseInt(process.env.PORT ?? '4000');
  await server.listen({ port, host: '0.0.0.0' });
  server.log.info(`Backend listening on :${port}`);
}

async function shutdown() {
  server.log.info('Shutting down...');
  await server.close();
  process.exit(0);
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
