# syntax=docker/dockerfile:1
FROM node:20-alpine AS base
WORKDIR /app

FROM base AS deps
COPY package.json turbo.json ./
COPY apps/worker/package.json ./apps/worker/
COPY packages/shared/package.json ./packages/shared/
COPY prisma/ ./prisma/
RUN npm install

FROM deps AS builder
COPY apps/worker/ ./apps/worker/
COPY packages/shared/ ./packages/shared/
RUN npx prisma generate --schema=./prisma/schema.prisma
RUN cd apps/worker && npx tsc -p tsconfig.json || true

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/worker/dist ./apps/worker/dist
COPY --from=builder /app/packages/shared/ ./packages/shared/
COPY --from=builder /app/prisma/ ./prisma/
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma

CMD ["node", "apps/worker/dist/index.js"]
