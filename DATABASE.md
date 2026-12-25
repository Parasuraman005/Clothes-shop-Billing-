# Database Guide (`DATABASE.md`)

**Application:** ThreadLine Retail POS  
**Engine:** SQLite 3 via `better-sqlite3` (`^13.2.0`)  
**Connection & Pragmas:** [`database/config/connection.ts`](./database/config/connection.ts)  
**Bootstrap Entry:** [`database/index.ts`](./database/index.ts)

---

## 1. How the Database Connects & Runs

There is **no external database server to install or start**. SQLite runs embedded inside the Node.js backend process (`backend/server.ts`) and persists data to a single file on disk.

When `database/index.ts` is imported at server startup:
1. `database/config/connection.ts` reads `process.env.DB_PATH` (defaulting to `./data/store.db`), creates parent directories if missing, and opens the SQLite database.
2. Production-tuned PRAGMAs are applied:
   - `PRAGMA journal_mode = WAL;` — Enables concurrent reads while writing.
   - `PRAGMA foreign_keys = ON;` — Enforces referential integrity (`CASCADE` / `SET NULL`).
   - `PRAGMA busy_timeout = 5000;` — Waits up to 5 seconds before returning `SQLITE_BUSY`.
   - `PRAGMA synchronous = NORMAL;` — High write speed with WAL durability.
   - `PRAGMA cache_size = -16000;` — Allocates a ~16 MB page cache.
   - `PRAGMA temp_store = MEMORY;` — Stores temporary sort tables in RAM.
3. `ensureSchema(db)` creates all 15 tables if they do not exist.
4. `runMigrations(db)` runs safe, idempotent `ALTER TABLE` column checks, backfills, and `CREATE INDEX IF NOT EXISTS` statements.
5. `seedDefaultSettings(db)` ensures row `id = 1` exists in `settings`. (Optional 12-item sample catalog seeding is triggered on first admin registration via `POST /api/auth/setup-admin` with `seedSampleCatalog: true`.)
6. On `SIGINT` or `SIGTERM`, `closeDatabase()` runs `PRAGMA wal_checkpoint(TRUNCATE)` and cleanly closes `db`.

> **Important:** Because `better-sqlite3` writes to `./data/store.db` (plus `-wal` and `-shm` sidecar files while running), never delete `data/store.db` if you want to keep your store records, and always run only **one** Node.js backend instance against the same `.db` file.

---

## 2. Schema Overview (15 Tables)

