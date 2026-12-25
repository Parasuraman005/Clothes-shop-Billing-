# Technical Requirements Document (TRD)

**Application:** ThreadLine Retail POS — Clothing Store Billing & Inventory Management Web Application  
**Version:** `1.2.0`  
**Author Credit:** Developed and Designed by Parasuraman

---

## 1. Project Technical Overview

ThreadLine Retail POS is a three-layer full-stack TypeScript single-page web application (SPA) built for clothing retail operations:
- **Frontend (`frontend/`):** React 19 + Tailwind CSS v4 + Vite 8 SPA.
- **Backend (`backend/`):** Modular Express 4 REST API running on Node.js via `tsx` (mounting Vite middleware in development and serving `dist/` in production), plus a parallel **Cloudflare Workers** Web-Standards backend (`backend/worker.ts` + `backend/src/`).
- **Database (`database/`):** Embedded relational SQLite 3 database (`./data/store.db` or `DB_PATH`) accessed synchronously via `better-sqlite3` with WAL journaling, foreign key enforcement, and ACID `db.transaction(...)` blocks — plus versioned **Cloudflare D1** SQL migrations (`database/migrations/`), rollback scripts, seeds, and a read-only SQLite-to-D1 exporter (`database/scripts/export-to-d1.ts`).
- **Shared (`shared/`):** Pure TypeScript domain models, RBAC permission defaults, store/printer/shortcut defaults, ESC/POS & label command generators, and local date utilities.

---

## 2. Technology Stack (`package.json`)

### 2.1 Production Dependencies

| Layer | Package | Version | Purpose in Application |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | `react`, `react-dom` | `^19.3.1` | Component-driven SPA rendering (`frontend/src/main.tsx`) |
| **Styling** | `tailwindcss`, `@tailwindcss/vite` | `^4.3.5` | Utility-first styling, CSS theme variables, and `@media print` receipt/barcode stylesheets |
| **Iconography** | `lucide-react` | `^0.546.0` | UI icons across navigation, POS, tables, reports, and modals |
| **Bundler** | `vite`, `@vitejs/plugin-react` | `^8.4.6` / `^6.4.0` | ES module bundling (`root: frontend/`, `outDir: dist/`), dev middleware, asset & SEO build hooks |
| **Backend Server** | `express` | `^4.22.3` | Modular REST API (`/api/*`), security headers, CORS, rate limiting, and static/Vite serving |
| **Database Engine** | `better-sqlite3` | `^13.2.0` | Synchronous, ACID-compliant embedded SQLite driver |
| **Environment** | `dotenv` | `^18.0.10` | Loads root `/.env` into `process.env` at server startup |

### 2.2 Development Dependencies

| Package | Version | Purpose |
| :--- | :--- | :--- |
| `typescript` | `^7.1.2` | Static type checking (`npm run lint`, `npm run typecheck`) |
| `tsx` | `^4.23.16` | Direct TypeScript execution for `backend/server.ts` (`npm run dev`, `npm run start`); manages compatible `esbuild` (`~0.28.0`) automatically for both `tsx` and Vite 8 |
| `cross-env` | `^10.1.0` | Cross-platform env-var assignment (`STANDALONE_BACKEND=true`, `NODE_ENV=production`) on Windows PowerShell/CMD, macOS, and Linux |
| `@types/node`, `@types/express`, `@types/react`, `@types/react-dom`, `@types/better-sqlite3` | Current | TypeScript definitions across all layers |

> **Runtime requirement (`package.json` `engines`, `.node-version`, `.nvmrc`):** `engines.node` is `>=22.12.0` (matching the real floor of `better-sqlite3@13.2.0` and `vite@8.4.6`), while `.node-version` and `.nvmrc` pin **`26.15.1`** (latest Active LTS *Lithium* patch, Dec 17, 2026) with `npm >=10.0.0`. npm `workspaces` (`["frontend", "backend", "database"]`) hoist dependencies cleanly from root.

---

## 3. Configuration Files & NPM Scripts

