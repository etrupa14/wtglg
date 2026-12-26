# Production image for the wtglg web app (Next.js standalone server).
# Built for linux/amd64 (AWS Lightsail is x86_64) in CI; works on arm64 too.

FROM node:26-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:26-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Static pages, robots.txt and the first sitemap get their absolute URLs here, at build time (the server's .env is too late).
ARG APP_URL=https://wtggrlg.com
RUN APP_URL=$APP_URL npm run build

# One-off runner for migrations and the reference seed (no sample data):
#   docker compose run --rm migrate                                  (migrations, default)
#   docker compose run --rm migrate npx tsx scripts/seed.ts          (reference data)
FROM node:26-alpine AS migrate
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json drizzle.config.ts ./
COPY drizzle ./drizzle
COPY src/db ./src/db
COPY src/lib/types.ts src/lib/categories.ts ./src/lib/
COPY src/lib/photos/source.ts ./src/lib/photos/
COPY scripts/seed.ts scripts/connect.ts scripts/reference-data.ts ./scripts/
CMD ["npx", "drizzle-kit", "migrate"]

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "server.js"]