| Table | Primary Purpose | Key Columns & Relationships |
| :--- | :--- | :--- |
| `settings` | Store configuration (single row `id = 1`) | `shop_name`, `gstin`, `currency_symbol`, `tax_rate`, `printer_width`, `low_stock_threshold`, `theme_id`, `font_id`, `printer_config_json`, `receipt_config_json`, `page_config_json`, `shortcuts_json` |
| `users` | System login accounts & RBAC permissions | `username` (`UNIQUE NOCASE`), `password_hash` (`scrypt`), `role` (`admin` \| `manager` \| `sales_rep`), `sales_rep_name`, `sales_password_hash`, `is_active`, `permissions_json` |
| `sales_representatives` | Cashier/sales rep authorization identities | `full_name`, `rep_name` (`UNIQUE NOCASE`), `password_hash` (`scrypt`), `is_active` |
| `customers` | Customer directory | `customer_code` (`UNIQUE`, e.g. `CUST-001`), `name`, `phone`, `address` |
| `categories` | Apparel product categories | `name` (`UNIQUE NOCASE`), `description` |
| `products` | Clothing SKUs & live stock counts | `product_code` (`PRD-###`), `barcode` (`UNIQUE`), `name`, `category`, `size`, `colour`, `brand`, `purchase_price`, `selling_price`, `offer_rate`, `gst_rate`, `gst_inclusive`, `available_qty`, `min_stock_level` |
| `invoices` | Supplier purchase invoices & GRNs | `invoice_number` (`UNIQUE`), `grn_number`, `invoice_date`, `supplier_name`, `total_value`, `entered_total_value`, `paid_amount`, `payment_status` (`paid` \| `pending` \| `partial`), `idempotency_key` |
| `invoice_items` | Purchased line items linked to invoices | `invoice_id` -> `invoices(id)` (`CASCADE`), `product_id` -> `products(id)` (`SET NULL`), `quantity`, `unit_cost`, `selling_rate`, `gst_rate`, `line_total` |
| `bills` | Completed POS sales receipts | `bill_number` (`UNIQUE`), `bill_date`, `bill_timestamp`, `customer_id` -> `customers(id)`, `subtotal`, `tax_amount`, `discount_amount`, `total_amount`, `returned_amount`, `payment_mode` (`Cash` \| `UPI` \| `Card`), `sales_rep_id`, `idempotency_key` |
| `bill_items` | Sold line items & returned quantity tracking | `bill_id` -> `bills(id)` (`CASCADE`), `product_id` -> `products(id)`, `rate`, `quantity`, `returned_qty`, `amount` |
| `returns` | Product returns & cash refunds | `return_bill_number` (`UNIQUE`), `return_date`, `return_type` (`product_return` \| `cash_refund`), `adjust_original_bill`, `original_bill_id` -> `bills(id)`, `total_return_amount`, `refund_mode`, `reason`, `idempotency_key` |
| `return_items` | Returned line items linked to original bill items | `return_id` -> `returns(id)` (`CASCADE`), `original_bill_id` -> `bills(id)`, `original_bill_item_id` -> `bill_items(id)`, `product_id` -> `products(id)`, `rate`, `quantity`, `amount` |
| `daily_accounts` | Daily cash reconciliation & expenses | `date` (`PRIMARY KEY`, `YYYY-MM-DD`), `opening_balance`, `expenses`, `denoms_json`, `updated_by`, `updated_at` |
| `audit_logs` | Immutable action trail | `action`, `entity_type`, `entity_id`, `actor_id`, `actor_name`, `details_json`, `created_at` |
| `temp_api_keys` | Hashed short-lived API keys | `key_hash` (`UNIQUE` SHA-256), `user_id`, `username`, `role`, `expires_at`, `revoked`, `last_used_at` |
| `rate_limit_violations` *(D1 migration `0002`)* | Abuse & rate-limit audit log (Cloudflare Worker) | `tier`, `client_key`, `ip_address`, `user_id`, `path`, `method`, `blocked_until`, `hit_count`, `created_at` (auto-purged after 30 days by daily cron) |

---

## 3. Models, Migrations & Seeding Workflow

- **Database Row Models:** [`database/models/index.ts`](./database/models/index.ts) defines explicit TypeScript interfaces for all 15 SQLite tables.
- **Running migrations:** Migrations run **automatically** every time the backend boots (`backend/server.ts`), or manually via [`database/package.json`](./database/package.json) & [`database/cli.ts`](./database/cli.ts):
  ```bash
  # Recommended root workspace scripts (non-destructive)
  npm run db:health
  npm run db:status

  # Run read-only SQLite integrity verification
  node --input-type=module -e "import Database from 'better-sqlite3'; const db = new Database('./data/store.db', { readonly: true }); console.log(db.pragma('integrity_check')); db.close();"

  # Run idempotent migrations manually (back up data/store.db first)
  npm run db:migrate
  ```
- **Windows `better-sqlite3` & `EPERM` Troubleshooting:** See [`SQLITE_WINDOWS_FIX.md`](./SQLITE_WINDOWS_FIX.md).
- **Adding a new migration:**
  1. Add new tables or columns to `database/schema/schema.ts` for fresh installs (and update `database/models/index.ts`).
  2. Add an idempotent `getCols(db, 'table_name')` check and `ALTER TABLE` / `CREATE INDEX IF NOT EXISTS` block inside `runMigrations(db)` in `database/migrations/migrations.ts`.
  3. Run `npm run db:migrate` or restart the backend (`npm run dev`).

---

## 4. Inspecting & Managing Records in VS Code

### Option A: VS Code Extension (Visual Table Viewer)
1. Install the **SQLite Viewer** (`qwtel.sqlite-viewer`) or **SQLite** (`alexcvzz.vscode-sqlite`) extension in VS Code.
2. In the VS Code Explorer, click `data/store.db` (if using SQLite Viewer, tables open immediately in read-only grid view; avoid editing the file while the backend server is actively writing, or use SQL queries via Option B).

### Option B: `sqlite3` CLI in the VS Code Integrated Terminal
If `sqlite3` is installed (`sudo apt install sqlite3` on Debian/Ubuntu or `brew install sqlite` on macOS):

