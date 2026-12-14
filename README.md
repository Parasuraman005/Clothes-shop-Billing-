# ThreadLine Retail POS

**Clothing Store Billing & Inventory Management Web Application**  
**Version:** `1.0.0` · **Designed & Developed by:** Parasuraman

ThreadLine Retail POS is a full-stack point-of-sale (POS) and retail operations suite built specifically for clothing and apparel stores. It is organized into three cleanly separated architectural layers — **Frontend (`frontend/`)**, **Backend (`backend/`)**, and **Database (`database/`)** — backed by shared TypeScript domain contracts (`shared/`).

---

## Documentation Suite

Complete architectural, product, design, database, and engineering specifications live in the [`/docs`](./docs) directory and are linked directly below:

| Document | File | Summary |
| :--- | :--- | :--- |
| **Product Requirements Document** | [`docs/product-requirements-document.md`](./docs/product-requirements-document.md) | Product vision, problem statement, user personas, role permissions, MoSCoW scope, and acceptance criteria across all modules. |
| **Technical Requirements Document** | [`docs/technical-requirements-document.md`](./docs/technical-requirements-document.md) | Tech stack, runtime dependencies, architecture diagram, environment variables, security controls, and browser compatibility. |
| **Application Flow & Navigation** | [`docs/app-flow.md`](./docs/app-flow.md) | End-to-end user journeys, Mermaid flowcharts, first-run admin bootstrap, SPA navigation, and role-based module gating. |
| **UI/UX Design Guidelines** | [`docs/ui-ux-design-guidelines.md`](./docs/ui-ux-design-guidelines.md) | *Modern Retail POS – Premium Blue & Neutral* theme (`60-30-10` color palette), `Inter` & `JetBrains Mono` typography, layout grid, and print styling. |
| **Backend Architecture & Schema** | [`docs/backend-schema.md`](./docs/backend-schema.md) | Express REST API architecture, SQLite (`better-sqlite3`) ERD, ACID transaction boundaries, and security design. |
| **Implementation Plan & Roadmap** | [`docs/implementation-plan.md`](./docs/implementation-plan.md) | Local setup prerequisites, repository layout, engineering phases, verification checklist, and future enhancement roadmap. |

---

## Core Modules & Capabilities

- **Authentication & First-Run Bootstrap** — Split-screen login experience with show/hide password toggle and interactive one-time administrator account setup (with optional starter 12-garment catalog seeding).
- **Main Dashboard** — Central 8-card command menu (`4 × 2` desktop grid) displaying live store KPIs and permission-gated navigation.
- **POS Billing** — Live barcode, garment name, or rate search; editable cart table; customer capture; `Cash` / `UPI` / `Card` payment modal; per-bill sales representative password verification; atomic inventory deduction; and `80mm` / `58mm` thermal receipt print preview.
- **Inventory Management** — Full garment catalog CRUD tracking barcode, category, size, colour, brand, purchase price, selling price, available quantity, and low-stock thresholds.
- **Supplier Invoice Entry** — Record vendor purchase invoices with optional automatic stock & cost updates, partial/full payment tracking (`View`, `Pay`, `Delete`), and payable balance summaries.
- **Sales History** — Filter daily bills by date or search query (`DD/MM/YYYY`), inspect itemized receipts, edit customer/payment details, reprint receipts, or delete bills with automatic stock restoration.
- **Users & Sales Representatives Management** — Searchable directory (`Name`, `User ID`, `Rep ID`) split into:
  - **User Management:** System login accounts with optional separate sales representative billing credentials and granular page + functional permission checkboxes via dedicated form pages.
  - **Sales Representative Management:** Dedicated billing-only representative accounts (`REP-###`) authorized strictly for POS checkout verification without system login access.
