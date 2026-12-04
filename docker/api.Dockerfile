FROM node:22-slim AS base
# Debian slim: glibc + OpenSSL tersedia, sehingga Prisma schema/query engine
# terdeteksi dengan benar (menghindari masalah musl/openssl di Alpine).
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
# Non-interactive corepack: never prompt during the image build.
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@11.3.0 --activate
WORKDIR /app

FROM base AS deps
COPY .npmrc pnpm-workspace.yaml package.json pnpm-lock.yaml* ./
COPY packages/types/package.json packages/types/
COPY packages/upstream/package.json packages/upstream/
COPY packages/nine-router/package.json packages/nine-router/
COPY apps/api/package.json apps/api/
# Optional mirror for slow/flaky networks (set NPM_REGISTRY in .env).
ARG NPM_REGISTRY
# Cache the pnpm store so re-builds reuse packages instead of re-downloading from npm.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store ${NPM_REGISTRY:+--registry=$NPM_REGISTRY}

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/api apps/api
RUN pnpm --filter @pijarai/api prisma:generate
RUN pnpm --filter @pijarai/types build \
 && pnpm --filter @pijarai/upstream build \
 && pnpm --filter @pijarai/nine-router build \
 && pnpm --filter @pijarai/api build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/api ./apps/api
COPY --from=build /app/pnpm-workspace.yaml /app/package.json /app/tsconfig.base.json ./
# Install postgres client for pg_dump backups.
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-client \
 && rm -rf /var/lib/apt/lists/*
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]
