# ThreadLine Retail POS

**Clothing Store Billing, Return Sale, Inventory & Analytics Web Application**  
**Version:** `1.2.0` · **Designed & Developed by:** Parasuraman

ThreadLine Retail POS is a full-stack point-of-sale (POS) and retail operations suite built specifically for clothing and apparel stores. It is organized into three cleanly separated architectural layers — **Frontend (`frontend/`)**, **Backend (`backend/`)**, and **Database (`database/`)** — backed by shared TypeScript domain contracts (`shared/`).

---

## Documentation Suite

| Document | File | Summary |
| :--- | :--- | :--- |
| **Database Guide** | [`DATABASE.md`](./DATABASE.md) | SQLite (`better-sqlite3`) connection, WAL pragmas, all 15 tables, automatic migrations, VS Code inspection, CRUD SQL, and backups. |
| **REST API Reference** | [`API_DOCUMENTATION.md`](./API_DOCUMENTATION.md) | Complete `/api/*` endpoint catalog, Bearer + temporary API key auth, RBAC guards, idempotency keys, and rate limits. |
| **Deployment Guide** | [`DEPLOYMENT.md`](./DEPLOYMENT.md) | Production builds and step-by-step instructions for **Netlify**, **Vercel**, and **Cloudflare** (Pages + Tunnel), plus backend/SQLite persistence compatibility. |
| **Environment & Keys Setup** | [`ENV_KEY_SETUP.md`](./ENV_KEY_SETUP.md) | Where to generate/set keys, which `.env` file to edit, and Frontend/Backend/Database variable references. |
| **Cloudflare Architecture** | [`docs/CLOUDFLARE_ARCHITECTURE.md`](./docs/CLOUDFLARE_ARCHITECTURE.md) | Cloudflare Workers, D1 atomic `batch()` writes, KV caching, multi-tier rate limiting, security, and print-bridge design. |
| **Cloudflare Deployment** | [`docs/CLOUDFLARE_DEPLOYMENT.md`](./docs/CLOUDFLARE_DEPLOYMENT.md) | Step-by-step Wrangler setup, D1 migrations, read-only SQLite export/import, `scrypt`→`PBKDF2` cutover, Pages, WAF, CI/CD, and backups. |
| **Product Requirements** | [`docs/product-requirements-document.md`](./docs/product-requirements-document.md) | Product vision, personas, RBAC permissions, and acceptance criteria. |
| **Technical Requirements** | [`docs/technical-requirements-document.md`](./docs/technical-requirements-document.md) | Runtime dependencies, security controls, and browser compatibility. |
| **Application Flow & UX** | [`docs/app-flow.md`](./docs/app-flow.md) / [`docs/ui-ux-design-guidelines.md`](./docs/ui-ux-design-guidelines.md) | Navigation flows, theme system, compact desktop grid, and thermal print styling. |
| **Backend Schema & ERD** | [`docs/backend-schema.md`](./docs/backend-schema.md) | Detailed Express API architecture, ERD diagram, and transaction flows. |
| **Implementation Plan** | [`docs/implementation-plan.md`](./docs/implementation-plan.md) | Layered repository structure, delivered engineering phases, and verification checklist. |
| **Project Startup Guide** | [`PROJECT_STARTUP_GUIDE.md`](./PROJECT_STARTUP_GUIDE.md) | Windows 11 + VS Code PowerShell quick start for unified, split, and production modes. |
| **Node.js Upgrade Guide** | [`NODE_UPGRADE_GUIDE.md`](./NODE_UPGRADE_GUIDE.md) | Official Node.js 26 Active LTS target, `engines.node >=22.12.0` rationale, upgrade & rollback steps. |
| **NVM for Windows Setup** | [`NVM_WINDOWS_SETUP.md`](./NVM_WINDOWS_SETUP.md) | Installing `nvm-windows` v2.x, configuring `NVM_HOME`/`NVM_SYMLINK`/`PATH`, and `.nvmrc` behavior. |
| **Dependency Compatibility** | [`DEPENDENCY_COMPATIBILITY_REPORT.md`](./DEPENDENCY_COMPATIBILITY_REPORT.md) | Full monorepo dependency audit matrix, intentional major holds, and verification results. |
| **SQLite & Windows EPERM Fix** | [`SQLITE_WINDOWS_FIX.md`](./SQLITE_WINDOWS_FIX.md) | `better-sqlite3@13.2.0` prebuilt binaries, safe `EPERM` cleanup, DB backup, and fallback build tools. |
| **Environment Setup** | [`ENVIRONMENT_SETUP.md`](./ENVIRONMENT_SETUP.md) | Safe `.env` creation, variable loading order, reference table, and secret protection rules. |

