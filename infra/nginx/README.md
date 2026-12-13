# Nginx / frontend-образ

Образ собирается из корня репозитория: стадия `build` ставит зависимости
pnpm-воркспейса и собирает `@online-store/frontend` (`vue-tsc -b && vite build`),
стадия `runtime` — официальный nginx с нашим `nginx.conf`.

```bash
docker build -f infra/nginx/Dockerfile -t online-store/nginx:prod .
```

Или через compose из корня репозитория:

```bash
docker compose -f compose.prod.yaml --env-file .env.production up -d --build nginx
```

`--env-file` обязателен, если production-переменные не экспортированы в текущую
оболочку: compose-файл требует `POSTGRES_APP_PASSWORD` и `SESSION_SECRET`.

## Что делает конфигурация

| Что | Как |
| --- | --- |
| SPA | `root /usr/share/nginx/html`, `try_files $uri $uri/ /index.html` |
| API | `location /api/` → `http://backend:3001` (полный URI сохраняется) |
| Заголовки прокси | `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Forwarded-Port` |
| Таймауты | connect 5s, send/read 60s, keepalive 65s |
| gzip | текстовые типы, `gzip_vary on`, уровень 6 |
| Безопасность | `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `CORP`, `CSP`, `X-Permitted-Cross-Domain-Policies`, `server_tokens off` |
| Статика | `/assets/` — `Cache-Control: public, max-age=31536000, immutable`; прочие статические файлы — 30 дней |
| index.html | `no-store, no-cache, must-revalidate` |
| Health | `GET /nginx-health` → `200 ok` |

Важно: `add_header` в nginx не наследуется из `server`, если в `location` есть
хотя бы один собственный `add_header`. Поэтому каждый такой `location`
подключает `snippets/security-headers.conf`.

DNS сервиса `backend` разрешается через Docker embedded DNS
(`resolver 127.0.0.11`) с `proxy_pass` через переменную — перезапуск контейнера
backend не требует перезапуска nginx.

## HTTPS — не настроен

В образе нет сертификатов, TLS **не** включён: наружу отдаётся только HTTP на
`${NGINX_PORT:-8081}`. 443-блок в `nginx.conf` закомментирован.

Чтобы включить TLS:

1. Получите сертификат (например, Let's Encrypt):

   ```bash
   certbot certonly --standalone -d shop.example.com
   # или: docker run --rm -v "$PWD/letsencrypt:/etc/letsencrypt" \
   #        certbot/certbot certonly --standalone -d shop.example.com
   ```

2. Положите `fullchain.pem` и `privkey.pem` в каталог на хосте, например
   `./infra/nginx/certs/` (в git не коммитить — добавьте в `.gitignore`).

3. Смонтируйте каталог в контейнер nginx (сервис `nginx` в
   `compose.prod.yaml`):

   ```yaml
   volumes:
     - ./infra/nginx/certs:/etc/nginx/certs:ro
   ```

4. Раскомментируйте 443-блок и редирект HTTP → HTTPS в `infra/nginx/nginx.conf`
   (после этого `nginx -t` в образе должен проходить — файлы сертификатов
   читаются при старте, поэтому монтирование обязательно).

5. Обновите публикацию портов в `compose.prod.yaml`:

   ```yaml
   ports:
     - '${NGINX_PORT:-8081}:80'
     - '${NGINX_HTTPS_PORT:-8443}:443'
   ```

   `NGINX_PORT` уже используется в `compose.prod.yaml`; `NGINX_HTTPS_PORT`
   добавьте в `.env.production` вместе с HTTPS-портом.

6. Включите защищённые cookie и корректный origin для backend:

   ```dotenv
   COOKIE_SECURE=true
   CORS_ORIGIN=https://shop.example.com
   ```

7. Перезапустите:
   `docker compose -f compose.prod.yaml --env-file .env.production up -d --build nginx`.

Проверка после включения (подставьте свои домен/порт):

```bash
curl -I https://shop.example.com/
curl -I https://shop.example.com/api/v1/health
```

Обновление сертификата: `certbot renew` + `docker compose exec nginx nginx -s reload`
(каталог сертификатов смонтирован, пересборка образа не нужна).

## Проверка синтаксиса

```bash
docker run --rm -v "$PWD/infra/nginx/nginx.conf:/etc/nginx/nginx.conf:ro" \
  -v "$PWD/infra/nginx/snippets:/etc/nginx/snippets:ro" \
  nginx:1.31.11-alpine3.24 nginx -t
```

Команда `nginx -t` также выполняется при сборке образа.
