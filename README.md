# ThreadLine Retail POS

**Clothing Store Billing & Inventory Management Web Application**  
**Version:** `1.1.0` · **Designed & Developed by:** Parasuraman

ThreadLine Retail POS is a full-stack point-of-sale (POS) and retail operations suite built specifically for clothing and apparel stores. It is organized into three cleanly separated architectural layers — **Frontend (`frontend/`)**, **Backend (`backend/`)**, and **Database (`database/`)** — backed by shared TypeScript domain contracts (`shared/`).

---

## Documentation Suite

Complete architectural, product, design, database, and engineering specifications live in the [`/docs`](./docs) directory:

| Document | File | Summary |
| :--- | :--- | :--- |
| **Product Requirements Document** | [`docs/product-requirements-document.md`](./docs/product-requirements-document.md) | Product vision, user personas, granular RBAC permissions, and acceptance criteria across all modules. |
| **Technical Requirements Document** | [`docs/technical-requirements-document.md`](./docs/technical-requirements-document.md) | Tech stack, runtime dependencies, environment variables, security controls, and browser compatibility. |
| **Application Flow & Navigation** | [`docs/app-flow.md`](./docs/app-flow.md) | End-to-end user journeys, Mermaid flowcharts, first-run admin setup, SPA navigation, and role gating. |
| **UI/UX Design Guidelines** | [`docs/ui-ux-design-guidelines.md`](./docs/ui-ux-design-guidelines.md) | *Modern Retail POS* theme system, `Inter` & `JetBrains Mono` typography, compact desktop grid, and thermal print styling. |
| **Backend Architecture & Schema** | [`docs/backend-schema.md`](./docs/backend-schema.md) | Modular Express API architecture, normalized SQLite ERD, indexes, ACID transactions, rate limits, caching, and CRUD reference. |
| **Implementation Plan & Roadmap** | [`docs/implementation-plan.md`](./docs/implementation-plan.md) | Local setup prerequisites, engineering phases, verification checklist, and future roadmap. |
| **Environment & Keys Setup** | [`ENV_KEY_SETUP.md`](./ENV_KEY_SETUP.md) | Where to get/generate keys, which `.env` file to edit, and configuration for Frontend, Backend, and Database layers. |

---

## Technology Stack

- **Frontend (`frontend/`):** React 19, TypeScript, Tailwind CSS v4, Lucide Icons, Vite 8
- **Backend (`backend/`):** Node.js 22+, Express 4 (`tsx`), HMAC-SHA256 stateless Bearer tokens, `crypto.scrypt` password hashing, sliding-window rate limiter, bounded TTL cache, origin-validated CORS
- **Database (`database/`):** SQLite 3 (`better-sqlite3`) configured with `WAL` mode, `foreign_keys = ON`, `busy_timeout = 5000`, `synchronous = NORMAL`, 16 MB page cache, B-tree indexes, and idempotent transaction guards
- **Shared Contracts (`shared/`):** Pure TypeScript domain types (`types.ts`), role permission defaults (`permissions.ts`), store defaults (`settingsDefaults.ts`), and local-timezone date helpers (`dateUtils.ts`)

---

## Core Modules & Capabilities

- **Authentication & First-Run Bootstrap** — Split-screen login with one-time administrator setup (`setup-admin`) and optional 12-item garment starter catalog seeding.
- **Main Dashboard** — Live store KPIs, interconnected working dates, and permission-gated command cards.
- **POS Billing (5 Concurrent Cart Tabs)** — Smart product & customer search, offer-rate pricing, `Cash` / `UPI` / `Card` checkout, per-bill sales representative authorization, idempotency protection against duplicate bills, atomic stock deduction, and `80mm` / `58mm` thermal receipt print preview.
- **Inventory & Categories Management** — Full CRUD for apparel SKUs (`PRD-###` + Code 128B barcodes, size, colour, GST slabs, offer pricing, stock thresholds) and categories.
- **Supplier Invoice Entry & GRN Tracking** — Record purchase invoices with automatic GRN generation (`GRN-YYYYMMDD-NNNN`), GST verification, optional stock/cost updates, payment settlement, editing, and deletion.
- **Sales History & Customers** — Interconnected `DD/MM/YYYY` date filtering, receipt reprinting, customer & payment updates, and bill deletion with automatic stock restoration.
- **Users & Sales Representatives Management** — Granular page + action RBAC permissions for system users alongside billing-only sales representative accounts (`REP-###`).
- **Reports, Audit Logs & Barcode Studio** — SQL-aggregated date-range analytics, CSV export, filterable audit logs, and custom Code 128B sticker sheets.
- **Store Settings & Real-Time Printer Hardware Engine** — Profile branding & logo upload, live USB/LAN/Wi-Fi/Bluetooth/OS spooler printer discovery, direct ESC/POS (`80mm`/`58mm` + auto-cut) & TSPL/ZPL/ESC-POS barcode label printing, print queue with duplicate suppression & retry, global themes, live receipt designer, page layout options, and custom keyboard shortcuts.

