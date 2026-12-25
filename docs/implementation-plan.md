# Implementation Plan & Engineering Roadmap (`implementation-plan.md`)

**Application:** ThreadLine Retail POS  
**Version:** `1.2.0`

---

## 1. Prerequisites & Local Environment Setup

- **Node.js:** `>=22.12.0` in `package.json` `engines` (pinned to Active LTS **`26`** *Lithium* in `.node-version` and `.nvmrc`) with `npm >=10.0.0` (or `bun`).
- **Environment:** Copy `/.env.example` to `/.env` (`cp .env.example .env`) and configure optional overrides (`PORT`, `DB_PATH`, `SESSION_SECRET`, `ALLOWED_ORIGINS`, `VITE_API_BASE_URL`).
- **Run & Verify:**
  ```bash
  npm ci             # Clean install from package-lock.json (or npm install)
  npm run dev        # Full-stack Express + Vite server on http://localhost:3000
  npm run typecheck  # Typecheck all 5 tsconfigs (root, frontend, backend, database, worker)
  npm run test       # Run automated Worker API test suite (tests/worker.test.ts)
  npm run build      # Production React bundle into dist/
  ```

---

## 2. Layered Repository Structure

```text
/
├── .env.example                 # Root environment variable template
├── .node-version                # Recommended Node.js version (26 Active LTS)
├── .nvmrc                       # NVM version pin (26 Active LTS)
├── netlify.toml                 # Netlify build, SEO headers & non-forced SPA fallback
├── README.md                    # Main project overview & VS Code quickstart
├── DATABASE.md                  # SQLite schema, migrations, VS Code viewer & backup guide
├── API_DOCUMENTATION.md         # Complete /api/* REST reference
├── DEPLOYMENT.md                # Netlify, Vercel & Cloudflare deployment guides
├── ENV_KEY_SETUP.md             # Keys, secrets & environment setup guide
├── PROJECT_STARTUP_GUIDE.md     # Windows 11 + VS Code PowerShell startup guide
├── NODE_UPGRADE_GUIDE.md        # Node.js LTS upgrade & rollback guide
├── NVM_WINDOWS_SETUP.md         # NVM for Windows v2.x & PATH setup guide
├── DEPENDENCY_COMPATIBILITY_REPORT.md # Full dependency audit & compatibility matrix
├── SQLITE_WINDOWS_FIX.md        # better-sqlite3, EPERM cleanup & DB backup guide
├── ENVIRONMENT_SETUP.md         # Concise .env setup & variable reference
├── metadata.json                # Application metadata & capabilities
├── package.json                 # Scripts (dev, start, build, preview, lint, typecheck, test, db:*, cf:*, clean)
├── tsconfig.json                # TypeScript config across workspace folders
├── vite.config.ts               # Vite bundler targeting frontend/ -> dist/ (SEO URL sync)
├── cloudflare/                  # Wrangler config (dev/staging/prod) & WAF/rate-limit templates
├── data/store.db                # Live SQLite database (WAL mode — preserved)
├── docs/                        # Product, technical, UX, flow, schema, roadmap & Cloudflare docs
├── shared/                      # Shared pure TypeScript types, permissions, defaults & ESC/POS
├── database/                    # SQLite layer + D1 migrations, rollbacks, seeds & exporter
├── backend/                     # Express 4 server + Cloudflare Worker API (worker.ts, src/)
├── frontend/                    # React 19 SPA (wrangler.jsonc, public/{_headers,robots.txt,sitemap.xml}, src/)
└── tests/                       # Automated Worker API test suite (D1/KV SQLite mocks)
```

---

## 3. Delivered Phases & Status

### Phase 1: Layered Architecture, SQLite Database & Auth — **COMPLETED**
- Separated codebase into `frontend/`, `backend/`, `database/`, and `shared/`.
- Built 15-table SQLite WAL schema with idempotent migrations and `scrypt` + HMAC Bearer token + short-lived rotating `X-API-Key` authentication.
- Added sliding-window rate limiting, origin-validated CORS, and TTL memory caching with write invalidation.

### Phase 2: Multi-Tab POS Billing, Smart Customer Lookup & Hardware Printing — **COMPLETED**
- Built 6 independent billing tabs (`1`–`6`) fitted in a single row with persistent per-tab cart, customer, discount (`₹`/`%`), CGST/SGST tax breakdown, and `Cash`/`UPI`/`Card` calculations.
- Added smart customer autocomplete (`Name`/`Phone`/`CUST-###`), Sales Rep password modal with `ENTER` confirm, idempotency protection, and direct hardware thermal receipt printing (`80mm`/`58mm` ESC/POS + OS spooler / LAN TCP `9100` / WebUSB / Serial / BLE + Print Queue retry).

