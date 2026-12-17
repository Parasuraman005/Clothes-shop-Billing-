# Implementation Plan & Engineering Roadmap (`implementation-plan.md`)

**Application:** ThreadLine Retail POS  
**Version:** `1.2.0`

---

## 1. Prerequisites & Local Environment Setup

- **Node.js:** v20+ (v22+ recommended) with `npm` (or `bun`).
- **Environment:** Copy `/.env.example` to `/.env` (`cp .env.example .env`) and configure optional overrides (`PORT`, `DB_PATH`, `SESSION_SECRET`, `ALLOWED_ORIGINS`, `VITE_API_BASE_URL`).
- **Run & Verify:**
  ```bash
  npm install
  npm run dev      # Full-stack Express + Vite server on http://localhost:3000
  npm run lint     # Static TypeScript typecheck (tsc --noEmit)
  npm run build    # Production React bundle into dist/
  ```

---

## 2. Layered Repository Structure

```text
/
├── .env.example                 # Root environment variable template
├── README.md                    # Main project overview & VS Code quickstart
├── DATABASE.md                  # SQLite schema, migrations, VS Code viewer & backup guide
├── API_DOCUMENTATION.md         # Complete /api/* REST reference
├── DEPLOYMENT.md                # Netlify, Vercel & Cloudflare deployment guides
├── ENV_KEY_SETUP.md             # Keys, secrets & environment setup guide
├── metadata.json                # Application metadata & capabilities
├── package.json                 # Scripts (dev, start, build, preview, lint, clean)
├── tsconfig.json                # TypeScript config across all 4 workspace folders
├── vite.config.ts               # Vite bundler targeting frontend/ -> dist/
├── data/store.db                # Live SQLite database (WAL mode)
├── docs/                        # Product, technical, UX, flow, schema & roadmap docs
├── shared/                      # Shared pure TypeScript types, permissions, defaults & ESC/POS
├── database/                    # Connection, 15-table schema, migrations, seeds & ACID queries
├── backend/                     # Express 4 server, config, middleware, services, controllers & routes
└── frontend/                    # React 19 SPA, Tailwind v4, API client, components & pages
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

### Phase 5: Automated Testing & Future Enhancements — **PROPOSED**
- Add automated Vitest + Supertest API/transaction tests and Playwright E2E checkout/return coverage.
- Add optional scheduled off-site SQLite `.backup` export and optional cloud PostgreSQL adapter for multi-branch synchronization.

---

## 4. Verification Checklist

- [x] `npm run lint` (`tsc --noEmit`) passes cleanly across `frontend`, `backend`, `database`, and `shared`.
- [x] `npm run build` (`vite build`) produces `dist/` cleanly with assets copied.
- [x] Updated all documentation (`README.md`, `.env.example`, `DATABASE.md`, `API_DOCUMENTATION.md`, `DEPLOYMENT.md`, and `docs/*.md`) to match the v1.2.0 codebase.
