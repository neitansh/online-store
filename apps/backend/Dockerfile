# syntax=docker/dockerfile:1
#
# @online-store/backend — production multi-stage image.
# Build context: repository root (needs pnpm-lock.yaml и pnpm-workspace.yaml).
#   docker build -f apps/backend/Dockerfile --target runtime -t online-store/backend:prod .
#   docker build -f apps/backend/Dockerfile --target migrator -t online-store/backend:migrator .
#
# Стадии:
#   base      — Node + pnpm, общая база
#   deps      — полные зависимости backend (dev внедряются для prisma CLI / tsc)
#   build     — prisma generate + tsc → apps/backend/dist
#   migrator  — one-shot `prisma migrate deploy` (нужен prisma CLI из devDeps)
#   prod-deps — только production-зависимости через `pnpm deploy`
#   runtime   — dist + production node_modules, non-root

ARG NODE_IMAGE=node:26.15.0-bookworm-slim
ARG PNPM_VERSION=12.29.0

# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS base
# corepack отсутствует в Node 26, pnpm ставится явно фиксированной версией.
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:${PATH} \
    CI=1
RUN npm install --global "pnpm@${PNPM_VERSION}" \
 && npm cache clean --force \
 && pnpm --version
WORKDIR /repo

# ---------------------------------------------------------------------------
FROM base AS deps
# argon2 ставится из готового prebuilt-бинарника (glibc, linux-x64),
# поэтому компилятор в образе не нужен.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/backend/package.json ./apps/backend/package.json
COPY apps/frontend/package.json ./apps/frontend/package.json
COPY packages ./packages
RUN pnpm install --frozen-lockfile --filter @online-store/backend...

# ---------------------------------------------------------------------------
FROM deps AS build
COPY tsconfig.base.json ./
COPY apps/backend/prisma7.config.ts apps/backend/tsconfig.json apps/backend/tsconfig.build.json ./apps/backend/
COPY apps/backend/prisma ./apps/backend/prisma
COPY apps/backend/src ./apps/backend/src
RUN pnpm --filter @online-store/backend exec prisma generate
RUN pnpm --filter @online-store/backend build

# ---------------------------------------------------------------------------
FROM deps AS migrator
# Полные зависимости (prisma CLI — devDependency) + схема/конфиг + клиент.
COPY apps/backend/prisma7.config.ts ./apps/backend/prisma7.config.ts
COPY apps/backend/prisma ./apps/backend/prisma
COPY --from=build /repo/apps/backend/src/generated/prisma ./apps/backend/src/generated/prisma
WORKDIR /repo/apps/backend
USER node
CMD ["pnpm", "exec", "prisma", "migrate", "deploy"]

# ---------------------------------------------------------------------------
FROM deps AS prod-deps
# `pnpm deploy` собирает автономный каталог с production-зависимостями backend.
RUN pnpm --filter @online-store/backend deploy --prod --legacy /prod/backend \
 && test -d /prod/backend/node_modules

# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runtime
ENV NODE_ENV=production \
    PORT=3001 \
    HOST=0.0.0.0
# Non-root пользователь. libstdc++ уже присутствует в bookworm-slim и
# достаточен для prebuilt-бинаря argon2, скопированного со стадии deps.
RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --home-dir /app --shell /usr/sbin/nologin app
WORKDIR /app
COPY --from=prod-deps --chown=app:app /prod/backend ./
COPY --from=build --chown=app:app /repo/apps/backend/dist ./dist
USER app
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3001) + '/api/v1/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "dist/server.js"]