### Phase 3: Return Sale & Cash Refund Management — **COMPLETED**
- Implemented `ReturnSaleModal`, `/api/returns/*`, `returns`, and `return_items` supporting product search against previously billed items, Scenario A (adjusted on original bill), Scenario B (separate Return Bill), and standalone Cash Refunds with automatic stock restoration and Return Bill printing.

### Phase 4: Interconnected Inventory, Invoices, Sales History, Reports & Settings — **COMPLETED**
- Added full Inventory & Category CRUD (`PRD-###`, offer pricing, GST slabs), GRN Supplier Invoice tracking & payment settlement, unified Sales & Returns History with bidirectional Original ↔ Return Bill links, persistent `daily_accounts` reconciliation, month-scoped Sales & Monthly Business PDF reports, Rep Incentive reports, Code 128B Barcode Label Studio (with direct product pre-queuing from Inventory), Store Themes/Fonts, Receipt Designer, and customizable global Keyboard Shortcuts.

### Phase 5: Cloudflare Workers, D1, KV, Rate Limiting & Automated Worker Tests — **COMPLETED**
- Added versioned D1 SQL migrations (`0001_initial_schema.sql`, `0002_cloudflare_enhancements.sql`), rollback SQLs, idempotent seeds, and read-only SQLite-to-D1 data exporter (`database/scripts/export-to-d1.ts`).
- Built pure Web-Standards Cloudflare Worker backend (`backend/worker.ts` + `backend/src/`) with `PBKDF2-SHA256`, HMAC-SHA256, atomic D1 `batch()` transactions, KV caching, 5-tier distributed rate limiting with temporary blocks & `rate_limit_violations` auditing, strict CORS, daily cron cleanup, and explicit `501` hardware-bridge responses on `/api/printers/*`.
- Added `cloudflare/wrangler.toml`, `cloudflare/deployment/waf-rate-limit-rules.json`, `frontend/wrangler.jsonc` (native `"not_found_handling": "single-page-application"` SPA fallback — removed `frontend/public/_redirects` to avoid Cloudflare error `100324`), `frontend/public/_headers`, and frontend `AbortController` timeout + `Retry-After` handling in `frontend/src/services/httpClient.ts`.
- Configured root npm `workspaces`, `engines`, `cross-env`, single hoisted `esbuild@0.28.2`, Vite 8 shared HTTP-server HMR (`ws: { server: httpServer }`), and `--port`/`--host` CLI flags.
- Added automated `node:test` suite (`tests/worker.test.ts` with real SQLite D1 & KV mocks) and documented deployment/architecture in `docs/CLOUDFLARE_ARCHITECTURE.md` and `docs/CLOUDFLARE_DEPLOYMENT.md`.

### Phase 6: Future Enhancements — **PROPOSED**
- Add Playwright browser E2E checkout/return coverage and optional R2 receipt PDF archiving.
- Live Cloudflare deployment (creating D1/KV resources, uploading `wrangler secret put` secrets, and connecting Cloudflare Pages).

---

## 4. Verification Checklist

- [x] `npm install` completes cleanly with zero `ERESOLVE`/peer conflicts and a single hoisted `esbuild@0.28.2`.
- [x] `npm run typecheck` (`tsc --noEmit` across root, `frontend`, `backend`, `database`, and `backend/tsconfig.worker.json`) and `npm run lint` pass cleanly.
- [x] `npm run test` (`npm run test:worker`) passes all 5 end-to-end Worker test suites against real SQLite D1 migrations and KV mocks.
- [x] `npm run build` (`vite build`) produces `dist/` cleanly with `_headers`, `robots.txt`, `sitemap.xml`, and assets copied (no `_redirects` loop rule; Netlify routing configured via `netlify.toml`).
- [x] Express + SQLite smoke test verified health, CORS (`:5173`), admin setup/login, sales rep, product CRUD, billing stock deduction, sales history, return stock restoration, and dashboard/reports/settings.
- [x] Read-only SQLite-to-D1 export/import round-trip verified against `./data/store.db` (all 15 table row counts matched).
- [x] Updated all documentation (`README.md`, `.env.example`, `DATABASE.md`, `API_DOCUMENTATION.md`, `DEPLOYMENT.md`, `ENV_KEY_SETUP.md`, `PROJECT_STARTUP_GUIDE.md`, `NODE_UPGRADE_GUIDE.md`, `NVM_WINDOWS_SETUP.md`, `DEPENDENCY_COMPATIBILITY_REPORT.md`, `SQLITE_WINDOWS_FIX.md`, `ENVIRONMENT_SETUP.md`, and `docs/*.md`) to match the current codebase.