- **`tsconfig.json`:** Covers `frontend`, `backend`, `database`, `shared`, and `vite.config.ts` (`ES2022`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, `noEmit: true`), excluding `dist`, `backend/worker.ts`, and `backend/src` (typechecked separately via `npm run cf:typecheck`).
- **`vite.config.ts`:** Resolves paths via `fileURLToPath(import.meta.url)` (Vite 8 native `configLoader` compatible), sets `root: frontend/`, `envDir: <root>`, `build.outDir: dist/`, copies `frontend/src/assets` into `dist/src/assets`, reads `SITE_URL` from `.env`/shell env (or Netlify production `URL`) to sync `dist/robots.txt` & `dist/sitemap.xml`, and honors `DISABLE_HMR`.
- **`backend/server.ts`:** Creates `http.createServer(app)` before mounting Vite 8 in middleware mode and passes `ws: { server: httpServer }` (or `hmr: false, ws: false` plus a WebSocket-free `/@vite/client` stub when `DISABLE_HMR=true`), preventing Vite from opening a separate unreachable port `24678`.
- **NPM Scripts (`package.json`):**
  - `npm run dev` — Starts `tsx backend/server.ts` (Express `/api/*` + Vite 8 middleware on `PORT`, default `3000`).
  - `npm run dev:backend` — Runs `backend` workspace standalone (`cross-env STANDALONE_BACKEND=true tsx server.ts`).
  - `npm run dev:frontend` — Runs `frontend` workspace Vite dev server on `http://localhost:5173` (proxies `/api` → `:3000`).
  - `npm run start` — Starts `cross-env NODE_ENV=production tsx backend/server.ts`, serving static `dist/` + `/api/*`.
  - `npm run build` / `npm run build:frontend` — Builds production SPA into `dist/` (root) or `frontend/dist/` (workspace).
  - `npm run preview` — Serves `dist/` statically via Vite (frontend only).
  - `npm run lint` — Runs root `tsc --noEmit` across the Node/React/SQLite stack.
  - `npm run typecheck` — Runs `tsc --noEmit` across all 5 configs (root, `frontend`, `backend`, `database`, and Worker).
  - `npm run test` — Runs the automated test suite (`npm run test:worker`).
  - `npm run db:health` / `npm run db:status` / `npm run db:migrate` — Runs database CLI checks against `./data/store.db`.
  - `npm run cf:typecheck` — Strictly typechecks `backend/worker.ts`, `backend/src/**/*.ts`, and `shared/**/*.ts` via `backend/tsconfig.worker.json` (Web Standards only, zero Node types).
  - `npm run cf:export-d1` — Exports `./data/store.db` read-only into `database/exports/d1-data-import.sql` for D1 import.
  - `npm run test:worker` — Runs the automated `node:test` Worker API test suite (`tests/worker.test.ts`) against real SQLite D1 migrations and KV mocks.
  - `npm run clean` — Cross-platform removal of `dist/` and `server.js` via Node `fs.rmSync`.

---

## 4. Technical Architecture Overview

```mermaid
flowchart LR
    subgraph Browser["Client Browser (React 19 SPA - frontend/)"]
        UI["Pages & Components\n(Billing 6 Tabs, Returns, Inventory, Reports, Settings)"]
        State["In-Memory Session State\n(Bearer Token + Temp API Key)"]
        Print["Print Engine & Queue\n(ESC/POS, TSPL/ZPL, WebUSB/Serial/BLE, @media print)"]
        UI <--> State
        UI --> Print
    end

    subgraph Server["Node.js + Express Server (backend/server.ts :3000)"]
        ViteMW["Vite Middleware (Dev)\n/ Static dist/ (Prod)"]
        SecMW["Security, CORS & Rate Limits\n(securityMiddleware / rateLimitMiddleware)"]
        AuthMW["Auth & RBAC Guards\n(authMiddleware.ts)"]
        API["Modular Controllers & Cache\n(/api/*)"]
        SecMW --> AuthMW --> API
    end

    subgraph Storage["Database Layer (database/)"]
        DBLayer["Schema, Migrations & ACID Queries\n(database/index.ts)"]
        SQLite[("SQLite DB\ndata/store.db\n(15 Tables · WAL Mode · FK ON)")]
        DBLayer <--> SQLite
    end

    UI -- "HTTPS / HTTP JSON\nBearer + X-API-Key + X-Idempotency-Key" --> SecMW
    Browser -- "Initial Load / Assets" --> ViteMW
    API --> DBLayer
```

