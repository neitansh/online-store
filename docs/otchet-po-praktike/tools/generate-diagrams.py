#!/usr/bin/env python3
"""Генерация редактируемых SVG-диаграмм для отчёта по проекту online-store.

Запуск: python3 docs/otchet-po-praktike/tools/generate-diagrams.py
Затем SVG конвертируются в PNG: rsvg-convert -w 2100 file.svg -o file.png
"""
from __future__ import annotations

import html
import math
import pathlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "diagrams"
OUT.mkdir(parents=True, exist_ok=True)

FONT = "DejaVu Sans, Arial, sans-serif"
MONO = "DejaVu Sans Mono, Liberation Mono, monospace"


def esc(s: str) -> str:
    return html.escape(str(s), quote=True)


def svg_doc(width: int, height: int, body: list[str], title: str) -> str:
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" '
        f'viewBox="0 0 {width} {height}">\n'
        f'<title>{esc(title)}</title>\n'
        '<defs>\n'
        '  <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="3" '
        'orient="auto" markerUnits="strokeWidth">'
        '<path d="M0,0 L8,3 L0,6 z" fill="#334155"/></marker>\n'
        '  <marker id="arrow-white" markerWidth="10" markerHeight="10" refX="8" refY="3" '
        'orient="auto" markerUnits="strokeWidth">'
        '<path d="M0,0 L8,3 L0,6 z" fill="#ffffff"/></marker>\n'
        '  <filter id="shadow" x="-5%" y="-5%" width="110%" height="115%">'
        '<feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000000" flood-opacity="0.10"/></filter>\n'
        '</defs>\n'
        f'<rect width="{width}" height="{height}" fill="#ffffff"/>\n'
        + "\n".join(body)
        + "\n</svg>\n"
    )


def text(x, y, s, size=14, weight="normal", fill="#0f172a", anchor="start", family=FONT, italic=False, opacity=None):
    style = f'font-family="{family}" font-size="{size}" font-weight="{weight}" fill="{fill}" text-anchor="{anchor}"'
    if italic:
        style += ' font-style="italic"'
    if opacity is not None:
        style += f' opacity="{opacity}"'
    return f'<text x="{x}" y="{y}" {style}>{esc(s)}</text>'


def rect(x, y, w, h, fill="#ffffff", stroke="#475569", rx=8, sw=1.4, dash=None, shadow=True):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    f = ' filter="url(#shadow)"' if shadow else ""
    return (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" '
            f'stroke="{stroke}" stroke-width="{sw}"{d}{f}/>')


def path(d, stroke="#334155", sw=1.8, dash=None, arrow=True, marker="arrow", fill="none"):
    da = f' stroke-dasharray="{dash}"' if dash else ""
    ma = f' marker-end="url(#{marker})"' if arrow else ""
    return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{da}{ma}/>'


def line(x1, y1, x2, y2, **kw):
    return path(f"M {x1} {y1} L {x2} {y2}", **kw)


def wrap(text_value: str, width_chars: int) -> list[str]:
    words = text_value.split()
    lines: list[str] = []
    cur = ""
    for w in words:
        cand = (cur + " " + w).strip()
        if len(cand) <= width_chars or not cur:
            cur = cand
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


