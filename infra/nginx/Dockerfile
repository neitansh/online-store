# syntax=docker/dockerfile:1
#
# Frontend-образ: сборка Vue 3 + Vite 8 на стадии node, раздача через nginx.
# Build context: корень репозитория (нужны pnpm-lock.yaml и workspace).
#   docker build -f infra/nginx/Dockerfile -t online-store/nginx:prod .

ARG NODE_IMAGE=node:26.15.0-alpine3.25
ARG NGINX_IMAGE=nginx:1.31.11-alpine3.24
ARG PNPM_VERSION=12.29.0

# ---------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS build
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:${PATH} \
    CI=1
RUN npm install --global "pnpm@${PNPM_VERSION}" \
 && npm cache clean --force \
 && pnpm --version
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/frontend/package.json ./apps/frontend/package.json
COPY apps/backend/package.json ./apps/backend/package.json
COPY packages ./packages
RUN pnpm install --frozen-lockfile --filter @online-store/frontend...
COPY apps/frontend ./apps/frontend
RUN pnpm --filter @online-store/frontend build \
 && test -f apps/frontend/dist/index.html

# ---------------------------------------------------------------------------
FROM ${NGINX_IMAGE} AS runtime
ENV NGINX_ENTRYPOINT_QUIET_LOGS=1
COPY infra/nginx/nginx.conf /etc/nginx/nginx.conf
COPY infra/nginx/snippets /etc/nginx/snippets
COPY --from=build /repo/apps/frontend/dist /usr/share/nginx/html
# Проверка синтаксиса на этапе сборки: битый конфиг не доедет до запуска.
RUN nginx -t
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1/nginx-health || exit 1