---

## Technology Stack

- **Frontend (`frontend/`):** React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons (`lucide-react`), Vite 8
- **Backend (`backend/`):** Node.js (`engines.node >=22.12.0`; recommended **Node.js 26 Active LTS *Lithium*** pinned in `.nvmrc`/`.node-version`), Express 4 (executed via `tsx` + `cross-env`, supporting `--port`, `--host`, `--standalone`, and `--production` CLI flags, attaching Vite 8 HMR WebSockets via `ws: { server: httpServer }`, and serving a WebSocket-free `/@vite/client` stub when `DISABLE_HMR=true`), plus Cloudflare Workers runtime (`backend/worker.ts` + `backend/src/`), HMAC-SHA256 stateless Bearer tokens, `crypto.scrypt` (Express) / Web Crypto `PBKDF2-SHA256` (Workers), short-lived temporary API keys (`X-API-Key`), rate limiting, caching, and origin-validated CORS
- **Database (`database/`):** SQLite 3 (`better-sqlite3`, WAL mode) for local/self-hosted + versioned Cloudflare D1 SQL migrations, rollback scripts, seeds, and read-only SQLite-to-D1 exporter
- **Shared Contracts (`shared/`):** Pure TypeScript domain types (`types.ts`), RBAC permission defaults (`permissions.ts`), store defaults (`settingsDefaults.ts`), ESC/POS & label builders (`escpos.ts`), and local-timezone date helpers (`dateUtils.ts`)

---

## Core Modules & Capabilities

- **Authentication & First-Run Bootstrap** — Split-screen login with one-time administrator setup (`/api/auth/setup-admin`) and optional 12-item garment starter catalog seeding.
- **Main Dashboard** — Live store KPIs, interconnected working dates, and permission-gated command cards.
- **POS Billing (6 Concurrent Cart Tabs `1–6`)** — Smart product & customer search, offer-rate pricing, CGST/SGST tax breakdown, `Cash` / `UPI` / `Card` checkout with change calculation, per-bill sales representative authorization modal, idempotency protection, atomic stock deduction, and direct `80mm`/`58mm` thermal receipt printing.
- **Return Sale & Cash Refund Management** — Search previously sold items by barcode/product ID/name, validate remaining returnable quantities against original bills, choose **Scenario A** (adjust original bill net sales) or **Scenario B** (separate return bill), process direct **Cash Refunds**, restore inventory automatically, and print Return Bills.
- **Inventory & Categories Management** — Full CRUD for apparel SKUs (`PRD-###` + Code 128B barcodes, size, colour, GST slabs, offer pricing, stock thresholds), low-stock quick filters, and direct jump to Barcode Studio.
- **Supplier Invoice Entry & GRN Tracking** — Record purchase invoices with automatic GRN generation (`GRN-YYYYMMDD-NNNN`), optional stock/cost updates, payment settlement, editing, and deletion.
- **Sales History & Customers** — Interconnected `DD/MM/YYYY` date filtering, linked Original Bill ↔ Return Bill inspection, receipt reprinting, customer & payment updates, and bill deletion with automatic stock restoration.
- **Users & Sales Representatives Management** — Granular page + action RBAC permissions for system users alongside billing-only sales representative accounts (`REP-###`).
- **Reports & Analytics** — Overview live store valuation & payables cards, **Accounts Report** (persistent opening balance, expenses & cash denomination calculator stored in `daily_accounts`), **Daily Report Files** (descending history, view/PDF/edit current & previous date), **Sales Report** (month-scoped exact daily Cash/UPI/Card/Expenses breakdown & PDF), **Sales Rep Performance & Incentives**, and **Monthly Business Performance**.
- **Barcode Label Studio & Store Settings** — Custom Code 128B sticker sheets, store branding, live USB/LAN/Wi-Fi/Bluetooth/OS spooler printer discovery, direct ESC/POS & TSPL/ZPL printing, print queue with retry, themes/fonts, live receipt designer, and customizable keyboard shortcuts.

