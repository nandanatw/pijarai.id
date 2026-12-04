FROM node:22-alpine AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@11.3.0 --activate
WORKDIR /app

FROM base AS deps
COPY .npmrc pnpm-workspace.yaml package.json pnpm-lock.yaml* ./
COPY apps/docs/package.json apps/docs/
ARG NPM_REGISTRY
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store ${NPM_REGISTRY:+--registry=$NPM_REGISTRY}

FROM deps AS build
COPY tsconfig.base.json ./
COPY apps/docs apps/docs
RUN pnpm --filter @pijarai/docs build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/docs ./apps/docs
COPY --from=build /app/pnpm-workspace.yaml /app/package.json ./
EXPOSE 3003
CMD ["pnpm", "--filter", "@pijarai/docs", "start"]
