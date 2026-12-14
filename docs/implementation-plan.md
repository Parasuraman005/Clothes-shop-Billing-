# Implementation Plan & Engineering Roadmap (`implementation-plan.md`)

**Application:** ThreadLine Retail POS  
**Version:** 1.0.0  

---

## 1. Prerequisites & Local Environment Setup

### 1.1 System Prerequisites
- **Node.js:** v22.x (compatible with `@types/node ^22.14.0` and native build tools for `better-sqlite3`).
- **Package Manager:** `npm` or `bun` (`bun.lock` is present in the repository root).
- **C++ Build Toolchain:** Required only if `better-sqlite3` prebuilt binaries are unavailable for the host OS/architecture.

### 1.2 Environment Configuration
1. Copy `/.env.example` to `/.env` if setting explicit environment overrides.
2. Configure optional server-side variables:
   - `ADMIN_PASSCODE=` (leave blank to use the interactive first-run administrator setup screen; set a secret string in production before sharing).
   - `SESSION_SECRET=` (optional server signing key `>= 16` characters; otherwise generated automatically in memory on boot).
3. Install dependencies and start the server:
   ```bash
   npm install
   npm run dev
   ```
4. Verify type safety and production bundling:
   ```bash
   npm run lint
   npm run build
   ```

---

## 2. Repository & Folder Structure

```text
/
├── .env.example                 # Environment variable placeholders
├── index.html                   # HTML entry point, meta tags, Google Fonts
├── metadata.json                # Application name, description, capabilities
├── package.json                 # Dependencies and scripts (dev, start, build, lint)
├── tsconfig.json                # TypeScript compiler configuration
├── vite.config.ts               # Vite + Tailwind v4 + asset copy plugin
├── server.ts                    # Express server, API routes, Vite/static mounting
├── server/
│   ├── auth.ts                  # scrypt hashing, HMAC Bearer tokens, RBAC middleware
│   └── db.ts                    # SQLite schema, migrations, ACID transactions, queries
├── data/
│   └── store.db                 # SQLite database file (created automatically on boot)
├── docs/                        # Technical, UX, schema, product & roadmap docs
└── src/
    ├── main.tsx                 # React 19 root mount
    ├── App.tsx                  # Auth state, SPA routing, global settings sync
    ├── index.css                # Tailwind v4 theme + @media print rules
    ├── types.ts                 # Shared TypeScript interfaces
    ├── assets/images/           # Generated clothing boutique backdrop image
    ├── lib/
    │   ├── api.ts               # Fetch wrapper with Authorization: Bearer header
    │   ├── barcode.ts           # Pure TypeScript Code 128B SVG encoder
    │   └── format.ts            # Currency, DD/MM/YYYY date & time formatters
    ├── components/
    │   ├── AppShell.tsx         # Global header, compact nav bar, live clock footer
    │   ├── ConfirmDialog.tsx    # Reusable confirmation modal for deletions
    │   └── ThermalReceipt.tsx   # 80mm / 58mm thermal receipt print preview modal
    └── pages/
        ├── LoginPage.tsx        # Split login & first-run admin setup screen
        ├── DashboardPage.tsx    # 8-card central menu (4 per row)
        ├── BillingPage.tsx      # POS search, billing table, payment & rep auth modal
        ├── InventoryPage.tsx    # Garment catalog CRUD & stock status tracking
        ├── InvoicesPage.tsx     # Supplier invoice entry, View, Pay, Delete
        ├── SalesHistoryPage.tsx # Date/search filtering, 3 summary cards, stock-safe delete
        ├── UsersPage.tsx        # Staff & Sales Rep accounts, activation & permissions
        ├── ReportsPage.tsx      # Date-range revenue analytics & CSV export
        ├── BarcodesPage.tsx     # Code 128B sticker sheet queue & printing
        └── SettingsPage.tsx     # Store profile, tax rate & printer configuration
```

---

## 3. Implementation Phases & Status

### Phase 1: Foundation, Database & Authentication — **COMPLETED**
| Task | Priority | Status | Outcome |
| :--- | :--- | :--- | :--- |
| Project scaffolding (`Express`, `Vite`, `React 19`, `Tailwind v4`, `TypeScript`) | P0 | Completed | Single-origin full-stack runtime on port `3000` |
| SQLite relational schema (`8` tables with foreign keys & WAL mode) | P0 | Completed | Persistent storage in `data/store.db` |
| Salted `scrypt` password hashing & HMAC Bearer token auth (`server/auth.ts`) | P0 | Completed | Secure authentication & 12h in-memory sessions |
| First-run admin claim route & optional 12-item starter clothing catalog | P0 | Completed | Zero-friction initial setup without hardcoded passwords |

### Phase 2: Core Retail Layout & POS Billing — **COMPLETED**
| Task | Priority | Status | Outcome |
| :--- | :--- | :--- | :--- |
| Split `LoginPage` with boutique backdrop & eye-icon password toggle | P0 | Completed | Branded, validated entry point |
| `AppShell` (dynamic shop header, 8-module nav bar, live clock & logout footer) | P0 | Completed | Consistent global layout across all screens |
| `DashboardPage` (8 large cards in 2x4 grid with live summary metrics) | P0 | Completed | Central store navigation hub |
| `BillingPage` (search by barcode/name/rate, cart, customer info, payment modal) | P0 | Completed | Atomic checkout with sales rep password verification |
| `ThermalReceiptModal` (`80mm`/`58mm` `@media print` receipt layout) | P0 | Completed | Instant thermal receipt printing & reprinting |

