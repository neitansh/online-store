#!/bin/sh
# Одноразовая инициализация runtime-роли PostgreSQL (первый старт пустого volume).
# Владелец схемы и миграций — POSTGRES_USER; приложение работает под APP_DB_USER
# и не имеет прав на DDL. Скрипт идемпотентен: повторный запуск не ломает роль.
set -eu

APP_DB_USER="${APP_DB_USER:-store_app}"
APP_DB_PASSWORD="${APP_DB_PASSWORD:?APP_DB_PASSWORD обязателен}"
APP_DB_NAME="${POSTGRES_DB:?POSTGRES_DB обязателен}"
APP_DB_OWNER="${POSTGRES_USER:?POSTGRES_USER обязателен}"

psql -v ON_ERROR_STOP=1 \
  --username "$APP_DB_OWNER" \
  --dbname "$APP_DB_NAME" \
  --set=app_user="$APP_DB_USER" \
  --set=app_password="$APP_DB_PASSWORD" \
  --set=app_db="$APP_DB_NAME" \
  --set=app_owner="$APP_DB_OWNER" <<'EOSQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'app_user', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'app_user')
\gexec

SELECT format('ALTER ROLE %I WITH LOGIN PASSWORD %L', :'app_user', :'app_password')
\gexec

SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'app_db', :'app_user')
\gexec

GRANT USAGE ON SCHEMA public TO :"app_user";
REVOKE CREATE ON SCHEMA public FROM :"app_user";

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO :"app_user";
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO :"app_user";

ALTER DEFAULT PRIVILEGES FOR ROLE :"app_owner" IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO :"app_user";
ALTER DEFAULT PRIVILEGES FOR ROLE :"app_owner" IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO :"app_user";
EOSQL