# ---------------------------------------------------------------------------
# 1. ER-диаграмма
# ---------------------------------------------------------------------------
def build_er():
    W, H = 1160, 1000
    body: list[str] = []
    body.append(text(18, 26, "Физическая модель базы данных online_store (PostgreSQL)", 18, "bold", "#0f172a"))
    body.append(text(18, 46, "Обозначения: PK — первичный ключ, FK — внешний ключ, UQ — уникальное ограничение, NULL — допустимо пустое значение",
                     11.2, "normal", "#475569"))

    box_w = 330
    cols = [20, 410, 800]
    row1_y, row2_y, row3_y = 86, 342, 746
    header_h = 28
    row_h = 21

    tables = {
        "users": {
            "x": cols[0], "y": row1_y,
            "fields": [
                ("id", "uuid", "PK"),
                ("email", "varchar(255)", "UQ"),
                ("password_hash", "varchar(255)", ""),
                ("role", "UserRole", ""),
                ("is_blocked", "boolean", ""),
                ("created_at", "timestamptz(3)", ""),
                ("updated_at", "timestamptz(3)", ""),
            ],
            "note": "CHECK: role ∈ {USER, ADMIN}; INDEX(role)",
        },
        "products": {
            "x": cols[0], "y": row2_y,
            "fields": [
                ("id", "uuid", "PK"),
                ("name", "varchar(255)", ""),
                ("description", "text NULL", ""),
                ("price", "decimal(12,2)", ""),
                ("image_url", "varchar(2048) NULL", ""),
                ("stock", "integer", ""),
                ("is_active", "boolean", ""),
                ("category", "varchar(32)", ""),
                ("brand", "varchar(80) NULL", ""),
                ("tagline", "varchar(180) NULL", ""),
                ("specs", "jsonb NULL", ""),
                ("is_featured", "boolean", ""),
                ("created_at", "timestamptz(3)", ""),
                ("updated_at", "timestamptz(3)", ""),
            ],
            "note": "CHECK: price ≥ 0, stock ≥ 0, category ∈ 11 значений",
        },
        "session": {
            "x": cols[0], "y": row3_y,
            "fields": [
                ("sid", "varchar", "PK"),
                ("sess", "json", ""),
                ("expire", "timestamp(6)", ""),
            ],
            "note": "Таблица connect-pg-simple; INDEX(expire)",
        },
        "orders": {
            "x": cols[1], "y": row1_y,
            "fields": [
                ("id", "uuid", "PK"),
                ("user_id", "uuid", "FK→users"),
                ("total_amount", "decimal(12,2)", ""),
                ("status", "OrderStatus", ""),
                ("created_at", "timestamptz(3)", ""),
                ("updated_at", "timestamptz(3)", ""),
            ],
            "note": "FK ON DELETE RESTRICT; CHECK total_amount ≥ 0",
        },
        "order_items": {
            "x": cols[1], "y": row2_y,
            "fields": [
                ("id", "uuid", "PK"),
                ("order_id", "uuid", "FK→orders"),
                ("product_id", "uuid", "FK→products"),
                ("quantity", "integer", ""),
                ("price", "decimal(12,2)", ""),
                ("product_name_snapshot", "varchar(255)", ""),
            ],
            "note": "UQ(order_id, product_id); CHECK quantity > 0, price ≥ 0",
        },
        "cart": {
            "x": cols[1], "y": row3_y,
            "fields": [
                ("id", "uuid", "PK"),
                ("user_id", "uuid", "FK→users"),
                ("product_id", "uuid", "FK→products"),
                ("quantity", "integer", ""),
                ("created_at", "timestamptz(3)", ""),
                ("updated_at", "timestamptz(3)", ""),
            ],
            "note": "UQ(user_id, product_id); CHECK 1 ≤ quantity ≤ 99",
        },
        "idempotency_keys": {
            "x": cols[2], "y": row1_y,
            "fields": [
                ("id", "uuid", "PK"),
                ("user_id", "uuid", "FK→users"),
                ("key", "varchar(255)", ""),
                ("request_hash", "varchar(64)", ""),
                ("order_id", "uuid", "FK→orders UQ"),
                ("created_at", "timestamptz(3)", ""),
            ],
            "note": "UQ(user_id, key); FK ON DELETE CASCADE",
        },
        "audit_logs": {
            "x": cols[2], "y": row2_y,
            "fields": [
                ("id", "uuid", "PK"),
                ("actor_id", "uuid NULL", "FK→users"),
                ("action", "varchar(64)", ""),
                ("entity", "varchar(64)", ""),
                ("entity_id", "varchar(255) NULL", ""),
                ("metadata", "jsonb NULL", ""),
                ("created_at", "timestamptz(3)", ""),
            ],
            "note": "FK actor_id ON DELETE SET NULL; INDEX(entity, entity_id)",
        },
        "rate_limits": {
            "x": cols[2], "y": row3_y,
            "fields": [
                ("key", "varchar(255)", "PK"),
                ("count", "integer", ""),
                ("reset_at", "timestamptz(3)", ""),
            ],
            "note": "Общий счётчик rate limiter; INDEX(reset_at)",
        },
    }

    coords = {}
    for name, t in tables.items():
        h = header_h + len(t["fields"]) * row_h + 30
        coords[name] = (t["x"], t["y"], box_w, h)

    def one_end(x, y):
        return f'<rect x="{x-1.5}" y="{y-5}" width="3" height="10" fill="#334155"/>'

    def many_end(x, y, direction="right"):
        s = 9
        if direction == "right":
            return (f'<path d="M {x} {y} L {x+s} {y-6} M {x} {y} L {x+s} {y+6} '
                    f'M {x} {y} L {x+s} {y}" stroke="#334155" stroke-width="1.8" fill="none"/>')
        if direction == "left":
            return (f'<path d="M {x} {y} L {x-s} {y-6} M {x} {y} L {x-s} {y+6} '
                    f'M {x} {y} L {x-s} {y}" stroke="#334155" stroke-width="1.8" fill="none"/>')
        if direction == "up":
            return (f'<path d="M {x} {y} L {x-6} {y-9} M {x} {y} L {x+6} {y-9} '
                    f'M {x} {y} L {x} {y-9}" stroke="#334155" stroke-width="1.8" fill="none"/>')
        return (f'<path d="M {x} {y} L {x-6} {y+9} M {x} {y} L {x+6} {y+9} '
                f'M {x} {y} L {x} {y+9}" stroke="#334155" stroke-width="1.8" fill="none"/>')

    def clabel(x, y, s, anchor="middle", size=10.5):
        w = max(12, len(s) * size * 0.62 + 6)
        rx = x - w / 2 if anchor == "middle" else x - 2
        return (f'<rect x="{rx}" y="{y-11}" width="{w}" height="14" rx="3" fill="#ffffff" opacity="0.95"/>'
                + text(x, y, s, size, "bold", "#1e293b", anchor))

    ux, uy, uw, uh = coords["users"]
    px, py, pw, ph = coords["products"]
    sx, sy, sw, sh = coords["session"]
    ox, oy, ow, oh = coords["orders"]
    ix, iy, iw, ih = coords["order_items"]
    cx, cy, cw, ch = coords["cart"]
    kx, ky, kw, kh = coords["idempotency_keys"]
    ax, ay, aw, ah = coords["audit_logs"]

    # users -> orders (1:N)
    y = uy + 100
    body.append(line(ux + uw, y, ox, y, arrow=False))
    body.append(one_end(ux + uw + 5, y))
    body.append(many_end(ox - 1, y, "right"))
    body.append(clabel(ux + uw + 16, y - 8, "1"))
    body.append(clabel(ox - 16, y - 8, "N"))

    # products -> order_items (1:N)
    y = iy + 96
    body.append(line(px + pw, y, ix, y, arrow=False))
    body.append(one_end(px + pw + 5, y))
    body.append(many_end(ix - 1, y, "right"))
    body.append(clabel(px + pw + 16, y - 8, "1"))
    body.append(clabel(ix - 16, y - 8, "N"))

    # orders -> order_items (1:N)
    x = ox + ow // 2
    body.append(line(x, oy + oh, x, iy, arrow=False))
    body.append(one_end(x, oy + oh + 5))
    body.append(many_end(x, iy - 1, "down"))
    body.append(clabel(x - 14, iy - 16, "1"))
    body.append(clabel(x + 15, iy - 16, "N"))

    # users -> idempotency_keys (1:N) по верхнему полю
    top_y = 68
    ux_mid = ux + uw // 2
    kx_mid = kx + kw // 2
    body.append(path(f"M {ux_mid} {uy} L {ux_mid} {top_y} L {kx_mid} {top_y} L {kx_mid} {ky}", arrow=False))
    body.append(one_end(ux_mid, uy - 5))
    body.append(many_end(kx_mid, ky - 1, "down"))
    body.append(clabel(ux_mid + 15, uy - 8, "1"))
    body.append(clabel(kx_mid - 15, ky - 22, "N"))

    # users -> cart (1:N) по левому полю
    left_x = 9
    y_start = uy + 165
    y_end = cy + 100
    body.append(path(f"M {ux} {y_start} L {left_x} {y_start} L {left_x} {y_end} L {cx} {y_end}", arrow=False))
    body.append(one_end(ux - 5, y_start))
    body.append(many_end(cx - 1, y_end, "right"))
    body.append(clabel(ux - 17, y_start - 8, "1"))
    body.append(clabel(cx - 16, y_end - 8, "N"))

    # products -> cart (1:N) через зазор между колонками x=392
    gx = 392
    y_start = py + ph - 42
    y_end = cy + 130
    body.append(path(f"M {px + pw} {y_start} L {gx} {y_start} L {gx} {y_end} L {cx} {y_end}", arrow=False))
    body.append(one_end(px + pw + 5, y_start))
    body.append(many_end(cx - 1, y_end, "right"))
    body.append(clabel(px + pw + 16, y_start - 8, "1"))
    body.append(clabel(cx - 16, y_end - 8, "N"))

    # orders -> idempotency_keys (1 : 0..1)
    y = oy + 100
    body.append(line(ox + ow, y, kx, y, arrow=False))
    body.append(one_end(ox + ow + 5, y))
    body.append(f'<circle cx="{kx - 8}" cy="{y}" r="5" fill="#ffffff" stroke="#334155" stroke-width="1.8"/>')
    body.append(f'<rect x="{kx-2}" y="{y-6}" width="4" height="12" fill="#334155"/>')
    body.append(clabel(ox + ow + 16, y - 8, "1"))
    body.append(clabel(kx - 27, y + 19, "0..1"))

    # users -> audit_logs (0..1 : N) необязательная связь (пунктир)
    gx2 = 372
    y_start = uy + uh - 20
    y_path = 720
    audit_bottom_x = ax + aw - 55
    body.append(path(f"M {ux + uw} {y_start} L {gx2} {y_start} L {gx2} {y_path} L {audit_bottom_x} {y_path} L {audit_bottom_x} {ay + ah}",
                     arrow=False, dash="6 4", stroke="#64748b"))
    body.append(f'<circle cx="{ux + uw + 15}" cy="{y_start}" r="5" fill="#ffffff" stroke="#64748b" stroke-width="1.8"/>')
    body.append(f'<rect x="{ux + uw + 2}" y="{y_start-6}" width="4" height="12" fill="#64748b"/>')
    body.append(many_end(audit_bottom_x, ay + ah + 1, "up"))
    body.append(clabel(ux + uw + 20, y_start - 14, "0..1"))
    body.append(clabel(audit_bottom_x - 12, y_path - 8, "N"))

    # --- карточки таблиц ---
    palette = {
        "users": ("#e8efff", "#1e3a8a"),
        "products": ("#e8f5ee", "#166534"),
        "orders": ("#fff3e2", "#9a3412"),
        "order_items": ("#fff7e6", "#92400e"),
        "cart": ("#f3e8ff", "#6b21a8"),
        "idempotency_keys": ("#e6f7fb", "#155e75"),
        "audit_logs": ("#f1f5f9", "#334155"),
        "session": ("#f1f5f9", "#334155"),
        "rate_limits": ("#f1f5f9", "#334155"),
    }
    for name, t in tables.items():
        x, y, w, h = coords[name]
        bg, stroke = palette[name]
        body.append(rect(x, y, w, h, fill="#ffffff", stroke=stroke, rx=6, sw=1.5))
        body.append(f'<path d="M {x} {y+6} Q {x} {y} {x+6} {y} L {x+w-6} {y} Q {x+w} {y} {x+w} {y+6} '
                    f'L {x+w} {y+header_h} L {x} {y+header_h} Z" fill="{bg}" stroke="{stroke}" stroke-width="1.5"/>')
        body.append(text(x + 8, y + 19, name, 15, "bold", stroke, family=MONO))
        for i, (fname, ftype, flag) in enumerate(t["fields"]):
            ry = y + header_h + (i + 1) * row_h
            if i % 2 == 1:
                body.append(f'<rect x="{x+1}" y="{ry-row_h+1}" width="{w-2}" height="{row_h}" fill="#f8fafc"/>')
            body.append(text(x + 8, ry - 5, fname, 11.0, "bold" if "PK" in flag else "normal", "#0f172a", family=MONO))
            if flag:
                color = "#b42318" if "PK" in flag else ("#1d4ed8" if "FK" in flag else "#047857")
                body.append(text(x + 150, ry - 5, flag, 9.8, "bold", color))
            body.append(text(x + w - 8, ry - 5, ftype, 10.0, "normal", "#334155", anchor="end", family=MONO))
        body.append(text(x + 8, y + h - 8, t["note"], 9.2, "normal", "#475569", italic=True))

    body.append(text(18, H - 14,
                     "Связь orders → idempotency_keys — 1 : 0..1 (UNIQUE order_id); связь users → audit_logs необязательна (actor_id NULL, ON DELETE SET NULL).",
                     10.2, "normal", "#475569"))
    (OUT / "er-diagram.svg").write_text(svg_doc(W, H, body, "ER-диаграмма базы данных online_store"), encoding="utf-8")