### Phase 3: Inventory, Suppliers & Sales Ledger — **COMPLETED**
| Task | Priority | Status | Outcome |
| :--- | :--- | :--- | :--- |
| `InventoryPage` (search, category tabs, View/Edit/Delete/Add Product) | P0 | Completed | Synchronized garment stock & pricing |
| `InvoicesPage` (supplier invoice entry, automatic stock inward option, Pay, Delete) | P0 | Completed | Tracked vendor payables & status transitions |
| `SalesHistoryPage` (`DD/MM/YYYY` date filter, 3 summary cards, View/Print/Delete) | P0 | Completed | Real-time sales tracking & stock-restoring deletion |

### Phase 4: Administration, Analytics, Barcodes & Settings — **COMPLETED**
| Task | Priority | Status | Outcome |
| :--- | :--- | :--- | :--- |
| `UsersPage` (roles, granular permissions, activation toggles, password updates) | P0 | Completed | Full RBAC & sales rep credential control |
| `ReportsPage` (date range presets, rep leaderboard, stock valuation, CSV export) | P1 | Completed | Actionable daily & period retail insights |
| `BarcodesPage` (pure TypeScript Code 128B SVG sticker generator) | P1 | Completed | Printable garment hang-tag / price label sheets |
| `SettingsPage` (dynamic store identity, tax rate, currency, printer width) | P0 | Completed | Real-time sync to header & thermal receipts |

### Phase 5: Automated Testing, Hardening & Production Ops — **PENDING / PROPOSED**
| Task | Priority | Status | Proposed Implementation |
| :--- | :--- | :--- | :--- |
| Automated unit & API integration tests | P1 | Pending | Add Vitest + Supertest covering `processBillTransaction`, `deleteBillTransaction`, and RBAC routes |
| End-to-end browser test suite | P2 | Pending | Add Playwright flows for login, POS billing, and sales deletion stock verification |
| HTTP security headers & login rate limiting | P1 | Pending | Add `helmet` and `express-rate-limit` on `/api/auth/login` |
| Automated SQLite backup cron | P1 | Pending | Daily online `.backup` snapshot to off-instance storage |
| CI/CD pipeline | P2 | Proposed | GitHub Actions workflow running `npm run lint`, `npm run build`, and test suites |

---

## 4. Testing Strategy

### 4.1 Verification Performed in Current Build
- **Static Type Checking:** `npm run lint` (`tsc --noEmit`) verified zero TypeScript errors across client and server files.
- **Production Bundle Check:** `npm run build` (`vite build`) verified clean Vite + Tailwind compilation and asset copying (`src/assets` → `dist/src/assets`).

### 4.2 Recommended QA Test Matrix (Before Store Go-Live)
1. **Auth & Setup Flow:** Verify initial admin claim locks after first use, inactive users are blocked from login, and `ADMIN_PASSCODE` overrides work when configured.
2. **POS Concurrency & Stock Guard:** Attempt billing more than `availableQty` and verify transaction rollback with zero partial stock changes.
3. **Sales Rep Authorization:** Verify wrong password or deactivated rep fails checkout, while active rep password completes bill and associates `salesRepName`.
4. **Sales History Deletion:** Delete a test bill and confirm `availableQty` increases by exact billed quantities and summary cards recalculate immediately.
5. **Hardware Print Test:** Print both an `80mm` thermal receipt and a barcode sheet on physical store printers.

---

## 5. Deployment, Monitoring & Launch Checklist

### 5.1 Production Deployment Steps
1. Set environment secrets (`NODE_ENV=production`, strong `SESSION_SECRET`, and optionally `ADMIN_PASSCODE`).
2. Mount a persistent disk volume at `/app/data` so `data/store.db` survives container restarts/deployments.
3. Run `npm run build` followed by `npm start` behind a TLS-terminating reverse proxy (Nginx, Caddy, or Cloud Run).

### 5.2 Launch Checklist
- [ ] Claim initial administrator account or set `ADMIN_PASSCODE` in environment secrets.
- [ ] Update Store Name, Address, Phone, GSTIN, Tax Rate, and Printer Width in **Settings**.
- [ ] Create individual Sales Representative accounts with unique passwords in **Users & Reps**.
- [ ] Import or add actual clothing inventory SKUs and print barcode tags via **Barcodes**.
- [ ] Verify `/api/health` (`GET /api/health` → `{ ok: true }`) uptime monitoring.
- [ ] Configure daily backup of `data/store.db`.

---

## 6. Future Scalability Roadmap

1. **Multi-Branch Synchronization:** Replace embedded SQLite with PostgreSQL (`Cloud SQL`) and add `store_id` tenant scoping for multi-location chains.
2. **Customer Loyalty & Returns Exchange Workflow:** Dedicated garment exchange/credit-note flow referencing original `billNumber`.
3. **GST Tax Invoice Breakdown:** Split tax calculation into CGST/SGST/IGST columns and HSN apparel codes on A4/thermal invoices.
4. **Direct ESC/POS Printing:** Optional local print agent or WebUSB bridge for zero-dialog silent receipt cutting and cash drawer kick.
