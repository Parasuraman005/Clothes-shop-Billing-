# ThreadLine Retail POS — Cloudflare-Native Architecture

This document explains how **ThreadLine Retail POS** runs on the **Cloudflare ecosystem** while preserving 100% compatibility with the existing local **Express + SQLite (`better-sqlite3`)** runtime used on port `3000`.

---

## 1. Service Mapping (Benefit-Driven)

| Cloudflare Service | Role in ThreadLine POS | Why It Is Used |
| :--- | :--- | :--- |
| **Cloudflare Pages / Workers Static Assets** | Hosts the compiled Vite + React SPA (`dist/` or `frontend/dist/` via `frontend/wrangler.jsonc`). | Global CDN, automatic HTTPS, zero server upkeep, `_headers` security policy, and native `"not_found_handling": "single-page-application"` SPA fallback (no `_redirects` rule needed). |
| **Cloudflare Workers** | Runs the REST API (`backend/worker.ts` + `backend/src/`). | Zero cold-start edge execution using pure Web Standards (`Request`, `Response`, `crypto.subtle`). |
| **Cloudflare D1** | Primary relational SQLite database (`DB` binding). | Managed SQLite with foreign keys, B-tree indexes, atomic `batch()` writes, and point-in-time recovery. |
| **Cloudflare KV (`CACHE_KV`)** | Read-through cache for settings, categories, dashboard summary, and date-range reports. | Cuts D1 read volume and lowers latency on high-frequency POS loads; invalidated automatically on mutations. |
| **Cloudflare KV (`RATE_LIMIT_KV`)** | Distributed per-IP / per-user sliding-window counters and temporary violation blocks. | Enforces multi-tier rate limits globally across Worker isolates without in-memory process state. |
| **Cloudflare Rate Limiting + WAF** | Optional native `RL_*` bindings & zone WAF rules (`cloudflare/deployment/waf-rate-limit-rules.json`). | Drops brute-force and spike traffic at the edge before invoking D1. |
| **Cloudflare R2 (`ASSETS_R2`, optional)** | Commented placeholder for future PDF receipts/logos. | Offloads large binary documents from D1 if needed later; **not** enabled by default to avoid unused storage. |

---

## 2. Database & Atomicity Design (D1)

Cloudflare D1 does not support interactive multi-round-trip `BEGIN ... COMMIT` transactions across Worker awaits. ThreadLine uses **atomic `db.batch([...])`** paired with SQLite `CHECK` constraints so financial and inventory state stays consistent even under concurrent checkout or return requests:

- **Stock Deduction Guard (`d1BillingService.ts`):**
  ```sql
  UPDATE products
  SET available_qty = CASE WHEN available_qty >= ? THEN available_qty - ? ELSE -1 END,
      updated_at = ?
  WHERE id = ?
  ```
  If a concurrent sale exhausts stock first, the `CHECK (available_qty >= 0)` constraint throws and rolls back the entire `db.batch()` (bill header, line items, stock updates, and audit log).
- **Double-Return Guard (`d1BillingService.ts`):**
  ```sql
  UPDATE bill_items
  SET returned_qty = CASE WHEN (quantity - returned_qty) >= ? THEN returned_qty + ? ELSE -1 END
  WHERE id = ?
  ```
  Prevents returning more units than originally purchased, even under simultaneous requests.
- **Idempotency Keys:** `bills.idempotency_key`, `returns.idempotency_key`, and `invoices.idempotency_key` carry `UNIQUE` indexes so client retries replay the existing record instead of duplicating transactions.
- **Versioned Migrations:**
  - `database/migrations/0001_initial_schema.sql` — 15 core tables, FKs, constraints, and 28 base indexes.
  - `database/migrations/0002_cloudflare_enhancements.sql` — `rate_limit_violations` audit table + 8 composite reporting/lookup indexes.
  - `database/migrations/rollbacks/*.down.sql` — stored in `rollbacks/` so `wrangler d1 migrations apply` ignores them.

---

## 3. Security & Cryptography Architecture

- **Password Hashing (Web Crypto):** Uses `PBKDF2-SHA256` (`100,000` iterations, random 16-byte salt, constant-time compare) stored as `pbkdf2_sha256$100000$<salt>$<hex>`.
  - *Migration note:* Node's `crypto.scrypt` is unavailable natively in Cloudflare Workers V8 isolates. Legacy `scrypt` hashes (`salt:hex`) imported from `./data/store.db` **fail closed** until reset/rehashed through the Worker or `ADMIN_PASSCODE` bootstrap.
- **Bearer Tokens:** HMAC-SHA256 signed tokens using `SESSION_SECRET` (configured via `wrangler secret put SESSION_SECRET`).
- **Temporary API Keys:** High-entropy keys prefixed `tl_tmp_`, stored only as SHA-256 hashes in `temp_api_keys`, rotated automatically by the client, revoked on logout or user deactivation, and purged daily by the Worker cron trigger (`0 3 * * *`).
- **Strict CORS & Headers:** No wildcard `*` origins. Production allows only `APP_URL`, `ALLOWED_ORIGINS`, and same-origin requests. Adds `X-Request-Id`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Cache-Control: no-store` on `/api/*`.
- **Trusted Client IP:** Uses Cloudflare's immutable `CF-Connecting-IP` header in production and ignores spoofable `X-Forwarded-For` headers.

---

## 4. Multi-Tier Rate Limiting Matrix

| Tier | Applies To | Window | Limit | Temp Block Threshold | Block Duration | Key Scope |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `auth` | `/api/auth/login`, `/api/auth/setup-admin`, `/api/auth/temp-key` | 15 min | 10 req | 2 violations | 30 min | Client IP |
| `billing` | `POST/PUT/DELETE` on `/api/bills`, `/api/returns`, `/api/invoices` | 1 min | 60 req | 3 violations | 5 min | IP + User ID |
| `inventory` | `POST/PUT/DELETE` on `/api/products`, `/api/categories`, `/api/customers`, `/api/users`, `/api/sales-reps`, `PUT /api/settings` | 1 min | 90 req | 3 violations | 5 min | IP + User ID |
| `reports` | `/api/reports*`, `/api/audit-logs` | 1 min | 30 req | 2 violations | 3 min | IP + User ID |
| `read` | General `GET` endpoints, `/api/health`, `/api/auth/status`, `/api/auth/me`, `/api/auth/logout` | 1 min | 180 req | 4 violations | 2 min | IP + User ID |

Every `429` response includes `Retry-After`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset`, and asynchronously logs abuse events to D1 `rate_limit_violations` via `ctx.waitUntil`.

---

## 5. Hardware Thermal Printing Notice

Direct USB, CUPS spooler, and raw TCP port `9100` printing cannot run inside Cloudflare Workers edge isolates. When hosted on Cloudflare Workers, `/api/printers/discover`, `/api/printers/test`, and `/api/printers/print` return HTTP `501` with `{ bridgeRequired: true }` so stores know to use browser thermal printing (`window.print()` with `80mm`/`58mm` styling) or a local store print bridge. The existing Express backend (`backend/server.ts`) retains full local printer support unchanged.
