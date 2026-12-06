# អក្ខរា frontend (Next.js standalone output).
FROM node:22-alpine AS deps
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

FROM node:22-alpine AS build
WORKDIR /app
RUN corepack enable
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# API_BASE_URL is read at runtime on the server; a placeholder satisfies the build.
RUN API_BASE_URL=http://backend:8000/api/v1 pnpm build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S -g 10001 docuchat && adduser -S -u 10001 -G docuchat docuchat \
    && mkdir -p /app/.auth-data && chown docuchat:docuchat /app/.auth-data
# Sign-in database (node:sqlite, no native module). Mount a volume here; the non-root user owns it.
ENV AUTH_DATA_DIR=/app/.auth-data
COPY --from=build --chown=docuchat:docuchat /app/.next/standalone ./
COPY --from=build --chown=docuchat:docuchat /app/.next/static ./.next/static
COPY --from=build --chown=docuchat:docuchat /app/public ./public
COPY --from=build --chown=docuchat:docuchat /app/scripts/reset-owner.mjs ./scripts/reset-owner.mjs
USER docuchat
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
    CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1
CMD ["node", "server.js"]