---

## Layered Architecture & Folder Structure

```text
/
├── .env.example                 # Root environment variable template
├── metadata.json                # Application metadata & capabilities
├── package.json                 # Scripts (dev, start, build, lint) & dependencies
├── tsconfig.json                # Root TypeScript config covering all layers
├── vite.config.ts               # Vite bundler targeting frontend/ -> dist/
├── data/
│   └── store.db                 # Live SQLite database file (preserved across builds)
├── docs/                        # Project architecture & product specifications
├── shared/                      # Shared pure TypeScript contracts & utilities
│   ├── dateUtils.ts             # Local YYYY-MM-DD, DD/MM/YYYY & time formatting
│   ├── escpos.ts                # Pure TS ESC/POS receipts & TSPL/ZPL/ESC-POS label builders
│   ├── permissions.ts           # Role permission defaults & normalizers
│   ├── settingsDefaults.ts      # Default store profile, printer, receipt & shortcuts
│   └── types.ts                 # Shared domain interfaces across all layers
├── database/                    # Layer 3: Database connection, schema, migrations & queries
│   ├── .env.example
│   ├── index.ts                 # Database bootstrap, health/close & query exports
│   ├── config/
│   │   └── connection.ts        # better-sqlite3 connection (WAL, FK, busy_timeout, cache)
│   ├── schema/
│   │   └── schema.ts            # Normalized DDL tables with CHECK & FK constraints
│   ├── migrations/
│   │   └── migrations.ts        # Safe additive column migrations & B-tree indexes
│   ├── seeds/
│   │   └── seed.ts              # Default settings & optional starter catalog
│   └── queries/
│       ├── apiKeyQueries.ts     # SHA-256 hashed temporary API key store & revocation
│       ├── auditQueries.ts      # Immutable audit log writes & paginated queries
│       ├── billQueries.ts       # Batched bill reads, idempotent POS checkout & stock restore
│       ├── categoryQueries.ts   # Category CRUD with product category cascade & guard
│       ├── customerQueries.ts   # Customer CRUD, search & bill upsert
│       ├── invoiceQueries.ts    # Batched invoice reads, GRN generation & payment transactions
│       ├── productQueries.ts    # Transactional product CRUD & filtered/paginated queries
│       ├── reportQueries.ts     # SQL-aggregated dashboard KPIs & analytics
│       ├── salesRepQueries.ts   # Sales rep CRUD & billing password verification
│       ├── settingsQueries.ts   # Store settings sanitization, normalization & persistence
│       └── userQueries.ts       # User CRUD with last-active-admin safeguard
├── backend/                     # Layer 2: Express REST API, security, caching & controllers
│   ├── .env.example
│   ├── server.ts                # Express bootstrap, trust proxy, graceful WAL shutdown
│   ├── config/
│   │   └── env.ts               # Env config, CORS allowlist, rate limits & cache TTLs
│   ├── utils/
│   │   └── httpError.ts         # Typed HttpError, ID/date validators & pagination helper
│   ├── middleware/
│   │   ├── authMiddleware.ts    # Bearer token auth & granular RBAC permission guards
│   │   ├── errorMiddleware.ts   # JSON 404 fallback & sanitized centralized error handler
│   │   ├── rateLimitMiddleware.ts # Sliding-window rate limiters (auth, writes, API reads)
│   │   └── securityMiddleware.ts  # Origin-validated CORS & HTTP security headers
│   ├── services/
│   │   ├── apiKeyService.ts     # Runtime temporary API key issuance, rotation & revocation
│   │   ├── authService.ts       # scrypt hashing & HMAC-SHA256 token signing/verification
│   │   ├── cacheService.ts      # Bounded in-memory TTL cache with write invalidation
│   │   └── printerService.ts    # OS spooler (CUPS/Win32/USB) discovery, TCP 9100 & raw dispatch
│   ├── controllers/             # Request validation, service/cache orchestration & HTTP responses
│   └── routes/                  # Modular REST endpoints mounted under /api/* (incl. /api/printers)
└── frontend/                    # Layer 1: React 19 SPA, styles, assets & API client
    ├── .env.example
    ├── index.html               # HTML entry point & fonts
    └── src/
        ├── main.tsx             # React 19 root mount
        ├── App.tsx              # Auth session state, shared dates, shortcuts & SPA routing
        ├── index.css            # Tailwind v4 theme variables & thermal print styles
        ├── types.ts             # Frontend re-exports from shared/types.ts
        ├── lib/
        │   ├── api.ts           # Centralized typed REST client with idempotency keys
        │   ├── barcode.ts       # Code 128B SVG encoder
        │   ├── format.ts        # Currency & unified date format helpers
        │   ├── permissions.ts   # UI permission guards
        │   ├── printers.ts      # OS spooler, LAN TCP, WebUSB, WebSerial & WebBluetooth bridge
        │   ├── printQueue.tsx   # Live printer status monitor, print queue & retry context
        │   ├── shortcuts.ts     # Keyboard shortcut matcher & recorder
        │   └── themes.ts        # CSS custom property theme switcher
        ├── components/          # Reusable shell, confirmation modal & thermal receipt
        └── pages/               # Full retail POS & management pages
```

