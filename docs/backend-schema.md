# Backend Architecture & Database Schema (`backend-schema.md`)

**Application:** ThreadLine Retail POS (`v1.2.0`)  
**Backend Entry Points:** [`backend/server.ts`](../backend/server.ts) (Express) · [`backend/worker.ts`](../backend/worker.ts) (Cloudflare Workers)  
**Database Bootstrap & D1 Migrations:** [`database/index.ts`](../database/index.ts) · [`database/migrations/`](../database/migrations/)  
**Shared Contracts:** [`shared/types.ts`](../shared/types.ts), [`shared/permissions.ts`](../shared/permissions.ts), [`shared/dateUtils.ts`](../shared/dateUtils.ts), [`shared/settingsDefaults.ts`](../shared/settingsDefaults.ts)

---

## 1. Backend Architecture Overview

The backend is implemented as a modular Express v4 application (`backend/server.ts`) running on Node.js via `tsx`. It separates configuration (`backend/config/`), HTTP security/rate-limiting/auth middleware (`backend/middleware/`), services (`backend/services/`), route definitions (`backend/routes/`), controllers (`backend/controllers/`), and request validators (`backend/utils/`), delegating all SQLite persistence and ACID transactions to `/database/`.

### Core Architectural Guarantees
- **Security Headers & Strict CORS:** `securityHeadersMiddleware` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Cache-Control: no-store` on `/api/*`. `corsMiddleware` permits same-origin, `APP_URL`, and `ALLOWED_ORIGINS` without wildcard `*`.
- **Sliding-Window Rate Limiting:** Protects `/api/auth/login` & `/api/auth/setup-admin` (`25 req / 15 min`), write mutations (`120 req / 1 min`), and general API reads (`300 req / 1 min`) per client IP with `X-RateLimit-*` and `Retry-After` headers.
- **Fail-Closed Auth, Temporary API Keys & Granular RBAC:** All endpoints except `/api/health`, `/api/auth/status`, `/api/auth/setup-admin`, and `/api/auth/login` enforce `requireAuth` (HMAC-SHA256 Bearer tokens and/or SHA-256-hashed temporary `X-API-Key` credentials stored in `temp_api_keys`), followed by `requirePermission` / `requireAnyPermission`.
- **Deterministic In-Memory Caching:** `cacheService.ts` caches `settings` (`60s`), `categories` (`60s`), `dashboard:summary` (`15s`), and date-range `reports:*` (`30s`) with immediate invalidation on every write (`invalidateAnalyticsCaches()`).
- **Centralized Error Handling:** `apiNotFoundHandler` prevents unknown `/api/*` paths from returning HTML, and `errorHandler` maps validation, JSON, and SQLite constraint errors cleanly without leaking internals.
- **Cloudflare Workers Runtime (`backend/worker.ts` + `backend/src/`):** Mirrors the Express `/api/*` contract using pure Web Standards (`Request`/`Response`, `crypto.subtle` PBKDF2-SHA256 & HMAC-SHA256), atomic D1 `db.batch([...])` transactions with `CHECK (>= 0)` rollback guards, KV caching (`CACHE_KV`), 5-tier distributed rate limiting (`RATE_LIMIT_KV` + optional native `RL_*` bindings + `rate_limit_violations` audit table), trusted `CF-Connecting-IP` extraction, and a daily cleanup cron (`0 3 * * *`). See [`CLOUDFLARE_ARCHITECTURE.md`](./CLOUDFLARE_ARCHITECTURE.md).

---

## 2. Database Engine & Configuration

- **Engine:** SQLite 3 via `better-sqlite3` (`^13.2.0`), storing data at `process.env.DB_PATH` or `./data/store.db`.
- **Connection Pragmas (`database/config/connection.ts`):** `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, `synchronous = NORMAL`, `cache_size = -16000` (16 MB), `temp_store = MEMORY`.
- **Schema & Migrations:** `ensureSchema(db)` creates all **15 tables**, `runMigrations(db)` runs safe additive `ALTER TABLE` and index checks, and `seedDefaultSettings(db)` initializes `settings` row `1`.

---

## 3. Entity Relationship Diagram (15 Tables)

```mermaid
erDiagram
    SETTINGS {
        INTEGER id PK
        TEXT shop_name
        TEXT gstin
        TEXT currency_symbol
        REAL tax_rate
        TEXT printer_width
        TEXT theme_id
        TEXT font_id
        INTEGER low_stock_threshold
    }

    USERS {
        INTEGER id PK
        TEXT full_name
        TEXT username UK
        TEXT password_hash
        TEXT role
        TEXT sales_rep_name
        TEXT sales_password_hash
        INTEGER is_active
        TEXT permissions_json
    }

    SALES_REPRESENTATIVES {
        INTEGER id PK
        TEXT full_name
        TEXT rep_name UK
        TEXT password_hash
        INTEGER is_active
    }

    CUSTOMERS {
        INTEGER id PK
        TEXT customer_code UK
        TEXT name
        TEXT phone
        TEXT address
    }

    CATEGORIES {
        INTEGER id PK
        TEXT name UK
        TEXT description
    }

    PRODUCTS {
        INTEGER id PK
        TEXT product_code
        TEXT barcode UK
        TEXT name
        TEXT category
        TEXT size
        TEXT colour
        REAL purchase_price
        REAL selling_price
        REAL offer_rate
        TEXT gst_rate
        INTEGER gst_inclusive
        INTEGER available_qty
        INTEGER min_stock_level
    }

    BILLS {
        INTEGER id PK
        TEXT bill_number UK
        TEXT bill_date
        TEXT bill_timestamp
        INTEGER customer_id FK
        TEXT customer_name
        REAL subtotal
        REAL tax_amount
        REAL discount_amount
        REAL total_amount
        REAL returned_amount
        TEXT payment_mode
        INTEGER sales_rep_id
        TEXT sales_rep_name
        TEXT idempotency_key UK
        TEXT created_by
    }

    BILL_ITEMS {
        INTEGER id PK
        INTEGER bill_id FK
        INTEGER product_id FK
        TEXT barcode
        TEXT product_name
        TEXT category
        TEXT gst_rate
        REAL rate
        INTEGER quantity
        INTEGER returned_qty
        REAL amount
    }

    RETURNS {
        INTEGER id PK
        TEXT return_bill_number UK
        TEXT return_date
        TEXT return_timestamp
        TEXT return_type
        INTEGER adjust_original_bill
        INTEGER original_bill_id FK
        TEXT original_bill_number
        INTEGER customer_id FK
        REAL total_return_amount
        TEXT refund_mode
        TEXT reason
        TEXT idempotency_key UK
    }

    RETURN_ITEMS {
        INTEGER id PK
        INTEGER return_id FK
        INTEGER original_bill_id FK
        INTEGER original_bill_item_id FK
        INTEGER product_id FK
        TEXT barcode
        TEXT product_name
        REAL rate
        INTEGER quantity
        REAL amount
    }

    INVOICES {
        INTEGER id PK
        TEXT invoice_number UK
        TEXT grn_number
        TEXT invoice_date
        TEXT supplier_name
        REAL total_value
        REAL entered_total_value
        REAL paid_amount
        TEXT payment_status
        TEXT authorized_rep_name
        TEXT idempotency_key UK
    }

    INVOICE_ITEMS {
        INTEGER id PK
        INTEGER invoice_id FK
        INTEGER product_id FK
        TEXT barcode
        TEXT product_name
        INTEGER quantity
        REAL unit_cost
        REAL selling_rate
        TEXT gst_rate
        REAL line_total
    }

    DAILY_ACCOUNTS {
        TEXT date PK
        REAL opening_balance
        REAL expenses
        TEXT denoms_json
        TEXT updated_by
        TEXT updated_at
    }

    AUDIT_LOGS {
        INTEGER id PK
        TEXT action
        TEXT entity_type
        TEXT entity_id
        INTEGER actor_id
        TEXT actor_name
        TEXT details_json
        TEXT created_at
    }

    TEMP_API_KEYS {
        INTEGER id PK
        TEXT key_hash UK
        INTEGER user_id
        TEXT username
        TEXT role
        TEXT expires_at
        INTEGER revoked
    }

    CUSTOMERS ||--o{ BILLS : "linked to"
    BILLS ||--|{ BILL_ITEMS : "contains (CASCADE)"
    PRODUCTS ||--o{ BILL_ITEMS : "referenced by"
    BILLS ||--o{ RETURNS : "referenced by"
    RETURNS ||--|{ RETURN_ITEMS : "contains (CASCADE)"
    BILL_ITEMS ||--o{ RETURN_ITEMS : "returned via (CASCADE)"
    INVOICES ||--|{ INVOICE_ITEMS : "contains (CASCADE)"
    PRODUCTS ||--o{ INVOICE_ITEMS : "referenced by"
```

---

## 4. Schema Indexes & Query Optimization

### 4.1 Explicit B-Tree & Partial Unique Indexes (`database/migrations/migrations.ts`)
- `idx_users_role_active`, `idx_sales_reps_active`
- `idx_customers_phone`, `idx_customers_name`
- `idx_products_code`, `idx_products_category`, `idx_products_qty`
- `idx_bills_date`, `idx_bills_customer_id`, `idx_bills_payment_mode`, `idx_bills_idempotency`
- `idx_bill_items_bill_id`, `idx_bill_items_product_id`
- `idx_returns_date`, `idx_returns_original_bill`, `idx_returns_idempotency`
- `idx_return_items_return_id`, `idx_return_items_bill_item_id`
- `idx_invoices_date`, `idx_invoices_status`, `idx_invoices_grn`, `idx_invoices_idempotency`
- `idx_invoice_items_invoice_id`, `idx_invoice_items_product_id`
- `idx_audit_logs_entity`, `idx_audit_logs_created_at`
- `idx_temp_api_keys_user`, `idx_temp_api_keys_expires`

### 4.1b Cloudflare D1 Composite Indexes (`database/migrations/0002_cloudflare_enhancements.sql`)
- `rate_limit_violations` table for abuse auditing (30-day cron retention).
- `idx_bills_date_payment`, `idx_bills_date_rep`, `idx_returns_date_mode`, `idx_returns_date_type`, `idx_invoices_date_status`, `idx_products_category_qty`, `idx_bill_items_barcode_bill`, `idx_temp_api_keys_hash_active`.

### 4.2 Transaction Boundaries & Duplicate Prevention
1. **Billing (`processBillTransaction`):** Checks `idempotency_key`, verifies active sales rep `scrypt` password, upserts customer metadata, validates live `available_qty`, calculates authoritative prices/discounts/taxes, generates `BILL-YYYYMMDD-NNNN`, inserts bill + items, decrements stock atomically, and logs an audit entry.
2. **Returns & Cash Refunds (`processReturnTransaction`):** Checks `idempotency_key`, verifies sales rep password, validates remaining eligible quantities (`quantity - returned_qty`) on `bill_items`, inserts `returns` + `return_items`, restores `products.available_qty` (for `product_return`), updates `bill_items.returned_qty` and `bills.returned_amount` (when `adjustOriginalBill` is enabled), and writes an audit log.
3. **Supplier Invoices (`createInvoiceTransaction`):** Checks `idempotency_key`, verifies authorizing rep, reconciles line totals & GST against `enteredTotalValue`, generates `GRN-YYYYMMDD-NNNN`, optionally increments inventory stock/costs, and writes an audit record.
4. **Bill Deletion (`deleteBillTransaction`):** Atomically restores item quantities to `products` and logs a full JSON snapshot before removing the bill.

> See [`API_DOCUMENTATION.md`](../API_DOCUMENTATION.md) for the complete REST endpoint catalog, [`DATABASE.md`](../DATABASE.md) for SQL inspection and backups, and [`CLOUDFLARE_ARCHITECTURE.md`](./CLOUDFLARE_ARCHITECTURE.md) / [`CLOUDFLARE_DEPLOYMENT.md`](./CLOUDFLARE_DEPLOYMENT.md) for D1 & Workers details.
