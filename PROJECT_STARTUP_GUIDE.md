# Project Startup Guide — ThreadLine Retail POS (Windows 11 + VS Code)

> Developed and designed by Parasuraman.  
> Local path: `D:\PROJECTS - CODE FILES\Threadline - POS`

---

## 1. Prerequisites Checklist

1. **NVM for Windows** installed and recognized in PowerShell → see [`NVM_WINDOWS_SETUP.md`](./NVM_WINDOWS_SETUP.md).
2. **Node.js 26 Active LTS (*Lithium*)** active (`nvm use 26`) — minimum supported is `>=22.12.0` → see [`NODE_UPGRADE_GUIDE.md`](./NODE_UPGRADE_GUIDE.md).
3. **`.env`** created from `.env.example` (never overwrite an existing `.env`) → see [`ENVIRONMENT_SETUP.md`](./ENVIRONMENT_SETUP.md).
4. **Backup** of `data/store.db` saved in `data/backups/` → see [`SQLITE_WINDOWS_FIX.md`](./SQLITE_WINDOWS_FIX.md).

## 2. First-Time Setup (PowerShell in VS Code)

```powershell
cd "D:\PROJECTS - CODE FILES\Threadline - POS"

# Activate recommended Active LTS runtime
nvm use 26
node -v
npm -v

# Create .env if missing
if (-not (Test-Path ".\.env")) { Copy-Item ".\.env.example" ".\.env" }

# Clean install (includes devDependencies such as tsx, vite, typescript)
npm ci

# Verify tsx and SQLite database integrity
npx tsx -v
npm run db:health
npm run db:status
```

*(If `npm ci` fails with `EPERM`, follow the safe cleanup steps in [`SQLITE_WINDOWS_FIX.md`](./SQLITE_WINDOWS_FIX.md).)*

## 3. Running the App Locally

### Option A — Unified Mode (Recommended, Single Terminal)

Runs Express + Vite middleware + SQLite together on port **3000**:

```powershell
npm run dev
```

- App URL: `http://localhost:3000`
- API Health: `http://localhost:3000/api/health`

### Option B — Separate Terminals (Split Dev Mode)

**Terminal 1 (Backend API — port 3000):**
```powershell
cd "D:\PROJECTS - CODE FILES\Threadline - POS"
npm run dev:backend
```

**Terminal 2 (Frontend Vite dev server — port 5173, proxies `/api` to `:3000`):**
```powershell
cd "D:\PROJECTS - CODE FILES\Threadline - POS"
npm run dev:frontend
```

- Frontend URL: `http://localhost:5173`
- Backend URL: `http://localhost:3000`
- API Health: `http://localhost:3000/api/health`

### Option C — Local Production Build & Start

```powershell
npm run build
npm run start
```

Serves the compiled `dist/` bundle and `/api/*` from `http://localhost:3000`.

## 4. Available Root npm Scripts

| Command | What It Does |
| --- | --- |
| `npm run dev` | Starts unified Express + Vite dev server (`tsx backend/server.ts`) |
| `npm run dev:backend` | Starts standalone Express backend (`STANDALONE_BACKEND=true`) |
| `npm run dev:frontend` | Starts Vite frontend dev server on port `5173` |
| `npm run build` | Builds frontend production bundle to `dist/` |
| `npm run build:frontend` | Builds frontend workspace bundle to `frontend/dist/` |
| `npm run start` | Runs production Express server (`cross-env NODE_ENV=production tsx backend/server.ts`) |
| `npm run lint` | Runs root `tsc --noEmit` |
| `npm run typecheck` | Runs `tsc --noEmit` across root, `frontend`, `backend`, `database`, and Worker configs |
| `npm run test` | Runs the existing Node test suite (`tests/worker.test.ts`) |
| `npm run db:health` | Non-destructive SQLite connectivity check (`data/store.db`) |
| `npm run db:status` | Prints journal mode, FK setting, and row counts for all 15 app tables |
| `npm run db:migrate` | Runs idempotent schema & migration checks (back up `data/store.db` first) |
| `npm run clean` | Safely removes `dist/` and `server.js` (never touches `data/` or `.env`) |

## 5. Quick Health & Troubleshooting Checks

```powershell
# API health check (while backend is running)
Invoke-RestMethod http://localhost:3000/api/health

# Stop stale Node processes if port 3000 is busy
Get-Process node, esbuild -ErrorAction SilentlyContinue | Stop-Process -Force

# Repair missing tsx
npm ci
```

For full troubleshooting guides:
- Node.js upgrade & rollback: [`NODE_UPGRADE_GUIDE.md`](./NODE_UPGRADE_GUIDE.md)
- NVM for Windows & PATH: [`NVM_WINDOWS_SETUP.md`](./NVM_WINDOWS_SETUP.md)
- Dependency matrix: [`DEPENDENCY_COMPATIBILITY_REPORT.md`](./DEPENDENCY_COMPATIBILITY_REPORT.md)
- SQLite & EPERM fixes: [`SQLITE_WINDOWS_FIX.md`](./SQLITE_WINDOWS_FIX.md)
- Environment variables: [`ENVIRONMENT_SETUP.md`](./ENVIRONMENT_SETUP.md)