---

## Getting Started & Environment Setup

### Prerequisites
- **Node.js** v22+ (with `npm` or `bun`)

### 1. Environment Variables
Copy `.env.example` to `.env` (never commit `.env` or put secrets in `frontend/`):

```bash
cp .env.example .env
```

| Variable | Layer | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | Backend | `3000` | HTTP server listening port |
| `ADMIN_PASSCODE` | Backend | *(empty)* | Optional emergency override passcode for `admin`; leave blank for interactive first-run setup |
| `DB_PATH` | Database | `./data/store.db` | SQLite database file path |
| `ALLOWED_ORIGINS` | Backend | *(empty)* | Comma-separated extra CORS origins allowed alongside same-origin & `APP_URL` |
| `RATE_LIMIT_API_MAX` | Backend | `300` | Max general `/api/*` requests per minute per IP |
| `RATE_LIMIT_WRITE_MAX` | Backend | `120` | Max `POST`/`PUT`/`DELETE` requests per minute per IP |
| `RATE_LIMIT_AUTH_MAX` | Backend | `25` | Max login/bootstrap attempts per 15 minutes per IP |
| `TEMP_API_KEY_TTL_MINUTES` | Backend | `15` | Short-lived temporary API key lifetime in minutes (`1`–`120`) |
| `VITE_API_BASE_URL` | Frontend | *(empty)* | Leave blank for same-origin `/api/*` requests |

### 2. Development & Production Commands

```bash
# Install dependencies
npm install

# Development (Express API + Vite HMR-disabled middleware on port 3000)
npm run dev

# Static TypeScript typecheck across all layers
npm run lint

# Build production SPA bundle into dist/
npm run build

# Run production server (serves dist/ + /api/*)
NODE_ENV=production npm run start
```

---

## Security, Caching & Rate Limiting Summary

- **Authentication & Temporary API Keys:** `scrypt` per-user salted hashes (`16-byte salt : 64-byte hash`), HMAC-SHA256 Bearer tokens (`12h` expiry), and runtime-generated short-lived temporary API keys (`tl_tmp_...`, `15m` default TTL) stored strictly as SHA-256 hashes in SQLite (`temp_api_keys`), automatically rotated in JS memory (`X-API-Key`), and immediately revoked on logout or account deactivation.
- **RBAC Enforcement:** Every protected route validates `requireAuth` plus granular page and action permissions (`createBills`, `editBills`, `deleteBills`, `addProducts`, `editProducts`, `deleteProducts`, `addInvoices`, `editInvoices`, `deleteInvoices`, `addUsers`, `editUsers`, `deleteUsers`, `addSalesReps`, `editSalesReps`, `deleteSalesReps`, `modifySettings`, `applyDiscounts`, `exportReports`).
- **Idempotency & Transactions:** `POST /api/bills` and `POST /api/invoices` honor `X-Idempotency-Key` backed by partial unique SQLite indexes and execute all stock, customer, and ledger mutations inside atomic `db.transaction(...)` blocks.
- **Rate Limiting & CORS:** Sliding-window per-IP rate limiters emit `X-RateLimit-*` / `Retry-After` headers; CORS rejects unauthorized cross-origin API requests without using wildcard `*`.
- **Server-Side Caching:** Settings (`60s`), categories (`60s`), dashboard summary (`15s`), and date-range reports (`30s`) are cached in memory and deterministically invalidated on every mutating request.

---

## Troubleshooting

- **`429 Too Many Requests` during automated testing or login retries:** Wait for the `Retry-After` window or adjust `RATE_LIMIT_AUTH_MAX` / `RATE_LIMIT_API_MAX` in environment configuration.
- **`403 Cross-origin request blocked`:** Ensure the frontend is accessed from the same origin or add the origin to `ALLOWED_ORIGINS`.
- **Database locked errors:** Verify only one server process accesses `data/store.db` in WAL mode (`busy_timeout = 5000` handles short concurrent bursts automatically).
- **Backup SQLite safely while running:** Run `sqlite3 data/store.db ".backup 'data/store-backup.db'"` to snapshot WAL transactions online without stopping Express.
- **Offline & Direct Hardware Printer Troubleshooting:**
  - **LAN / Wi-Fi Thermal Printers (`9100`):** Ensure the printer is on the same local subnet (works without internet access), add its `IP:9100` in **Settings -> Printer Settings**, and click **Test Link**.
  - **USB / OS Spooler Printers:** Install vendor CUPS/Windows raw driver or click **Pair USB / Pair Serial** in Chromium/Edge; raw ESC/POS & TSPL/ZPL printing works completely offline.
  - **Failed Print Jobs:** Inspect the **Real-Time Print Queue** in **Printer Settings** or the Receipt/Barcode bar and click **Retry** (duplicate auto-prints are automatically suppressed).
