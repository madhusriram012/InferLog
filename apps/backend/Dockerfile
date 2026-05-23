# syntax=docker/dockerfile:1
FROM node:20-alpine AS base
RUN npm install -g pnpm@9 turbo
WORKDIR /app

# ---- deps ----
FROM base AS deps
COPY package.json pnpm-workspace.yaml* turbo.json ./
COPY apps/backend/package.json ./apps/backend/
COPY packages/shared/package.json ./packages/shared/
COPY packages/providers/package.json ./packages/providers/
COPY packages/sdk/package.json ./packages/sdk/
COPY prisma/ ./prisma/
RUN pnpm install --frozen-lockfile 2>/dev/null || npm install

# ---- builder ----
FROM deps AS builder
COPY apps/backend/ ./apps/backend/
COPY packages/ ./packages/
RUN npx prisma generate --schema=./prisma/schema.prisma
RUN cd apps/backend && npx tsc -p tsconfig.json || true

# ---- runner ----
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/backend/dist ./apps/backend/dist
COPY --from=builder /app/apps/backend/package.json ./apps/backend/package.json
COPY --from=builder /app/packages/ ./packages/
COPY --from=builder /app/prisma/ ./prisma/
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

EXPOSE 4000
CMD ["node", "apps/backend/dist/index.js"]