---

## Repository Structure

```text
/
├── .env.example                 # Root environment variable template
├── .gitignore                   # Single root ignore file (preserves data/store.db)
├── .node-version                # Recommended Node.js version (26 Active LTS)
├── .nvmrc                       # NVM version pin (26 Active LTS; run `nvm use 26` on Windows)
├── netlify.toml                 # Netlify build, SEO headers (/robots.txt, /sitemap.xml) & SPA routing
├── DATABASE.md                  # SQLite schema, migrations, CLI, VS Code viewer & backup guide
├── API_DOCUMENTATION.md         # Complete /api/* REST reference
├── DEPLOYMENT.md                # Netlify, Vercel & Cloudflare deployment guides
├── ENV_KEY_SETUP.md             # Keys, secrets & environment setup guide
├── PROJECT_STARTUP_GUIDE.md     # Windows 11 + VS Code PowerShell startup guide
├── NODE_UPGRADE_GUIDE.md        # Node.js LTS upgrade & rollback guide
├── NVM_WINDOWS_SETUP.md         # NVM for Windows v2.x & PATH setup guide
├── DEPENDENCY_COMPATIBILITY_REPORT.md # Full dependency audit & compatibility matrix
├── SQLITE_WINDOWS_FIX.md        # better-sqlite3, EPERM cleanup & DB backup guide
├── ENVIRONMENT_SETUP.md         # Concise .env setup & variable reference
├── package.json                 # Root npm workspaces manifest (frontend, backend, database)
├── package-lock.json            # npm lockfile (Windows 11 / CI reproducible installs)
├── bun.lock                     # Bun lockfile (used by Cloudflare Workers Builds / Bun environments)
├── tsconfig.json                # Root TypeScript config (excludes Worker files checked via cf:typecheck)
├── vite.config.ts               # Root Vite 8 build config (frontend/ -> dist/, SEO URL sync)
├── cloudflare/                  # Worker Wrangler config (`wrangler.toml`) & WAF/rate-limit templates
├── data/store.db                # Live SQLite database (WAL mode, 15 app tables — preserved)
├── docs/                        # Product, technical, UX, flow, schema, roadmap & Cloudflare docs
├── shared/                      # Shared TypeScript contracts, permissions, defaults & ESC/POS
├── database/                    # Database workspace (config, schema, migrations, rollbacks, seeds, scripts, cli.ts)
├── backend/                     # Express 4 server + Cloudflare Worker API (`worker.ts`, `src/`)
├── frontend/                    # React 19 SPA (`wrangler.jsonc`, `public/{_headers,robots.txt,sitemap.xml}`, `src/`)
└── tests/                       # Automated Worker API test suite (D1/KV SQLite mocks)
```

---

## Quick Start in VS Code

### 1. Prerequisites
- **Node.js `>=22.12.0`** in `package.json` `engines` — recommended runtime is **Node.js `26` Active LTS (*Lithium*)** (pinned via `.node-version` and `.nvmrc`; `better-sqlite3@13.2.0` ships prebuilt binaries for Node 22/24/26) and **npm `>=10.0.0`**
- **VS Code** (recommended extensions: *ESLint*, *Tailwind CSS IntelliSense*, *SQLite Viewer*)

### 2. Install & Configure
Open the project folder in VS Code and launch the integrated terminal (`Ctrl + `` ` ``):

```bash
# 1. Install all dependencies
npm install

# 2. Create your root .env file from the template
cp .env.example .env
```