```bash
# Open interactive SQLite shell
sqlite3 data/store.db
```

Useful read/write SQLite commands (inside `sqlite3 data/store.db` or via Node):

```sql
-- List all tables
.tables

-- Pretty print columns
.headers on
.mode column

-- VIEW records
SELECT id, product_code, barcode, name, selling_price, available_qty FROM products LIMIT 20;
SELECT id, bill_number, bill_date, customer_name, total_amount, payment_mode FROM bills ORDER BY id DESC LIMIT 10;
SELECT * FROM daily_accounts ORDER BY date DESC LIMIT 10;

-- INSERT a category manually
INSERT INTO categories (name, description, created_at)
VALUES ('Footwear', 'Casual and formal footwear', datetime('now'));

-- UPDATE product stock quantity
UPDATE products SET available_qty = 25, updated_at = datetime('now') WHERE barcode = '890100100101';

-- DELETE a test category safely
DELETE FROM categories WHERE name = 'Footwear';
```

### Option C: Using Node.js + `better-sqlite3` Directly (No Extra CLI Needed)
Since `better-sqlite3` is already installed in `node_modules/`, you can inspect or update records from the VS Code terminal even without the `sqlite3` system binary:

```bash
node -e "const Database = require('better-sqlite3'); const db = new Database('./data/store.db'); console.table(db.prepare('SELECT id, username, role, is_active FROM users').all()); db.close();"
```

---

## 5. Safe Online Backups

Because the database uses **WAL mode**, never just copy `store.db` alone while the server is running (recent writes may still sit in `store.db-wal`). Always create a consistent snapshot:

```bash
# Using sqlite3 CLI (safe while server is running)
sqlite3 data/store.db ".backup 'data/store-backup.db'"
```

Or using `better-sqlite3`'s native `.backup()` API in Node.js (cross-platform, safe while running):

```bash
node -e "const Database = require('better-sqlite3'); const db = new Database('./data/store.db'); db.backup('./data/store-backup-' + Date.now() + '.db').then(() => { console.log('Backup complete'); db.close(); });"
```

Or on Windows PowerShell when the server is stopped (copying all WAL sidecar files together):

```powershell
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
New-Item -ItemType Directory -Force -Path ".\data\backups" | Out-Null
Copy-Item ".\data\store.db" ".\data\backups\store-$stamp.db"
if (Test-Path ".\data\store.db-wal") { Copy-Item ".\data\store.db-wal" ".\data\backups\store-$stamp.db-wal" }
if (Test-Path ".\data\store.db-shm") { Copy-Item ".\data\store.db-shm" ".\data\backups\store-$stamp.db-shm" }
```

---

## 6. Cloudflare D1 Migrations, Seeds & Read-Only Export

For **Cloudflare Workers + D1** deployments, versioned SQL files live alongside the existing `better-sqlite3` layer (without modifying `./data/store.db`):

- **Forward migrations:** `database/migrations/0001_initial_schema.sql` (15 core tables + 28 indexes) and `database/migrations/0002_cloudflare_enhancements.sql` (`rate_limit_violations` table + 8 composite reporting/lookup indexes).
- **Rollback scripts:** `database/migrations/rollbacks/0001_initial_schema.down.sql` and `0002_cloudflare_enhancements.down.sql` (stored under `rollbacks/` so Wrangler ignores them during forward applies).
- **Idempotent seeds:** `database/seed/0001_seed_defaults.sql` and `database/seed/0002_seed_sample_products.sql`.
- **Read-only live data exporter (`database/scripts/export-to-d1.ts`):**
  ```bash
  # Exports ./data/store.db -> database/exports/d1-data-import.sql (gitignored)
  # Excludes ephemeral temp_api_keys unless --include-temp-keys is passed
  npm run cf:export-d1
  ```
- **D1 atomicity & auth cutover:** D1 writes use `db.batch([...])` paired with SQLite `CHECK (>= 0)` rollback guards (`d1BillingService.ts`). Imported legacy Node `scrypt` password hashes fail closed on Workers until reset to `PBKDF2-SHA256` via `ADMIN_PASSCODE` bootstrap (see [`docs/CLOUDFLARE_DEPLOYMENT.md`](./docs/CLOUDFLARE_DEPLOYMENT.md)).
