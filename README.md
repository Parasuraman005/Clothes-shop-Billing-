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
| **Product Requirements** | [`docs/product-requirements-document.md`](./docs/product-requirements-document.md) | Product vision, personas, RBAC permissions, and acceptance criteria. |
| **Technical Requirements** | [`docs/technical-requirements-document.md`](./docs/technical-requirements-document.md) | Runtime dependencies, security controls, and browser compatibility. |
| **Application Flow & UX** | [`docs/app-flow.md`](./docs/app-flow.md) / [`docs/ui-ux-design-guidelines.md`](./docs/ui-ux-design-guidelines.md) | Navigation flows, theme system, compact desktop grid, and thermal print styling. |
| **Backend Schema & ERD** | [`docs/backend-schema.md`](./docs/backend-schema.md) | Detailed Express API architecture, ERD diagram, and transaction flows. |
| **Implementation Plan** | [`docs/implementation-plan.md`](./docs/implementation-plan.md) | Layered repository structure, delivered engineering phases, and verification checklist. |

---

## Technology Stack

- **Frontend (`frontend/`):** React 19, TypeScript, Tailwind CSS v4 (`@tailwindcss/vite`), Lucide Icons (`lucide-react`), Vite 8
- **Backend (`backend/`):** Node.js 20+, Express 4 (executed via `tsx`), HMAC-SHA256 stateless Bearer tokens, `crypto.scrypt` password hashing, short-lived temporary API keys (`X-API-Key`), sliding-window rate limiter, bounded TTL cache, origin-validated CORS
- **Database (`database/`):** SQLite 3 (`better-sqlite3`) with `WAL` mode, `foreign_keys = ON`, `busy_timeout = 5000`, `synchronous = NORMAL`, 16 MB page cache, B-tree indexes, and idempotent transactions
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
├── DATABASE.md                  # SQLite schema, migrations, VS Code viewer & backup guide
├── API_DOCUMENTATION.md         # Complete /api/* REST reference
├── DEPLOYMENT.md                # Netlify, Vercel & Cloudflare deployment guides
├── ENV_KEY_SETUP.md             # Keys, secrets & environment setup guide
├── package.json                 # Scripts (dev, start, build, preview, lint, clean)
├── tsconfig.json                # TypeScript config across all 4 workspace folders
├── vite.config.ts               # Vite bundler targeting frontend/ -> dist/
├── data/store.db                # Live SQLite database (WAL mode, 15 tables)
├── docs/                        # Product, technical, UX, flow, schema & roadmap docs
├── shared/                      # Shared TypeScript contracts, permissions, defaults & ESC/POS
├── database/                    # SQLite connection, schema, migrations, seeds & ACID queries
├── backend/                     # Express 4 server, config, middleware, services, controllers & routes
└── frontend/                    # React 19 SPA, Tailwind v4, API client, components & pages
```

---

## Quick Start in VS Code

### 1. Prerequisites
- **Node.js** v20+ (v22+ recommended) and **npm**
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

### 3. Run Locally
This project serves **both** the Express REST API (`/api/*`) and the Vite React frontend from **one command** on **`http://localhost:3000`** (`backend/server.ts` mounts Vite middleware in development mode):

```bash
npm run dev
```

- **App & Frontend URL:** `http://localhost:3000`
- **Backend API Base URL:** `http://localhost:3000/api`
- **Health Check URL:** `http://localhost:3000/api/health`

### 4. Available NPM Scripts (`package.json`)

| Command | Action |
| :--- | :--- |
| `npm run dev` | Starts `tsx backend/server.ts` (Express API + Vite dev middleware on `PORT`, default `3000`). |
| `npm run build` | Builds the production React SPA bundle into `dist/`. |
| `npm run start` | Starts `tsx backend/server.ts`; with `NODE_ENV=production`, serves static `dist/` + `/api/*`. |
| `npm run preview` | Previews the built `dist/` bundle via Vite (frontend static only, no `/api`). |
| `npm run lint` | Runs `tsc --noEmit` static TypeScript typechecking across `frontend`, `backend`, `database`, and `shared`. |
| `npm run clean` | Removes `dist/` and `server.js`. |

> See [`ENV_KEY_SETUP.md`](./ENV_KEY_SETUP.md), [`DATABASE.md`](./DATABASE.md), [`API_DOCUMENTATION.md`](./API_DOCUMENTATION.md), and [`DEPLOYMENT.md`](./DEPLOYMENT.md) for complete setup, database operations, API specs, and cloud deployment steps.