# ---------------------------------------------------------------------------
# 2. Архитектурная схема
# ---------------------------------------------------------------------------
def build_architecture():
    W, H = 1360, 1020
    b: list[str] = []
    b.append(text(20, 30, "Архитектура веб-приложения «Интернет-магазин» (online-store)", 22, "bold", "#0f172a"))
    b.append(text(20, 54, "Трёхзвенная клиент-серверная архитектура: SPA → Nginx/Express API → PostgreSQL", 13.5, "normal", "#475569"))

    # Клиент
    b.append(rect(20, 78, 1320, 225, fill="#f8fafc", stroke="#94a3b8", rx=14, sw=1.5, shadow=False))
    b.append(text(40, 105, "КЛИЕНТСКАЯ ЧАСТЬ — браузер (Vue 3 SPA)", 16, "bold", "#1e3a8a"))
    client_boxes = [
        (40, 125, 290, 70, "Router / Guards", "pages/** · vue-router/vite\nbeforeEach: auth, /admin → /403", "#dbeafe"),
        (350, 125, 290, 70, "Pages и Components", "Vue 3 SFC · Tailwind CSS 4\nProductCard, CatalogView, ProductForm…", "#dbeafe"),
        (660, 125, 300, 150, "Pinia Stores", "auth · cart · catalog\nadminProducts · health\nсостояние, очереди мутаций", "#e0e7ff"),
        (980, 125, 320, 70, "Services", "auth/cart/products/orders/\nadmin/categories/health.service.ts", "#dbeafe"),
        (980, 215, 320, 70, "api-client (Axios)", "baseURL /api/v1 · withCredentials\ncookie csrf_token → X-CSRF-Token", "#c7d2fe"),
    ]
    for x, y, w, h, title, desc, fill in client_boxes:
        b.append(rect(x, y, w, h, fill=fill, stroke="#3b82f6", rx=9))
        b.append(text(x + 12, y + 24, title, 15, "bold", "#1e3a8a"))
        for i, ln in enumerate(desc.split("\n")):
            b.append(text(x + 12, y + 43 + i * 15, ln, 11.5, "normal", "#334155"))

    # стрелки внутри клиента
    b.append(line(330, 160, 350, 160))
    b.append(line(640, 160, 660, 160))
    b.append(line(960, 160, 980, 160))
    b.append(line(1140, 195, 1140, 215))
    b.append(text(930, 108, "браузер: fetch/XHR, cookie, sessionStorage", 11, "normal", "#64748b"))

    # Nginx
    b.append(rect(20, 325, 1320, 110, fill="#fef7ed", stroke="#d97706", rx=12, sw=1.5))
    b.append(text(40, 352, "NGINX (production) / Vite dev-server (localhost:5173)", 16, "bold", "#92400e"))
    nginx_boxes = [
        (40, 365, 280, 52, "Статика SPA", "dist/index.html, /assets, /products/*.webp"),
        (340, 365, 280, 52, "SPA fallback", "try_files $uri $uri/ /index.html"),
        (640, 365, 310, 52, "Прокси /api/ → backend:3001", "X-Real-IP, X-Forwarded-*, no-store"),
        (970, 365, 350, 52, "Безопасность и сжатие", "CSP, X-Frame-Options, gzip, TLS-блок закомментирован"),
    ]
    for x, y, w, h, title, desc in nginx_boxes:
        b.append(rect(x, y, w, h, fill="#ffffff", stroke="#f59e0b", rx=8))
        b.append(text(x + 10, y + 21, title, 12.5, "bold", "#92400e"))
        b.append(text(x + 10, y + 39, desc, 10.2, "normal", "#475569"))

    # стрелка клиент -> nginx
    b.append(path("M 1130 285 L 1130 305 L 760 305 L 760 325"))
    b.append(text(780, 300, "HTTP-запросы /api/v1, статика и SPA-маршруты", 11, "normal", "#475569"))

    # Backend
    b.append(rect(20, 458, 1320, 425, fill="#f0fdf4", stroke="#16a34a", rx=14, sw=1.5, shadow=False))
    b.append(text(40, 485, "СЕРВЕРНАЯ ЧАСТЬ — Node.js 26 · Express 5 · TypeScript (apps/backend)", 16, "bold", "#166534"))

    # middleware row
    b.append(rect(40, 500, 1280, 78, fill="#ffffff", stroke="#22c55e", rx=9))
    b.append(text(54, 522, "app.ts — конвейер middleware (строгий порядок)", 13.5, "bold", "#166534"))
    mw = ["helmet", "requestId", "pino-http", "CORS", "JSON\n100kb", "rate-limit\n(PostgreSQL)", "no-store", "express-session\nconnect-pg-simple", "session\ntimeout", "CSRF\ndouble-submit"]
    mx = 54
    for item in mw:
        lines = item.split("\n")
        w = max(len(lines[0]), len(lines[1]) if len(lines) > 1 else 0) * 6.4 + 18
        b.append(rect(mx, 531, w, 34, fill="#dcfce7", stroke="#4ade80", rx=6, shadow=False))
        for i, ln in enumerate(lines):
            b.append(text(mx + w / 2, 544 + i * 12, ln, 9.4, "bold", "#166534", anchor="middle"))
        mx += w + 6

    # routing/endpoint row
    b.append(rect(40, 595, 410, 118, fill="#ffffff", stroke="#22c55e", rx=9))
    b.append(text(52, 617, "routes/file-router.ts", 13.5, "bold", "#166534"))
    b.append(text(52, 637, "discoverRoutes(): src/api/** → Express Router", 10.8, "normal", "#334155"))
    b.append(text(52, 655, "index.ts → /v1/…, [id].ts → :id", 10.8, "normal", "#334155"))
    b.append(text(52, 673, "middleware → validation → handler", 10.8, "normal", "#334155"))
    b.append(text(52, 691, "requireAuth · requireRole('ADMIN')", 10.8, "normal", "#334155"))
    b.append(text(52, 706, "api/v1/** — 24 файла, 30 методов", 10.2, "bold", "#047857"))

    b.append(rect(475, 595, 390, 118, fill="#ffffff", stroke="#22c55e", rx=9))
    b.append(text(487, 617, "services/*.service.ts", 13.5, "bold", "#166534"))
    b.append(text(487, 637, "auth · product · catalog · cart", 10.8, "normal", "#334155"))
    b.append(text(487, 655, "order · admin · health", 10.8, "normal", "#334155"))
    b.append(text(487, 673, "бизнес-правила, транзакции", 10.8, "normal", "#334155"))
    b.append(text(487, 691, "Decimal-расчёты, идемпотентность", 10.8, "normal", "#334155"))
    b.append(text(487, 706, "Zod-схемы — models/validation/*", 10.2, "normal", "#475569"))

    b.append(rect(890, 595, 430, 118, fill="#ffffff", stroke="#22c55e", rx=9))
    b.append(text(902, 617, "repositories/*.repository.ts", 13.5, "bold", "#166534"))
    b.append(text(902, 637, "user · product · cart · order · admin · session", 10.4, "normal", "#334155"))
    b.append(text(902, 655, "Prisma Client + @prisma/adapter-pg", 10.8, "normal", "#334155"))
    b.append(text(902, 673, "$transaction · FOR UPDATE · updateMany", 10.4, "normal", "#334155"))
    b.append(text(902, 691, "lib/http.ts envelope · errors.ts · logger.ts", 10.4, "normal", "#475569"))
    b.append(text(902, 706, "config/env.ts — валидация окружения", 10.2, "normal", "#475569"))

    b.append(line(450, 654, 475, 654))
    b.append(line(865, 654, 890, 654))
    b.append(path("M 245 578 L 245 595"))
    b.append(path("M 665 578 L 665 595")) if False else None

    # нижняя строка backend
    b.append(rect(40, 735, 620, 125, fill="#ffffff", stroke="#22c55e", rx=9))
    b.append(text(52, 757, "Сквозные и инфраструктурные модули", 13.5, "bold", "#166534"))
    b.append(text(52, 777, "config/env.ts — Zod-валидация env, fail-fast в production", 10.8, "normal", "#334155"))
    b.append(text(52, 795, "lib/login-throttle.ts — задержка после неудачных входов", 10.8, "normal", "#334155"))
    b.append(text(52, 813, "middleware/error-handler.ts — normalizeError → envelope", 10.8, "normal", "#334155"))
    b.append(text(52, 831, "prisma/seed.ts · create-admin.ts · migrations/**", 10.8, "normal", "#334155"))
    b.append(text(52, 849, "tests/**: Vitest + Supertest (интеграция с PostgreSQL)", 10.8, "normal", "#334155"))

    b.append(rect(690, 735, 630, 125, fill="#ffffff", stroke="#22c55e", rx=9))
    b.append(text(702, 757, "Запрос и ответ", 13.5, "bold", "#166534"))
    b.append(text(702, 777, "1. middleware проверяют Origin, CSRF, сессию, роль, тело и лимиты", 10.8, "normal", "#334155"))
    b.append(text(702, 795, "2. endpoint извлекает данные из req.validated и вызывает сервис", 10.8, "normal", "#334155"))
    b.append(text(702, 813, "3. сервис выполняет сценарий и возвращает DTO", 10.8, "normal", "#334155"))
    b.append(text(702, 831, "4. Репозиторий обращается к PostgreSQL через Prisma/pg", 10.8, "normal", "#334155"))
    b.append(text(702, 849, "5. Ответ: {success, data, error, meta{requestId, timestamp, pagination}}", 10.8, "normal", "#334155"))

    # стрелка backend -> DB
    b.append(path("M 665 883 L 665 920 L 410 920 L 410 955"))
    b.append(text(430, 915, "Prisma / pg-пул (DATABASE_URL)", 11, "normal", "#475569"))

    # PostgreSQL
    b.append(rect(20, 955, 1320, 55, fill="#eef2ff", stroke="#4f46e5", rx=10))
    b.append(text(40, 978, "POSTGRESQL 18 — база online_store (9 таблиц)", 15, "bold", "#3730a3"))
    b.append(text(40, 998, "users · products · orders · order_items · cart · idempotency_keys · audit_logs · session · rate_limits", 10.8, "normal", "#334155"))
    b.append(text(940, 998, "Миграции Prisma · CHECK/UNIQUE/FK · NUMERIC(12,2)", 10.6, "normal", "#475569"))

    (OUT / "architecture.svg").write_text(svg_doc(W, H, b, "Архитектурная схема online-store"), encoding="utf-8")


