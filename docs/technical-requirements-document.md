# Technical Requirements Document (TRD)

**Application:** ThreadLine Retail POS — Clothing Store Billing & Inventory Management Web Application  
**Version:** 1.0.0  
**Author Credit:** Developed and Designed by Parasuraman  

---

## 1. Project Technical Overview

ThreadLine Retail POS is a full-stack, single-page web application (SPA) built for clothing retail operations. It unifies point-of-sale (POS) checkout, garment inventory management, supplier purchase invoice tracking, daily sales history, staff and sales representative credential management, financial/inventory reporting, Code 128B barcode label printing, and dynamic store settings.

The system runs on a monolithic Node.js + Express server (`server.ts`) that mounts Vite's middleware in development and serves the compiled static bundle (`dist/`) in production, backed by an embedded relational SQLite database (`data/store.db`) accessed synchronously through `better-sqlite3`.

---

## 2. Technology Stack

### 2.1 Currently Implemented Stack

| Layer | Technology / Tool | Version / Details | Purpose in Application |
| :--- | :--- | :--- | :--- |
| **Frontend UI** | React | `^19.0.1` | Component-driven SPA rendering and in-memory state management |
| **Frontend DOM** | React DOM | `^19.0.1` | Browser DOM mounting (`src/main.tsx`) |
| **Language** | TypeScript | `^7.0.2` | Strict static typing across client (`src/`) and server (`server.ts`, `server/`) |
| **Styling** | Tailwind CSS + `@tailwindcss/vite` | `^4.3.3` | Utility-first styling, responsive grid layouts, and `@media print` receipt/barcode stylesheets (`src/index.css`) |
| **Iconography** | `lucide-react` | `^0.546.0` | UI affordance icons across navigation, POS, tables, and modals |
| **Build Tool** | Vite + `@vitejs/plugin-react` | `^8.3.0` / `^6.1.1` | Fast ES module bundling, asset copying (`src/assets` to `dist/src/assets`), and dev middleware |
| **Backend Runtime** | Node.js + Express | Express `^4.21.2` | RESTful JSON API (`/api/*`), authentication middleware, and static/Vite serving |
| **Server TypeScript Runner** | `tsx` | `^4.21.0` | Direct execution of `server.ts` (`npm run dev`, `npm start`) |
| **Database Engine** | SQLite via `better-sqlite3` | `^13.2.0` | ACID-compliant embedded relational database with WAL journaling and foreign key enforcement |
| **Cryptography** | Node.js built-in `crypto` | Node `22.x` stdlib | Salted `scryptSync` password hashing, `timingSafeEqual` checks, and HMAC-SHA256 Bearer tokens |
| **Environment Loader** | `dotenv` | `^17.2.3` | Loads environment configuration into `process.env` |

### 2.2 Installed Dependencies Not Currently Invoked in Runtime Flows

The following packages exist in `package.json` from the base project template and are available for future expansion without additional installation:

| Package | Version | Status | Potential Future Use |
| :--- | :--- | :--- | :--- |
| `@google/genai` | `^2.4.0` | Installed, unused | Future AI-assisted inventory demand forecasting or garment catalog description generation |
| `motion` | `^12.23.24` | Installed, unused | Future micro-interaction and modal transition choreography |
| `autoprefixer` | `^10.4.21` | DevDependency | CSS vendor prefixing support |
| `esbuild` | `^0.25.0` | DevDependency | Bundling utility (used internally by Vite) |

### 2.3 Proposed Future Technology Additions

| Capability | Proposed Technology | Rationale |
| :--- | :--- | :--- |
| **Multi-Store Cloud Sync** | PostgreSQL (Cloud SQL) or Firestore | Required if expanding from single-store local SQLite to multi-branch synchronized retail stores |
| **Automated Test Suite** | Vitest + Supertest + Playwright | Unit tests for billing/tax math, API integration tests, and end-to-end UI regression tests |
| **Direct ESC/POS Hardware Bridge** | WebUSB / WebSerial or QZ Tray | Silent thermal receipt printing without browser print dialog confirmation |
| **Rate Limiting & HTTP Security Headers** | `express-rate-limit` & `helmet` | Brute-force protection on `/api/auth/login` and hardened CSP headers |