- **Reports & Analytics** — Date-range revenue KPIs, payment method breakdown, daily sales trend, sales rep leaderboard, inventory valuation, and CSV export.
- **Barcode Studio** — Pure TypeScript Code 128B SVG generator with custom print queue (`1`–`50` labels per SKU) and multi-column printable sticker sheets.
- **Store Settings** — Centralized shop name and address (reflected dynamically in the global header and receipts), phone, GSTIN, currency symbol, tax rate, thermal printer width, receipt footer, and low-stock threshold.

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
├── docs/                        # Complete project documentation suite
│   ├── app-flow.md
│   ├── backend-schema.md
│   ├── implementation-plan.md
│   ├── product-requirements-document.md
│   ├── technical-requirements-document.md
│   └── ui-ux-design-guidelines.md
├── shared/                      # Shared pure TypeScript domain types & role defaults
│   ├── permissions.ts
│   └── types.ts
├── database/                    # Layer 3: Database connection, schema, migrations & queries
│   ├── .env.example
│   ├── index.ts                 # Database bootstrap & repository exports
│   ├── config/
│   │   └── connection.ts        # better-sqlite3 connection (WAL + foreign_keys)
│   ├── schema/
│   │   └── schema.ts            # DDL table definitions
│   ├── migrations/
│   │   └── migrations.ts        # Safe incremental schema migrations
│   ├── seeds/
│   │   └── seed.ts              # Default settings & optional starter inventory
│   └── queries/
│       ├── auditQueries.ts
│       ├── billQueries.ts
│       ├── invoiceQueries.ts
│       ├── productQueries.ts
│       ├── reportQueries.ts
│       ├── salesRepQueries.ts
│       ├── settingsQueries.ts
│       └── userQueries.ts
├── backend/                     # Layer 2: Express REST API, auth, middleware & controllers
│   ├── .env.example
│   ├── server.ts                # Express bootstrap, /api mount, Vite/static serving
│   ├── config/
│   │   └── env.ts               # Server-side environment config & secrets
│   ├── middleware/
│   │   └── authMiddleware.ts    # Bearer token verification & granular RBAC guards
│   ├── services/
│   │   └── authService.ts       # scrypt hashing, HMAC-SHA256 tokens & role helpers
│   ├── controllers/
│   │   ├── authController.ts
│   │   ├── billController.ts
│   │   ├── dashboardController.ts
│   │   ├── invoiceController.ts
│   │   ├── productController.ts
│   │   ├── reportController.ts
│   │   ├── salesRepController.ts
│   │   ├── settingsController.ts
│   │   └── userController.ts
│   └── routes/
│       ├── index.ts
│       ├── authRoutes.ts
│       ├── billRoutes.ts
│       ├── dashboardRoutes.ts
│       ├── invoiceRoutes.ts
│       ├── productRoutes.ts
│       ├── reportRoutes.ts
│       ├── salesRepRoutes.ts
│       ├── settingsRoutes.ts
│       └── userRoutes.ts
└── frontend/                    # Layer 1: React 19 SPA, styles, assets & API client
    ├── .env.example
    ├── index.html               # HTML entry point & Google Fonts (Inter, JetBrains Mono)
    └── src/
        ├── main.tsx             # React 19 root mount
        ├── App.tsx              # Auth state, SPA routing, global settings sync
        ├── index.css            # Tailwind v4 theme & @media print stylesheets
        ├── types.ts             # Frontend type re-exports from shared/types.ts
        ├── assets/images/       # Store interior backdrop asset
        ├── lib/
        │   ├── api.ts           # Centralized typed API service (apiService & apiRequest)
        │   ├── barcode.ts       # Code 128B SVG barcode encoder
        │   ├── format.ts        # Currency & DD/MM/YYYY date/time helpers
        │   └── permissions.ts   # UI permission helpers & ID formatters
        ├── components/
        │   ├── AppShell.tsx     # Fixed global header, compact nav bar & live clock footer
        │   ├── ConfirmDialog.tsx
        │   └── ThermalReceipt.tsx
        └── pages/
            ├── LoginPage.tsx
            ├── DashboardPage.tsx
            ├── BillingPage.tsx
            ├── InventoryPage.tsx
            ├── InvoicesPage.tsx
            ├── SalesHistoryPage.tsx
            ├── UsersPage.tsx
            ├── UserFormPage.tsx
            ├── SalesRepFormPage.tsx
            ├── ReportsPage.tsx
            ├── BarcodesPage.tsx
            └── SettingsPage.tsx
```

---

## Getting Started

### Prerequisites
- **Node.js** v22+ (with `npm` or `bun`)

### 1. Environment Setup
Copy `.env.example` (and optionally inspect layer templates in `frontend/.env.example`, `backend/.env.example`, and `database/.env.example`):

```bash
cp .env.example .env
```

- `PORT` — Server port (default `3000`)
- `ADMIN_PASSCODE` — Optional override passcode for the built-in `admin` login; leave blank to create an admin account interactively on first launch
- `DB_PATH` — SQLite storage path (defaults to `./data/store.db`)
- `VITE_API_BASE_URL` — Optional frontend API base URL (leave blank for same-origin `/api/*`)

### 2. Install Dependencies & Run

```bash
npm install
npm run dev
```

The backend Express server (`backend/server.ts`) and Vite frontend (`frontend/`) start together on `http://localhost:3000`.

### 3. Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts `backend/server.ts` + Vite middleware in development mode on port `3000` |
| `npm run lint` | Runs static TypeScript verification (`tsc --noEmit`) across all layers |
| `npm run build` | Builds the `frontend/` SPA bundle into `dist/` |
| `npm run start` | Runs the production server (`tsx backend/server.ts`) |
| `npm run clean` | Removes build artifacts (`dist`, `server.js`) |
