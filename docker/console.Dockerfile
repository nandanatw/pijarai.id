FROM node:22-alpine AS base
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable && corepack prepare pnpm@11.3.0 --activate
WORKDIR /app

FROM base AS deps
COPY .npmrc pnpm-workspace.yaml package.json pnpm-lock.yaml* ./
COPY packages/types/package.json packages/types/
COPY apps/console/package.json apps/console/
ARG NPM_REGISTRY
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir=/pnpm/store ${NPM_REGISTRY:+--registry=$NPM_REGISTRY}

FROM deps AS build
COPY tsconfig.base.json ./
COPY packages/types packages/types
COPY apps/console apps/console
# Next.js embeds the browser API URL and the storefront console link during the
# build (the landing page is prerendered).
ARG API_BASE_URL
ARG CONSOLE_BASE_URL
ENV API_BASE_URL=${API_BASE_URL}
ENV CONSOLE_BASE_URL=${CONSOLE_BASE_URL}
RUN pnpm --filter @pijarai/types build && pnpm --filter @pijarai/console build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/apps/console ./apps/console
COPY --from=build /app/pnpm-workspace.yaml /app/package.json ./
EXPOSE 3002
CMD ["pnpm", "--filter", "@pijarai/console", "start"]