---

## 3. Development Tools & Configuration Files

- **TypeScript Configuration (`/tsconfig.json`):** Targets `ES2022` with `DOM` and `DOM.Iterable` libs, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, `allowImportingTsExtensions: true`, `noEmit: true`, and `@/*` path alias.
- **Vite Configuration (`/vite.config.ts`):** Configures React and Tailwind CSS plugins, sets `@` alias, respects `DISABLE_HMR` for non-flickering environments, and executes a custom `closeBundle` hook (`copy-unbundled-src-assets`) to copy `src/assets` into `dist/src/assets` during production builds.
- **NPM Scripts (`/package.json`):**
  - `npm run dev` — Starts Express + Vite middleware via `tsx server.ts` on port `3000`.
  - `npm run start` — Starts the production Express server via `tsx server.ts`.
  - `npm run build` — Compiles the frontend SPA into `dist/` via `vite build`.
  - `npm run lint` — Runs static type checking (`tsc --noEmit`).
  - `npm run clean` — Removes `dist` and `server.js`.
- **HTML & Typography (`/index.html`):** Loads Google Fonts (`Plus Jakarta Sans`, `DM Sans`, `JetBrains Mono`) and configures OpenGraph and Twitter meta tags.

---

## 4. Technical Architecture Overview

```mermaid
flowchart LR
    subgraph Browser["Client Browser (React 19 SPA)"]
        UI["Pages & Components\n(Login, Dashboard, 8 Modules)"]
        State["In-Memory Auth State\n(Bearer Token + User + Settings)"]
        Print["Print Engine\n(@media print 80mm/58mm & Code 128B SVG)"]
        UI <--> State
        UI --> Print
    end

    subgraph Server["Node.js + Express Server (server.ts :3000)"]
        ViteMW["Vite Middleware (Dev)\n/ Static dist/ (Prod)"]
        AuthMW["Auth & RBAC Middleware\n(server/auth.ts)"]
        API["REST API Endpoints\n(/api/*)"]
        DBLayer["Transactional Data Layer\n(server/db.ts)"]
        AuthMW --> API --> DBLayer
    end

    subgraph Storage["Local Persistence"]
        SQLite[("SQLite DB\ndata/store.db\n(WAL Mode + FK ON)")]
    end

    UI -- "HTTPS / HTTP JSON\nAuthorization: Bearer" --> AuthMW
    Browser -- "Initial Load / Assets" --> ViteMW
    DBLayer -- "Synchronous ACID\nPrepared Statements" --> SQLite
```

### Architectural Characteristics
1. **Single-Origin Full-Stack Deployment:** Both frontend assets and backend `/api/*` endpoints are served from port `3000`, eliminating cross-origin (CORS) complexity and preflight latency.
2. **Synchronous Transactional Consistency:** `better-sqlite3` executes multi-step operations (such as POS checkout stock deduction + bill creation + audit logging) inside atomic `db.transaction(...)` blocks, preventing partial writes or race conditions.
3. **Zero External Runtime Dependencies for Barcodes & Printing:** Code 128B barcodes (`src/lib/barcode.ts`) and 80mm/58mm thermal receipts (`src/components/ThermalReceipt.tsx`) are rendered purely in the browser via vector SVG and CSS `@media print`.

---

## 5. Environment Variables & Configurations

Defined in `/.env.example`:

| Variable | Required | Scope | Description |
| :--- | :--- | :--- | :--- |
| `ADMIN_PASSCODE` | Optional | Server-side (`process.env`) | Optional administrator passcode override for username `admin`. When unset/empty and no admin exists in SQLite, the app enables the one-time first-run setup UI. |
| `SESSION_SECRET` | Optional (not in `.env.example`) | Server-side (`process.env`) | Optional HMAC-SHA256 signing key (>= 16 chars) for Bearer session tokens. Falls back to an in-memory `crypto.randomBytes(32)` key generated at server boot. |
| `APP_URL` | Platform-injected | Server / Reference | Hosted application URL injected by the runtime platform. |
| `GEMINI_API_KEY` | Optional | Server-side (`process.env`) | Reserved in `.env.example` for future Gemini AI integrations (`@google/genai`). |
| `NODE_ENV` | Runtime | Server-side | When `'production'`, Express serves `dist/`; otherwise mounts Vite dev middleware. |
| `DISABLE_HMR` | Runtime | Vite dev server | Disables Vite HMR and file watching when set to `'true'`. |

