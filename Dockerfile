# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Stage 1: Install all dependencies (including devDependencies for build)
# ---------------------------------------------------------------------------
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---------------------------------------------------------------------------
# Stage 2: Build the application
# ---------------------------------------------------------------------------
FROM node:22-alpine AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NODE_ENV=production
RUN npm run build

# ---------------------------------------------------------------------------
# Stage 3: Production runner
# ---------------------------------------------------------------------------
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

# Install only production dependencies (postgres driver for migrations).
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# Copy built server output, migrations, and the standalone migrate script.
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/drizzle ./drizzle
COPY --from=builder /app/scripts/migrate.mjs ./scripts/migrate.mjs
COPY --from=builder /app/scripts/serve.mjs ./scripts/serve.mjs
COPY --from=builder /app/scripts/lib ./scripts/lib
# OG image renderer assets: fonts (TTF for Satori) and logo SVG.
COPY --from=builder /app/assets ./assets
COPY --from=builder /app/public ./public
COPY docker/entrypoint.sh ./entrypoint.sh
RUN chmod +x ./entrypoint.sh

EXPOSE 3003
ENV PORT=3003
ENV HOST=0.0.0.0

ENTRYPOINT ["./entrypoint.sh"]
CMD ["node", "scripts/serve.mjs"]