### Key Architectural Characteristics
1. **Single-Origin Full-Stack Runtime (with Optional Split Origin):** Serves both `frontend/` and `/api/*` on `PORT` (`3000`) by default, while supporting split frontend deployments (Netlify / Vercel / Cloudflare Pages) via `VITE_API_BASE_URL` + `ALLOWED_ORIGINS`.
2. **Synchronous Transactional Consistency:** Multi-step mutations (POS checkout, Return/Refund processing, Invoice GRN creation, Bill deletion) execute inside atomic `db.transaction(...)` blocks with partial unique `idempotency_key` indexes.
3. **Offline-First Hardware Printing (`backend/services/printerService.ts`, `shared/escpos.ts`):** Supports OS print spoolers (CUPS `lpstat`/`lp`, Windows `Get-Printer`/`Out-Printer`, `/dev/usb/lp*`), raw LAN TCP (`9100`/`515`/`631`), browser WebUSB/WebSerial/Web Bluetooth, and `@media print` thermal/barcode sheet printing.

---

## 5. Environment Variables Reference

Read from root `/.env` (`/.env.example`):

| Variable | Layer | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | Backend | `development` | Set to `production` to serve built `dist/` files instead of Vite dev middleware |
| `PORT` | Backend | `3000` | HTTP server port (`0.0.0.0:PORT`) |
| `APP_URL` | Backend | `http://localhost:3000` | Public server/app URL included in CORS allowlist |
| `SITE_URL` | Build (`vite.config.ts`) | *(blank)* | Public frontend URL synced into `dist/robots.txt` and `dist/sitemap.xml` |
| `ALLOWED_ORIGINS` | Backend | *(blank)* | Comma-separated extra CORS origins (e.g., Netlify/Vercel/Cloudflare frontend URLs) |
| `SESSION_SECRET` | Backend | *(random on boot)* | Persistent HMAC-SHA256 signing secret (`>= 16` chars, keep private) |
| `ADMIN_PASSCODE` | Backend | *(blank)* | Optional break-glass passcode for `admin`; leave blank for first-run setup UI |
| `TEMP_API_KEY_TTL_MINUTES` | Backend | `15` | Lifetime of auto-rotated temporary `tl_tmp_...` API keys (`1`–`120` min) |
| `RATE_LIMIT_API_MAX` | Backend | `300` | Max `/api/*` requests per minute per IP |
| `RATE_LIMIT_WRITE_MAX` | Backend | `120` | Max write (`POST`/`PUT`/`PATCH`/`DELETE`) requests per minute per IP |
| `RATE_LIMIT_AUTH_MAX` | Backend | `25` | Max login/setup requests per 15 minutes per IP |
| `DB_PATH` | Database | `./data/store.db` | SQLite file path |
| `VITE_API_BASE_URL` | Frontend | *(blank)* | External backend base URL when frontend is hosted separately (no trailing `/`) |
| `DISABLE_HMR` | Vite Dev | *(unset)* | Disables Vite HMR & file watching when `'true'` |
| `GEMINI_API_KEY` | Backend | *(blank)* | Reserved for optional server-side Gemini API calls |

---

## 6. Security Controls

1. **Salted Password Hashing:** Express uses `crypto.scryptSync` (`16-byte` salt + `64-byte` hash) with `crypto.timingSafeEqual` (`backend/services/authService.ts`); Cloudflare Workers uses Web Crypto `PBKDF2-SHA256` (`100,000` iterations, constant-time compare) in `backend/src/utils/crypto.ts`, failing closed on legacy `scrypt` hashes until reset.
2. **In-Memory Session Tokens & Rotating Temporary API Keys:** Bearer tokens (`12h` TTL) and temporary `tl_tmp_...` keys (stored only as SHA-256 hashes in `temp_api_keys`) live strictly in React memory (`frontend/src/App.tsx`, `frontend/src/services/httpClient.ts`), never in `localStorage`/`sessionStorage`. The HTTP client enforces a `20s` `AbortController` timeout and preserves `Retry-After` seconds on `429` errors.
3. **RBAC + Per-Transaction Authorization:** Protected endpoints validate `requireAuth` + `requirePermission`/`requireAnyPermission`, while POS checkout, returns, and supplier invoices additionally verify an active sales representative's password inside the transaction.
4. **SQL Injection & XSS Protection:** Parameterized `?` prepared statements throughout `database/queries/*` and `backend/src/services/d1*.ts`; React JSX escaping and explicit `escapeHtml()` sanitization in printable HTML report templates.
5. **Security Headers, Rate Limiting & Strict CORS:** Enforced in both `securityMiddleware.ts`/`rateLimitMiddleware.ts` (Express) and `backend/src/middleware/security.ts`/`rateLimit.ts` (Workers: 5-tier KV/native limits, temp violation blocks, trusted `CF-Connecting-IP`, D1 `rate_limit_violations` audit, and WAF rule templates in `cloudflare/deployment/waf-rate-limit-rules.json`) with no wildcard `*` origins.