---

## 6. Third-Party & External Service Dependencies

- **Currently Implemented External Dependencies:**
  - **Google Fonts CDN (`fonts.googleapis.com` / `fonts.gstatic.com`):** Referenced in `index.html` to load `Plus Jakarta Sans`, `DM Sans`, and `JetBrains Mono` (falls back gracefully to system sans/monospace fonts if offline).
  - **Local Assets:** Login background image (`/src/assets/images/clothing_store_interior_1797150095212.jpg`) is stored locally in `src/assets/images/` with a CSS gradient fallback if image loading fails.
- **No External Payment Gateway or Cloud DB Dependencies:** Cash, UPI, and Card payment modes are recorded as tender types in the POS ledger without third-party payment processor API calls.

---

## 7. Security Requirements & Controls

1. **Password Storage:** All user and sales representative passwords are salted with 16 random bytes and hashed using `crypto.scryptSync(..., 64)` (`server/auth.ts`). Verification uses `crypto.timingSafeEqual` to prevent timing attacks.
2. **Session Management:** Authentication issues HMAC-SHA256 signed Bearer tokens valid for **12 hours**. Tokens are stored strictly in React component state memory (`src/App.tsx`) and never written to `localStorage` or `sessionStorage`.
3. **Authorization & RBAC:** Every protected `/api/*` endpoint enforces `requireAuth` (verifying token signature, expiration, and active user status) and module-level `requirePermission(...)` checks.
4. **POS Transaction Authorization:** Completing a bill requires validating an active authorized user/sales representative's password server-side inside the billing transaction (`verifySalesRepresentative` in `server/db.ts`).
5. **SQL Injection Prevention:** All SQL statements use parameterized `?` placeholders via `better-sqlite3` prepared statements.
6. **XSS Protection:** React JSX text bindings escape all dynamic values; `dangerouslySetInnerHTML` is never used.
7. **Proposed Security Enhancements:** Add server-side login rate limiting, configurable password complexity policies, explicit session revocation list (token blocklist on logout), and HTTPS enforcement when self-hosted outside a managed TLS proxy.

---

## 8. Hosting, Deployment, Performance & Compatibility

### 8.1 Hosting & Infrastructure
- **Runtime Port:** Binds to `0.0.0.0:3000`.
- **Storage Volume:** Requires persistent filesystem write access to `./data/store.db` (and SQLite WAL sidecar files `-wal`, `-shm`). Ephemeral container filesystems require mounting a persistent volume at `/app/data` (or migrating to an external database for multi-instance scaling).

### 8.2 Performance & Scalability
- **Implemented:** SQLite WAL (`journal_mode = WAL`) allows concurrent reads alongside writes; client-side instant filtering for inventory suggestions and sales history; compact tabular rendering.
- **Scalability Limits (Current):** Single-process synchronous SQLite handles single-store concurrency efficiently (hundreds of bills/day, tens of thousands of SKUs). Multi-branch concurrency or horizontal auto-scaling would require migrating `server/db.ts` to PostgreSQL/Cloud SQL.

### 8.3 Browser, Device & Hardware Compatibility
- **Browsers:** Modern evergreen Chromium (Chrome, Edge), Firefox, and Safari supporting ES2022, CSS Grid/Flexbox, and Tailwind v4 (`@layer`, CSS custom properties).
- **Devices:** Optimized for `1440px` desktop POS monitors and laptops, with responsive tablet (`768px+`) and mobile (`<640px`) layouts and horizontal-scroll tables.
- **Hardware:** Compatible with USB/Bluetooth HID keyboard-wedge barcode scanners (via auto-focused search input + `Enter` key capture) and standard `80mm` or `58mm` thermal receipt printers via browser print drivers.