# ---------------------------------------------------------------------------
# 3. Схема взаимодействия файлов и модулей
# ---------------------------------------------------------------------------
def build_modules():
    W, H = 1380, 930
    b: list[str] = []
    b.append(text(20, 30, "Взаимодействие файлов и модулей проекта", 22, "bold", "#0f172a"))
    b.append(text(20, 54, "Стрелки показывают фактические импорты и вызовы; рамки — слои приложения", 13.5, "normal", "#475569"))

    def group(x, y, w, h, title, fill, stroke):
        b.append(rect(x, y, w, h, fill=fill, stroke=stroke, rx=12, sw=1.5, shadow=False))
        b.append(text(x + 14, y + 24, title, 14.5, "bold", stroke))

    def node(x, y, w, h, title, lines, fill="#ffffff", stroke="#64748b", title_color="#0f172a", size=11.0):
        b.append(rect(x, y, w, h, fill=fill, stroke=stroke, rx=7))
        b.append(text(x + 9, y + 20, title, 12.2, "bold", title_color))
        for i, ln in enumerate(lines):
            b.append(text(x + 9, y + 37 + i * 14.5, ln, size, "normal", "#334155"))

    # Frontend group
    group(20, 74, 650, 520, "apps/frontend/src — клиентская часть", "#eff6ff", "#2563eb")
    node(40, 104, 170, 54, "index.html", ["<div id=\"app\">", "/src/main.ts"], "#ffffff", "#60a5fa", "#1e3a8a", 10.4)
    node(230, 104, 200, 54, "main.ts", ["createPinia()", "useAuthStore.ensureInitialized()"], "#ffffff", "#60a5fa", "#1e3a8a", 10.4)
    node(450, 104, 200, 54, "App.vue", ["SiteHeader / RouterView", "cart.load() при auth"], "#ffffff", "#60a5fa", "#1e3a8a", 10.4)
    node(40, 180, 280, 64, "router/index.ts", ["vue-router/auto-routes", "createWebHistory", "installGuards(router)"], "#ffffff", "#60a5fa", "#1e3a8a")
    node(340, 180, 310, 64, "router/guards.ts", ["AUTH_PREFIXES, ADMIN_PREFIX", "isAuthenticated / isAdmin", "safeRedirect → /403"], "#ffffff", "#60a5fa", "#1e3a8a")
    node(40, 266, 285, 78, "pages/** (файловые маршруты)", ["index, products, cart, checkout,", "orders, account, auth/*, admin/*,", "403, [...path]"], "#ffffff", "#60a5fa", "#1e3a8a")
    node(345, 266, 305, 78, "components/**", ["CatalogView, ProductCard,", "ProductForm, CartLineItem,", "UiAlert, UiPagination, layout/**"], "#ffffff", "#60a5fa", "#1e3a8a")
    node(40, 366, 610, 66, "stores/*.ts (Pinia)", ["auth.ts · cart.ts · catalog.ts · admin-products.ts · health.ts", "state, getters, actions; последовательная очередь мутаций корзины"], "#ffffff", "#60a5fa", "#1e3a8a", 10.6)
    node(40, 452, 610, 66, "services/*.service.ts", ["auth · cart · categories · products · orders · admin · health", "типизированные вызовы API, разбор ответа envelope"], "#ffffff", "#60a5fa", "#1e3a8a", 10.6)
    node(40, 538, 610, 44, "lib/api-client.ts (Axios) + types/api.ts + lib/money.ts, catalog.ts, validation.ts",
         ["baseURL '/api/v1'; withCredentials; xsrfCookieName 'csrf_token'; разбор envelope {success,data,error,meta}"],
         "#dbeafe", "#3b82f6", "#1e3a8a", 9.8)

    b.append(line(210, 131, 230, 131))
    b.append(line(430, 131, 450, 131))
    b.append(path("M 140 158 L 140 180"))
    b.append(line(320, 212, 340, 212))
    b.append(path("M 180 244 L 180 266"))
    b.append(line(325, 305, 345, 305))
    b.append(path("M 182 344 L 182 366"))
    b.append(path("M 497 344 L 497 366"))
    b.append(path("M 345 432 L 345 452"))
    b.append(path("M 345 518 L 345 538"))
    b.append(path("M 650 560 L 680 560 L 680 131 L 710 131", stroke="#1d4ed8"))
    b.append(text(420, 570, "HTTP /api/v1", 10.2, "bold", "#1d4ed8"))

    # Server group
    group(700, 74, 660, 520, "Интерфейс и серверная часть", "#f0fdf4", "#16a34a")
    node(720, 104, 300, 54, "Vite dev server / Nginx", ["proxy '/api' → localhost:3001 / backend:3001", "SPA fallback, статика dist/"], "#ffffff", "#4ade80", "#166534", 10.2)
    node(1040, 104, 300, 54, "server.ts", ["createApp(); app.listen();", "SIGINT/SIGTERM shutdown"], "#ffffff", "#4ade80", "#166534", 10.2)
    node(720, 174, 620, 86, "app.ts — createApp()", [
        "helmet → requestId → pino-http → cors → requireJsonContentType → express.json(100kb)",
        "→ rate-limit (PostgreSQL) → no-store → express-session → session-timeout",
        "→ csrfProtection → /api (file-router) → notFoundHandler → errorHandler",
    ], "#ffffff", "#4ade80", "#166534", 10.0)
    node(720, 276, 300, 70, "routes/index.ts", ["createApiRouter()", "createFileRouter()", "монтируется на /api"], "#ffffff", "#4ade80", "#166534", 10.6)
    node(1040, 276, 300, 70, "routes/file-router.ts", ["discoverRoutes(): api/** → URL", "middleware + validation", "405 fallback, конфликты"], "#ffffff", "#4ade80", "#166534", 10.4)
    node(720, 366, 300, 78, "api/v1/** endpoint-файлы", ["24 файла (30 методов): auth, products,", "categories, cart, orders,", "admin, health, profile"], "#ffffff", "#4ade80", "#166534", 10.6)
    node(1040, 366, 300, 78, "middleware/**", ["require-auth, require-role,", "csrf, validate (Zod),", "rate-limit, error-handler"], "#ffffff", "#4ade80", "#166534", 10.6)
    node(720, 464, 300, 66, "services/*.service.ts", ["auth, product, catalog, cart,", "order, admin, health", "транзакции и бизнес-правила"], "#ffffff", "#4ade80", "#166534", 10.6)
    node(1040, 464, 300, 66, "repositories/*.repository.ts", ["user, product, cart, order,", "admin, session", "Prisma и SQL-запросы"], "#ffffff", "#4ade80", "#166534", 10.6)

    b.append(line(1020, 131, 1040, 131))
    b.append(path("M 1190 158 L 1190 174"))
    b.append(path("M 870 260 L 870 276"))
    b.append(line(1020, 311, 1040, 311))
    b.append(path("M 870 346 L 870 366"))
    b.append(path("M 1190 346 L 1190 366"))
    b.append(line(1020, 405, 1040, 405))
    b.append(path("M 870 444 L 870 464"))
    b.append(path("M 1190 444 L 1190 464"))
    b.append(line(1020, 497, 1040, 497))

    # Config group
    group(20, 620, 650, 150, "Конфигурация, сборка и проверки", "#f8fafc", "#64748b")
    node(40, 648, 300, 104, "package.json / pnpm-workspace.yaml", ["pnpm 12 · scripts dev/build/test", "Node.js Package Imports '#/*'", "Vue Router plugin 'vue-router/vite'"], "#ffffff", "#94a3b8", "#334155", 10.4)
    node(355, 648, 300, 104, "vite.config.ts / tsconfig / eslint", ["@vitejs/plugin-vue, tailwindcss, VueRouter", "alias @ → src, proxy /api", "strict TS, ESLint, Prettier"], "#ffffff", "#94a3b8", "#334155", 10.2)

    # Data group
    group(700, 620, 660, 150, "Данные и вспомогательные точки входа", "#fefce8", "#ca8a04")
    node(720, 648, 300, 104, "database/prisma.ts + database/pool.ts", ["PrismaClient (@prisma/adapter-pg)", "pg.Pool для session/rate_limit", "DATABASE_URL (PostgreSQL 18)"], "#ffffff", "#facc15", "#854d0e", 10.4)
    node(1040, 648, 300, 104, "Prisma: schema, migrations, seed", ["schema.prisma (9 моделей)", "7 миграций · seed.ts (49 товаров)", "create-admin.ts (bootstrap ADMIN)"], "#ffffff", "#facc15", "#854d0e", 10.2)
    b.append(path("M 1190 530 L 1190 648", stroke="#ca8a04"))
    b.append(line(1020, 700, 1040, 700, stroke="#ca8a04"))
    b.append(text(1200, 600, "SQL через Prisma/pg", 10.5, "normal", "#4f46e5"))

    # PostgreSQL group
    group(20, 795, 1340, 92, "PostgreSQL — таблицы и связи", "#eef2ff", "#4f46e5")
    node(40, 825, 610, 48, "users ⇄ orders ⇄ order_items", ["order_items.product_id → products;", "users → cart, idempotency_keys, audit_logs"], "#ffffff", "#818cf8", "#3730a3", 9.6)
    node(670, 825, 670, 48, "session · rate_limits · idempotency_keys", ["Технические таблицы: сессии connect-pg-simple,", "счётчики лимитов, ключи идемпотентности заказа"], "#ffffff", "#818cf8", "#3730a3", 9.6)
    b.append(path("M 870 752 L 870 795", stroke="#4f46e5"))
    b.append(text(880, 782, "SQL", 10.2, "normal", "#4f46e5"))

    b.append(text(20, H - 12, "Примечание: production-стек дополнительно включает Nginx, Docker Compose, one-shot migrate и healthcheck /api/v1/health.", 10.5, "normal", "#64748b"))
    (OUT / "modules.svg").write_text(svg_doc(W, H, b, "Схема взаимодействия файлов и модулей online-store"), encoding="utf-8")


