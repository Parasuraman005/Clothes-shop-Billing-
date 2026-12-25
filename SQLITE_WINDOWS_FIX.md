# SQLite (`better-sqlite3`) & Windows EPERM Fix Guide

> Developed and designed by Parasuraman.  
> Database file: **`data/store.db`** (SQLite 3 in WAL mode — **never delete this file**)

---

## 1. Root Cause of Error C (`node-gyp rebuild` / Missing Visual Studio)

When npm installs an **older** version of `better-sqlite3` (v11.x or early v12.x) on Node.js 24 or Node.js 26, no matching prebuilt Windows x64 binary is found, so npm falls back to:

```text
prebuild-install || node-gyp rebuild --release
Could not find any Visual Studio installation to use
```

### Why This Project Uses `better-sqlite3@13.2.0`
- `better-sqlite3@13.2.0` requires `node >=22`, uses modern `node-addon-api@8.9.2`, and supports **Node.js 22, 24, and 26** via official prebuilt binaries on Windows x64 — avoiding `node-gyp` compilation in the standard setup.
- SQLite is **not** replaced; `data/store.db` remains intact with all tables and WAL durability (`journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`).

---

## 2. Step 1 — Back Up `data/store.db` FIRST

Always back up all three WAL files together before running installs, migrations, or cleanup:

```powershell
cd "D:\PROJECTS - CODE FILES\Threadline - POS"
$backupDir = ".\data\backups"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"

Copy-Item ".\data\store.db" "$backupDir\store-$stamp.db"
if (Test-Path ".\data\store.db-wal") { Copy-Item ".\data\store.db-wal" "$backupDir\store-$stamp.db-wal" }
if (Test-Path ".\data\store.db-shm") { Copy-Item ".\data\store.db-shm" "$backupDir\store-$stamp.db-shm" }

Get-ChildItem $backupDir | Sort-Object LastWriteTime -Descending | Select-Object -First 5
```

---

## 3. Step 2 — Fix Error E (`EPERM: operation not permitted, rmdir`) Safely

`EPERM` happens on Windows when another process holds a file handle inside `node_modules`:
- Running `node.exe`, `tsx`, or `esbuild.exe` processes
- VS Code integrated terminals, search indexer, or TS server
- Windows Defender real-time scanning during bulk file extraction

### Safe Cleanup Procedure (Never Touches `data/store.db` or `.env`)

```powershell
# 1. Stop any running Node / esbuild processes
Get-Process node, esbuild -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Sleep -Seconds 2

# 2. Confirm no data/ files are targeted — remove ONLY node_modules folders
if (Test-Path ".\node_modules") { Remove-Item ".\node_modules" -Recurse -Force }
foreach ($dir in @(".\frontend\node_modules", ".\backend\node_modules", ".\database\node_modules")) {
  if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
}

# 3. Clear corrupted npm cache entries if needed
npm cache clean --force

# 4. Clean install using package-lock.json (installs tsx and better-sqlite3@13.2.0)
npm ci
```

If **Windows Defender** still blocks extraction, add a folder exclusion in **Windows Security → Virus & threat protection → Manage settings → Exclusions** for:
- `D:\PROJECTS - CODE FILES\Threadline - POS\node_modules`
- Your NVM directory (e.g., `%LOCALAPPDATA%\Author\nvm` or `%APPDATA%\nvm`)

---

## 4. Step 3 — Verify `better-sqlite3`, ABI Compatibility, & Database Integrity

```powershell
# Verify Node version and confirm better-sqlite3 loads cleanly
node -v
node --input-type=module -e "import Database from 'better-sqlite3'; console.log('better-sqlite3 OK:', typeof Database);"

# Run project database health & status checks (non-destructive)
npm run db:health
npm run db:status

# Run full SQLite integrity_check (read-only)
node --input-type=module -e "import Database from 'better-sqlite3'; const db = new Database('data/store.db', { readonly: true }); console.log(db.pragma('integrity_check')); db.close();"
```

Expected output:
- `better-sqlite3 OK: function`
- `{"ok":true,"dbPath":"...\\data\\store.db"}`
- `integrity_check: [ { integrity_check: 'ok' } ]`

### Fixing `NODE_MODULE_VERSION` Mismatch After Switching Node Versions

```powershell
npm rebuild better-sqlite3
# If that fails, remove node_modules cleanly (Step 2) and run:
npm ci
```

---

## 5. Only If Compilation From Source Is Forced (Fallback)

If you are on an unsupported CPU architecture (e.g., non-standard build) or behind a corporate proxy blocking prebuilt downloads, install the official Windows C++ toolchain:

1. Install **Visual Studio Build Tools** (`https://visualstudio.microsoft.com/visual-cpp-build-tools/`):
   - Select workload: **Desktop development with C++**
   - Ensure components are checked: **MSVC v143+ x64/x86 build tools** and **Windows 11 SDK**
2. Install **Python 3.12+** (from `python.org`, check *Add Python to PATH*).
3. Configure npm and rebuild in a **new** PowerShell window:

```powershell
python --version
npm config set msvs_version 2022
npm install
```

*(Again, do not use `--omit=dev` or `tsx` will be skipped!)*

---

## 6. Database Schema & Non-Destructive Migrations

- Schema & migrations run automatically and idempotently on server startup using `CREATE TABLE IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN` guarded by `PRAGMA table_info`, and `INSERT OR IGNORE`.
- Existing bills, invoices, products, customers, and users are **never** wiped or dropped.
- To run migrations manually (only after backing up `data/store.db`):
  ```powershell
  npm run db:migrate
  ```
- To restore from a backup if ever needed (stop server first):
  ```powershell
  Get-Process node -ErrorAction SilentlyContinue | Stop-Process -Force
  Copy-Item ".\data\backups\store-<timestamp>.db" ".\data\store.db" -Force
  Remove-Item ".\data\store.db-wal", ".\data\store.db-shm" -Force -ErrorAction SilentlyContinue
  npm run db:health
  ```
