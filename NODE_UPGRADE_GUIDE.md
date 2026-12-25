# Node.js Upgrade Guide — ThreadLine Retail POS

> Developed and designed by Parasuraman.  
> Last audited: **2026-12-24**

---

## 1. Selected Node.js Version & Official LTS Status

Per the official Node.js release schedule as of December 2026:

| Major Line | Codename | Status (Dec 2026) | Support Window | Recommendation |
| --- | --- | --- | --- | --- |
| **Node.js 26** (`26.15.1`) | *Lithium* | **Active LTS** (promoted Oct 28, 2026; `v26.15.1` Dec 17, 2026) | Maintenance Oct 20, 2027 · EOL Apr 30, 2029 | **Recommended target runtime** (`.nvmrc`, `.node-version`) |
| **Node.js 24** | *Krypton* | Maintenance LTS | Supported | Compatible fallback |
| **Node.js 22** | *Jod* | Maintenance LTS | Supported (`>=22.12.0` required by Vite 8) | Compatible minimum (`v22.24.0` works) |
| **Node.js 27** | — | Alpha | Not LTS | Do **not** use for POS production |

## 2. Root Cause of Error A (`"node": ">=26"` vs `v22.24.0`)

- Root `package.json` previously declared `"engines": { "node": ">=26", "npm": ">=10.0.0" }`, causing `EBADENGINE` warnings/mismatches on `v22.24.0` (Maintenance LTS) machines.
- Auditing every installed package's `engines` field confirmed the **true minimum floor** is **`>=22.12.0`**:
  - `better-sqlite3@13.2.0` → `"node": ">=22"`
  - `vite@8.4.4` → `"node": "^20.19.0 || >=22.12.0"`
  - `@vitejs/plugin-react@6.3.1` → `"node": "^20.19.0 || >=22.12.0"`
  - `cross-env@10.1.0` → `"node": ">=20"`
  - `tsx@4.23.16` → `"node": ">=18.0.0"`
  - `typescript@7.1.2` → `"node": ">=16.20.0"`
- **Fix applied:**
  - `package.json` and `package-lock.json` now declare `"engines": { "node": ">=22.12.0", "npm": ">=10.0.0" }`.
  - `.nvmrc` and `.node-version` remain pinned to **`26`** (Active LTS *Lithium*).

## 3. Upgrading to Node.js 26 Active LTS on Windows 11 (PowerShell)

Complete [`NVM_WINDOWS_SETUP.md`](./NVM_WINDOWS_SETUP.md) first if `nvm` is not recognized.

```powershell
# 1. Back up the SQLite database BEFORE changing runtimes or reinstalling dependencies
cd "D:\PROJECTS - CODE FILES\Threadline - POS"
$backupDir = ".\data\backups"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
Copy-Item ".\data\store.db" "$backupDir\store-$stamp.db"
if (Test-Path ".\data\store.db-wal") { Copy-Item ".\data\store.db-wal" "$backupDir\store-$stamp.db-wal" }
if (Test-Path ".\data\store.db-shm") { Copy-Item ".\data\store.db-shm" "$backupDir\store-$stamp.db-shm" }

# 2. Install & activate Node.js 26 Active LTS
nvm install 26
nvm use 26

# 3. Verify active runtime and path
node -v
npm -v
where.exe node
```

## 4. Safe Reinstall After Switching Node.js Versions

Whenever you switch Node.js major versions, native addons like `better-sqlite3` must match the active ABI:

```powershell
# Close VS Code terminals or running Node/esbuild processes first
Get-Process node, esbuild -ErrorAction SilentlyContinue | Stop-Process -Force

# Remove ONLY node_modules (NEVER remove .\data\ or .\.env)
if (Test-Path ".\node_modules") { Remove-Item ".\node_modules" -Recurse -Force }
Remove-Item ".\frontend\node_modules", ".\backend\node_modules", ".\database\node_modules" -Recurse -Force -ErrorAction SilentlyContinue

# Clean install from lockfile
npm ci
# (Or if npm ci flags a lockfile mismatch on Windows: npm install)

# Verify tsx, better-sqlite3, database integrity, and builds
npx tsx -v
npm run db:health
npm run db:status
npm run typecheck
npm run test
npm run build
```

## 5. Rollback Instructions

If you need to return to Node.js 22 Maintenance LTS:

```powershell
nvm install 22.24.0
nvm use 22.24.0
node -v
Get-Process node, esbuild -ErrorAction SilentlyContinue | Stop-Process -Force
Remove-Item ".\node_modules" -Recurse -Force
npm ci
npm run db:health
```

Because `engines.node` is `>=22.12.0`, rollback to Node.js 22.24.0 or 24 LTS works cleanly with zero `package.json` edits.
