# Dependency Compatibility Report — ThreadLine Retail POS

> Developed and designed by Parasuraman.  
> Audit date: **2026-12-24**  
> Verified sandbox runtime: **Node.js `v22.24.0`**, **npm `10.9.9`**  
> Target recommended runtime: **Node.js `26` Active LTS (*Lithium*)**

---

## 1. Repository Workspace Layout

Root `package.json` uses npm workspaces: `["frontend", "backend", "database"]`.

- **Root (`/`):** Hoisted dependencies, unified server (`npm run dev`), Vite build (`npm run build`), TypeScript checks (`npm run typecheck`), test suite (`npm run test`).
- **`frontend/`:** React 19 + Tailwind CSS v4 + Vite 8 SPA (`npm run dev:frontend` / `npm run build:frontend`).
- **`backend/`:** Node.js + Express 4 + `tsx` API server (`npm run dev:backend`, standalone mode via `cross-env STANDALONE_BACKEND=true`).
- **`database/`:** SQLite 3 via `better-sqlite3` (`npm run db:health`, `db:status`, `db:migrate`).

## 2. Full Dependency Audit Matrix

`npm outdated --workspaces --include-workspace-root` returned **zero outdated packages** within the project's declared compatible ranges.

### Production Dependencies

| Package | Declared Range | Installed | Package `engines` | Status / Notes |
| --- | --- | --- | --- | --- |
| `better-sqlite3` | `^13.2.0` | `13.2.0` | `node >=22` | **Latest.** N-API / modern prebuilds for Node 22, 24, 26 |
| `dotenv` | `^18.0.10` | `18.0.10` | `node >=12` | **Latest v18.** Only removed legacy `.env.vault` exports (unused here); `dotenv.config()` verified |
| `express` | `^4.22.3` | `4.22.3` | `node >=0.10.0` | **Kept on v4.x.** Express 5.3.0 breaks wildcard routes such as `app.get('*')` in `backend/server.ts` |
| `lucide-react` | `^0.546.0` | `0.546.0` | — | **Kept on `0.546.0`.** `1.96.0` exists; held back to avoid icon rename/removal breaks across 18 UI files |
| `react` | `^19.3.1` | `19.3.1` | `node >=0.10.0` | **Latest compatible React 19** |
| `react-dom` | `^19.3.1` | `19.3.1` | — | **Matches `react` exactly** |

### Development Dependencies

| Package | Declared Range | Installed | Package `engines` | Status / Notes |
| --- | --- | --- | --- | --- |
| `@tailwindcss/vite` | `^4.3.5` | `4.3.5` | — | **Matches `tailwindcss` `4.3.5`** |
| `tailwindcss` | `^4.3.5` | `4.3.5` | — | **Latest compatible Tailwind v4** |
| `@vitejs/plugin-react` | `^6.4.0` | `6.4.0` | `^20.19.0 \|\| >=22.12.0` | **Latest compatible with Vite 8** |
| `vite` | `^8.4.6` | `8.4.6` | `^20.19.0 \|\| >=22.12.0` | **Latest Vite 8** (uses Rolldown/Oxc; requires Node `>=22.12.0`) |
| `typescript` | `^7.1.2` | `7.1.2` | `node >=16.20.0` | **Latest TS 7.1** (includes stable programmatic API missing in 7.0) |
| `tsx` | `^4.23.16` | `4.23.16` | `node >=18.0.0` | **Latest `tsx`.** `node_modules/tsx/dist/cli.mjs` verified present |
| `cross-env` | `^10.1.0` | `10.1.0` | `node >=20` | **Windows-safe env vars** for `start` and `backend` scripts |
| `@types/better-sqlite3` | `^9.6.0` | `9.6.0` | — | Matches `better-sqlite3` API |
| `@types/express` | `^4.17.25` | `4.17.25` | — | Matches Express 4.x |
| `@types/node` | `^26.6.12` | `26.6.12` | — | Matches Node.js 26 Active LTS APIs |
| `@types/react` | `^19.3.4` | `19.3.4` | — | Matches React 19.3 |
| `@types/react-dom` | `^19.3.0` | `19.3.0` | — | Matches React DOM 19.3 |
| `esbuild` *(transitive)* | *(not pinned in root)* | `0.28.2` | — | Hoisted via `tsx` / `vite` in `package-lock.json` — do **not** manually pin an older `esbuild` |

## 3. Usage Audit (Outdated / Duplicate / Unused / Incompatible)

- **Unused production packages:** None found. `lucide-react` (18 files), `express`, `dotenv`, `better-sqlite3`, `react`, and `react-dom` are all actively imported.
- **Conflicting `engines.node` (FIXED):** Root `package.json` and `package-lock.json` previously required `>=26` even though all packages support `>=22.12.0`. Updated to `>=22.12.0` while keeping `.nvmrc` / `.node-version` at `26`.
- **Missing root scripts (FIXED):** Added `typecheck` (runs all 5 `tsconfig` checks) and `test` (delegates to `npm run test:worker`).
- **Missing `tsx` (Error D):** `tsx@4.23.16` is declared in root, `backend/`, and `database/` `devDependencies` and present in `package-lock.json`. On Windows, missing `node_modules/tsx/dist/cli.mjs` happens from an aborted `npm install` (usually `EPERM` file lock) or using `--omit=dev`. Fix via clean `npm ci` without `--omit=dev`.
- **Intentional major holds:** `express@4.22.3` and `lucide-react@0.546.0` are deliberately held back from breaking major bumps (`5.3.0`, `1.96.0`).
- **Sandbox `npm ls` note:** The AI Studio Linux container installs dependencies with a `.bun/` symlinked `node_modules` layout, so `npm ls` emits cosmetic peer messages for optional/dev-only peers (`lucide-react@0.546.0` / `lightningcss`). Standard Windows `npm ci` uses `package-lock.json` (`lockfileVersion: 3`) directly.
- **Dual lockfiles:** Both `package-lock.json` (for npm/Windows) and `bun.lock` (for Bun/Render) are committed and verified in sync (`bun install --frozen-lockfile` passed).

## 4. Compatibility Decision Matrix

- **Node.js 26.15.1 Active LTS (*Lithium*)** + **npm 10+** + **TypeScript 7.1.2** + **tsx 4.23.16** + **Express 4.22.3** + **dotenv 18.0.10** + **React 19.3.1** + **Vite 8.4.6** + **Tailwind CSS 4.3.5** + **better-sqlite3 13.2.0** → **Fully compatible.**
- **Node.js 22.24.0 Maintenance LTS (*Jod*)** → **Verified compatible** in this environment (all checks below passed on `v22.24.0`).

## 5. Verification Performed (Sandbox Linux, Node `v22.24.0`)

- `npm run db:health` → `ok: true`
- `npm run db:status` → `ok: true`, WAL mode, `foreignKeys: 1`, 15 app tables intact
- `PRAGMA integrity_check` → `ok`
- `npm run typecheck` → Passed (all 5 `tsconfig` files: root, frontend, backend, database, worker)
- `npm run test` → 5/5 passing (`tests/worker.test.ts`)
- `npm run build` → Passed (`dist/` generated cleanly)
- `npx tsx -v` & `node_modules/tsx/dist/cli.mjs` → Present and executable
- **Not executed directly here (Windows-only):** `nvm-windows` PowerShell install/PATH check and Windows x64 `better-sqlite3` prebuilt download check — follow the verification commands in [`NVM_WINDOWS_SETUP.md`](./NVM_WINDOWS_SETUP.md) and [`SQLITE_WINDOWS_FIX.md`](./SQLITE_WINDOWS_FIX.md) on your Windows 11 PC.