*(On Windows PowerShell: `Copy-Item .env.example .env`)*

### 3. Run Locally (Unified Single-Port OR Independent Split-Port)

#### Option A — Unified Full-Stack Server (Recommended for local POS & AI Studio)
Runs **both** the Express REST API (`/api/*`) and the Vite React frontend on **`http://localhost:3000`**:

```bash
npm run dev
```

- **App & Frontend URL:** `http://localhost:3000`
- **Backend API Base URL:** `http://localhost:3000/api`
- **Health Check URL:** `http://localhost:3000/api/health`

#### Option B — Independent Frontend & Backend Servers
Because npm `workspaces` hoist all dependencies cleanly from root, both commands work seamlessly on Windows PowerShell, CMD, macOS, and Linux (using `cross-env` for `STANDALONE_BACKEND=true`):

```bash
# Terminal 1: Standalone Express + SQLite Backend (http://localhost:3000)
cd backend && npm install && npm run dev

# Terminal 2: Standalone Vite + React Frontend (http://localhost:5173, proxies /api -> :3000)
cd frontend && npm install && npm run dev
```

*(You can also launch them from the repo root using `npm run dev:backend` and `npm run dev:frontend`, or run database checks via `npm run db:health`, `npm run db:status`, and `npm run db:migrate`.)*

### 4. Available NPM Scripts (`package.json`)

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts `tsx backend/server.ts` (Express `/api/*` + Vite 8 middleware on `PORT`, default `3000`, sharing the HTTP server for HMR WebSockets when `DISABLE_HMR` is not `true`). |
| `npm run dev:backend` | Starts the standalone Express + SQLite API (`cross-env STANDALONE_BACKEND=true tsx server.ts`) on `http://localhost:3000`. |
| `npm run dev:frontend` | Starts the standalone Vite dev server on `http://localhost:5173` (proxies `/api` → `:3000`). |
| `npm run build` | Builds the production React SPA bundle into `dist/`. |
| `npm run build:frontend` | Builds the standalone frontend workspace into `frontend/dist/`. |
| `npm run start` | Starts `cross-env NODE_ENV=production tsx backend/server.ts` to serve static `dist/` + `/api/*`. |
| `npm run preview` | Previews the built `dist/` bundle via Vite (frontend static only, no `/api`). |
| `npm run lint` | Runs `tsc --noEmit` across `frontend`, `backend`, `database`, `shared`, and `vite.config.ts`. |
| `npm run typecheck` | Runs `tsc --noEmit` across all 5 configs (root, `frontend`, `backend`, `database`, and Worker). |
| `npm run test` | Runs the automated test suite (`npm run test:worker` -> `tests/worker.test.ts`). |
| `npm run db:health` | Runs `database/cli.ts health` against `./data/store.db`. |
| `npm run db:status` | Prints SQLite journal mode, foreign-key status, and row counts for all 15 app tables. |
| `npm run db:migrate` | Runs idempotent SQLite schema migrations. |
| `npm run cf:typecheck` | Typechecks the isolated Cloudflare Worker backend (`backend/tsconfig.worker.json`, Web Standards only). |
| `npm run cf:export-d1` | Exports `./data/store.db` read-only into `database/exports/d1-data-import.sql` for D1 import. |
| `npm run test:worker` | Runs the automated Cloudflare Worker API test suite against real SQLite D1 migrations and KV mocks. |
| `npm run clean` | Cross-platform cleanup removing `dist/` and `server.js` via Node `fs.rmSync` (never touches `data/` or `.env`). |

> See [`PROJECT_STARTUP_GUIDE.md`](./PROJECT_STARTUP_GUIDE.md), [`ENV_KEY_SETUP.md`](./ENV_KEY_SETUP.md), [`DATABASE.md`](./DATABASE.md), [`API_DOCUMENTATION.md`](./API_DOCUMENTATION.md), and [`DEPLOYMENT.md`](./DEPLOYMENT.md) for complete setup, database operations, API specs, SEO/Netlify hosting, and cloud deployment steps.
