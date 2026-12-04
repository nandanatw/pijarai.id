FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /app

FROM base AS deps
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* ./
COPY apps/docs/package.json apps/docs/
RUN pnpm install --frozen-lockfile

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
