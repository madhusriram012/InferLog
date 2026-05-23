export function validateEnv() {
  const required = ['DATABASE_URL', 'INGESTION_API_KEY'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`Missing env vars: ${missing.join(', ')}`);
  }
  if (!process.env.REDIS_URL) {
    console.warn('[warn] REDIS_URL not set — queue features disabled');
  }
}

export const env = {
  databaseUrl: process.env.DATABASE_URL!,
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  ingestionApiKey: process.env.INGESTION_API_KEY!,
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
  openaiApiKey: process.env.OPENAI_API_KEY ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  port: parseInt(process.env.PORT ?? '4000'),
  nodeEnv: process.env.NODE_ENV ?? 'development',
};