# ---------------------------------------------------------------------------
# 4. UML-диаграмма последовательности оформления заказа
# ---------------------------------------------------------------------------
def build_sequence():
    W, H = 1380, 930
    b: list[str] = []
    b.append(text(20, 30, "UML-диаграмма последовательности: оформление заказа", 22, "bold", "#0f172a"))
    b.append(text(20, 54, "POST /api/v1/orders с заголовком Idempotency-Key; транзакция и блокировки строк PostgreSQL", 13.5, "normal", "#475569"))

    parts = [
        ("Browser\nCheckoutView.vue", 20, 235),
        ("orders.service.ts\nlib/api-client.ts", 255, 235),
        ("Express\nmiddleware + handler", 490, 235),
        ("order.service.ts", 725, 205),
        ("cart/order\nrepositories", 930, 205),
        ("PostgreSQL\n(Prisma tx)", 1135, 225),
    ]
    for label, x, w in parts:
        lines = label.split("\n")
        b.append(rect(x, 78, w, 50, fill="#dbeafe", stroke="#2563eb", rx=8))
        for i, ln in enumerate(lines):
            b.append(text(x + w / 2, 98 + i * 16, ln, 11.6, "bold", "#1e3a8a", anchor="middle"))
        # lifeline
        cy = 128
        b.append(f'<line x1="{x + w//2}" y1="{cy}" x2="{x + w//2}" y2="720" stroke="#94a3b8" stroke-width="1.4" stroke-dasharray="5 4"/>')

    # message helper
    def msg(y, x1, x2, label, num, dashed=False, color="#1e293b", label_x=None, size=10.8):
        b.append(line(x1, y, x2, y, dash="6 4" if dashed else None, arrow=True, stroke=color, sw=1.6))
        if label_x is None:
            label_x = (x1 + x2) / 2
        lines = wrap(f"{num}. {label}", 54)
        # подпись над стрелкой на белой подложке
        wmax = max(len(l) for l in lines) * size * 0.52 + 8
        ly = y - 7 - (len(lines) - 1) * (size + 2)
        b.append(f'<rect x="{label_x - wmax/2}" y="{ly - size}" width="{wmax}" height="{size*len(lines) + 6}" fill="#ffffff" opacity="0.95"/>')
        for i, ln in enumerate(lines):
            b.append(text(label_x, ly + i * (size + 2), ln, size, "normal", color, anchor="middle"))

    def self_msg(y, x, w, label, num):
        b.append(path(f"M {x} {y} L {x + w} {y} L {x + w} {y + 26} L {x} {y + 26}", arrow=True, sw=1.6))
        lines = wrap(f"{num}. {label}", 40)
        for i, ln in enumerate(lines):
            b.append(text(x + 12, y + 14 + i * 12, ln, 10, "normal", "#1e293b"))

    # participants centers: 137, 372, 607, 827, 1032, 1247
    msg(165, 137, 372, "submit(): createIdempotencyKey()", 1)
    msg(205, 372, 607, "POST /api/v1/orders (Idempotency-Key, X-CSRF-Token)", 2, label_x=490)
    msg(248, 607, 827, "createOrder(userId, idempotencyKey)", 3)
    msg(285, 607, 607, "", "") if False else None
    msg(285, 607, 1247, "BEGIN; lockUserCart(userId)", 4, label_x=760)
    msg(325, 607, 1032, "findByUserId(userId) — состав корзины", 5, label_x=820)
    msg(365, 607, 1032, "findIdempotencyKeyTx(userId, key)", 6, label_x=820)
    msg(405, 607, 1032, "lockProducts(ids): SELECT … ORDER BY id FOR UPDATE", 7, label_x=820)
    msg(445, 607, 1032, "createOrder + order_items (snapshot цены и названия)", 8, label_x=820)
    msg(485, 607, 1032, "decrementStock: UPDATE WHERE stock >= quantity", 9, label_x=820)
    msg(525, 607, 1032, "deleteCartItems(userId)", 10, label_x=820)
    msg(565, 607, 1032, "createIdempotencyKey(userId, key, hash, orderId)", 11, label_x=820)
    msg(605, 607, 1247, "COMMIT", 12, label_x=760)
    msg(645, 607, 372, "201 {success:true, data:{order}, error:null, meta:{requestId,…}}", 13, dashed=True, label_x=490)
    msg(688, 372, 137, "order = response.order; cart.reset()", 14, dashed=True, label_x=255)
    self_msg(696, 36, 190, "router.push('/orders/:id')", 15)

    # alt blocks
    b.append(rect(900, 735, 450, 160, fill="#f8fafc", stroke="#64748b", rx=8, sw=1.3, shadow=False))
    b.append(text(914, 755, "Альтернативные ветви транзакции", 12.3, "bold", "#0f172a"))
    alt_lines = [
        "• существующий ключ и тот же request_hash → 200, возврат заказа;",
        "• существующий ключ и другой состав корзины → 409 IDEMPOTENCY_CONFLICT;",
        "• пустая корзина → 400 CART_EMPTY;",
        "• товар неактивен или stock < quantity → 409 OUT_OF_STOCK, ROLLBACK;",
        "• гонка unique(user_id, key) (P2002) → повторное чтение ключа.",
    ]
    for i, ln in enumerate(alt_lines):
        b.append(text(914, 777 + i * 17, ln, 10.0, "normal", "#334155"))

    b.append(rect(20, 735, 850, 160, fill="#f8fafc", stroke="#64748b", rx=8, sw=1.3, shadow=False))
    b.append(text(34, 755, "Пояснения к шагам", 12.3, "bold", "#0f172a"))
    notes = [
        "4–5. lockUserCart выполняет SELECT id FROM users WHERE id = $1 FOR UPDATE — единый порядок блокировок с операциями корзины.",
        "7. lockProducts читает все товары корзины одним запросом ORDER BY id FOR UPDATE — исключает взаимные блокировки.",
        "8. Сумма считается в Prisma.Decimal; в order_items сохраняются price и product_name_snapshot на момент покупки.",
        "9. Дополнительная защита от продажи сверх остатка: updateMany с условием stock >= quantity; count !== 1 → 409 OUT_OF_STOCK.",
        "13–15. После успеха клиент сбрасывает корзину и переходит на страницу созданного заказа.",
    ]
    for i, ln in enumerate(notes):
        b.append(text(34, 777 + i * 17, ln, 9.7, "normal", "#334155"))

    b.append(text(20, H - 14, "Источники: apps/frontend/src/pages/checkout.vue, services/orders.service.ts, apps/backend/src/services/order.service.ts, repositories/cart.repository.ts, repositories/order.repository.ts", 9.6, "normal", "#64748b"))

    (OUT / "order-sequence.svg").write_text(svg_doc(W, H, b, "UML-диаграмма последовательности оформления заказа"), encoding="utf-8")


if __name__ == "__main__":
    build_er()
    build_architecture()
    build_modules()
    build_sequence()
    print("SVG-диаграммы записаны в", OUT)
