# Backend Architecture & Database Schema (`backend-schema.md`)

**Application:** ThreadLine Retail POS  
**Backend Entry Point:** `/backend/server.ts`  
**Database Bootstrap:** `/database/index.ts`  
**Shared Contracts:** `/shared/types.ts`, `/shared/permissions.ts`, `/shared/dateUtils.ts`, `/shared/settingsDefaults.ts`

---

## 1. Backend Architecture Overview

The backend is implemented as a modular Express v4 application (`backend/server.ts`) running on Node.js (`tsx`). It separates responsibilities cleanly across configuration (`backend/config/`), HTTP middleware (`backend/middleware/`), services (`backend/services/`), route definitions (`backend/routes/`), controllers (`backend/controllers/`), and utility validators (`backend/utils/`), while delegating all SQLite persistence and ACID transactions to `/database/`.

### Core Architectural Guarantees
- **Security Headers & Strict CORS:** `securityHeadersMiddleware` sets `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, and `Cache-Control: no-store` on `/api/*`. `corsMiddleware` permits same-origin, `APP_URL`, and `ALLOWED_ORIGINS` without wildcard `*` on authenticated endpoints.
- **Sliding-Window Rate Limiting:** Protects `/api/auth/login` & `/api/auth/setup-admin` (`25 req / 15 min`), write mutations (`120 req / 1 min`), and general API reads (`300 req / 1 min`) per client IP with `X-RateLimit-*` and `Retry-After` headers.
- **Fail-Closed Authentication, Temporary API Keys & Granular RBAC:** All endpoints except `/api/health`, `/api/auth/status`, `/api/auth/setup-admin`, and `/api/auth/login` enforce `requireAuth` (accepting HMAC-SHA256 Bearer tokens and/or short-lived `X-API-Key` temporary keys stored only as SHA-256 hashes in `temp_api_keys`), followed by `requirePermission` / `requireAnyPermission` checks.
- **Deterministic In-Memory Caching:** `cacheService.ts` caches `settings`, `categories`, `dashboard:summary`, and range-keyed `reports:*` lookups with immediate invalidation whenever underlying entities are created, edited, or deleted.
- **Centralized Error Handling:** `apiNotFoundHandler` prevents unknown `/api/*` paths from falling through to HTML, and `errorHandler` maps `HttpError`, JSON syntax/size errors, and SQLite constraint errors cleanly without exposing stack traces, DB paths, or secrets.

---

## 2. Database Technology & Configuration

- **Engine:** SQLite 3 via `better-sqlite3` (`^13.2.0`).
- **Database File:** `process.env.DB_PATH` or `./data/store.db` (created automatically if missing; existing records preserved across deployments).
- **Connection Pragmas (`database/config/connection.ts`):**
  - `PRAGMA journal_mode = WAL;` — Concurrent non-blocking reads alongside atomic writes.
  - `PRAGMA foreign_keys = ON;` — Enforces `ON DELETE CASCADE` and `ON DELETE SET NULL`.
  - `PRAGMA busy_timeout = 5000;` — Prevents transient `SQLITE_BUSY` failures under burst traffic.
  - `PRAGMA synchronous = NORMAL;` — Balanced durability and high write throughput in WAL mode.
  - `PRAGMA cache_size = -16000;` — Allocates a 16 MB in-memory SQLite page cache.
  - `PRAGMA temp_store = MEMORY;` — Keeps temporary B-trees and `GROUP BY` sort buffers in RAM.

---

## 3. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    SETTINGS {
        INTEGER id PK
        TEXT shop_name
        TEXT shop_address
        TEXT phone
        TEXT phone2
        TEXT gstin
        TEXT currency_symbol
        REAL tax_rate
        TEXT printer_width
        TEXT theme_id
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
        TEXT created_by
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
        TEXT created_at
        TEXT last_used_at
    }

    CUSTOMERS ||--o{ BILLS : "linked to (ON DELETE SET NULL)"
    BILLS ||--|{ BILL_ITEMS : "contains (ON DELETE CASCADE)"
    PRODUCTS ||--o{ BILL_ITEMS : "referenced by (ON DELETE SET NULL)"
    INVOICES ||--|{ INVOICE_ITEMS : "contains (ON DELETE CASCADE)"
    PRODUCTS ||--o{ INVOICE_ITEMS : "referenced by (ON DELETE SET NULL)"
```

---

## 4. Schema Constraints, Indexes & Query Optimization

### 4.1 Explicit B-Tree Indexes (`database/migrations/migrations.ts`)
- `idx_users_role_active` on `users(role, is_active)`
- `idx_sales_reps_active` on `sales_representatives(is_active)`
- `idx_customers_phone` on `customers(phone)` and `idx_customers_name` on `customers(name COLLATE NOCASE)`
- `idx_products_code` on `products(product_code)`, `idx_products_category` on `products(category)`, `idx_products_qty` on `products(available_qty)`
- `idx_bills_date` on `bills(bill_date)`, `idx_bills_customer_id` on `bills(customer_id)`, `idx_bills_payment_mode` on `bills(payment_mode)`
- `idx_bills_idempotency` (partial unique index on `bills(idempotency_key) WHERE idempotency_key IS NOT NULL`)
- `idx_bill_items_bill_id` on `bill_items(bill_id)` and `idx_bill_items_product_id` on `bill_items(product_id)`
- `idx_invoices_date` on `invoices(invoice_date)`, `idx_invoices_status` on `invoices(payment_status)`, `idx_invoices_grn` on `invoices(grn_number)`
- `idx_invoices_idempotency` (partial unique index on `invoices(idempotency_key) WHERE idempotency_key IS NOT NULL`)
- `idx_invoice_items_invoice_id` on `invoice_items(invoice_id)` and `idx_invoice_items_product_id` on `invoice_items(product_id)`
- `idx_audit_logs_entity` on `audit_logs(entity_type, entity_id)` and `idx_audit_logs_created_at` on `audit_logs(created_at DESC)`
- `idx_temp_api_keys_user` on `temp_api_keys(user_id, revoked)` and `idx_temp_api_keys_expires` on `temp_api_keys(expires_at)`

### 4.2 Query Performance Optimizations
- **N+1 Elimination:** `listBills()` and `listInvoices()` batch-load all line items using single `WHERE bill_id IN (...)` and `WHERE invoice_id IN (...)` queries instead of issuing per-row item queries.
- **SQL Aggregation:** `getReportsData()` computes payment mode totals, daily sales series, and sales rep performance directly in SQLite `GROUP BY` queries.
- **Pagination Support:** `products`, `bills`, `invoices`, `customers`, and `audit-logs` accept `?page=&limit=` query parameters and return `{ ..., pagination: { page, limit, total, totalPages } }` when requested.

---

## 5. Complete REST API Reference

| Module | Method & Path | Auth / Permissions | Notes |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /api/health` | Public | Verifies SQLite connectivity (`SELECT 1`) |
| **Auth** | `GET /api/auth/status` | Public | First-run bootstrap status & branding |
| **Auth** | `POST /api/auth/setup-admin` | Public (One-time lock + `authRateLimiter`) | Claims first admin account + issues temp API key |
| **Auth** | `POST /api/auth/login` | Public (`authRateLimiter`) | Issues 12h Bearer token + short-lived temporary API key |
| **Auth** | `POST /api/auth/temp-key` | `requireAuth` | Rotates active temporary API key & revokes predecessor |
| **Auth** | `POST /api/auth/logout` | `requireAuth` | Revokes active temporary API key & records audit log |
| **Auth** | `GET /api/auth/me` | `requireAuth` | Current authenticated user |
| **Dashboard** | `GET /api/dashboard` | `requireAuth` | Cached KPIs + `StoreSettings` |
| **Settings** | `GET /api/settings` | `requireAuth` | Cached store configuration |
| **Settings** | `PUT /api/settings` | `requireAuth` + `settings`, `modifySettings` | Validates logo SVG/URLs & invalidates caches |
| **Categories** | `GET /api/categories` | `requireAuth` + `inventory\|billing\|invoices\|barcodes` | Cached list |
| **Categories** | `POST /api/categories` | `requireAuth` + `inventory` + `addProducts\|editProducts` | Creates category |
| **Categories** | `PUT /api/categories/:id` | `requireAuth` + `inventory`, `editProducts` | Renames category & cascades to products |
| **Categories** | `DELETE /api/categories/:id` | `requireAuth` + `inventory`, `deleteProducts` | Blocks delete if products reference it |
| **Customers** | `GET /api/customers` | `requireAuth` + `billing\|sales` | `?search=` and optional `?page=&limit=` |
| **Customers** | `GET /api/customers/:id` | `requireAuth` + `billing\|sales` | Single customer record |
| **Customers** | `POST /api/customers` | `requireAuth` + `billing\|sales` | Creates customer (`CUST-###`) |
| **Customers** | `PUT /api/customers/:id` | `requireAuth` + `billing\|sales` | Updates customer details |
| **Customers** | `DELETE /api/customers/:id` | `requireAuth` + `sales`, `deleteBills` | Removes customer & sets `bills.customer_id = NULL` |
| **Products** | `GET /api/products/next-code` | `requireAuth` + `inventory` | Next sequential `PRD-###` code |
| **Products** | `GET /api/products` | `requireAuth` + `billing\|inventory\|invoices\|barcodes` | Supports `?search=&category=&page=&limit=` |
| **Products** | `GET /api/products/:id` | `requireAuth` + `billing\|inventory\|invoices\|barcodes` | Single product record |
| **Products** | `POST /api/products` | `requireAuth` + `inventory`, `addProducts` | Atomic product creation + category upsert |
| **Products** | `PUT /api/products/:id` | `requireAuth` + `inventory`, `editProducts` | Atomic product update |
| **Products** | `DELETE /api/products/:id` | `requireAuth` + `inventory`, `deleteProducts` | Deletes product (bill snapshots preserved) |
| **Bills** | `GET /api/bills` | `requireAuth` + `sales` | Supports `?date=YYYY-MM-DD&search=&page=&limit=` |
| **Bills** | `GET /api/bills/:id` | `requireAuth` + `sales` | Single bill with items |
| **Bills** | `POST /api/bills` | `requireAuth` + `billing`, `createBills` | Atomic sale + rep auth + `X-Idempotency-Key` |
| **Bills** | `PUT /api/bills/:id` | `requireAuth` + `sales`, `editBills` | Updates customer & payment mode |
| **Bills** | `DELETE /api/bills/:id` | `requireAuth` + `sales`, `deleteBills` | Deletes bill & restores product quantities |
| **Invoices** | `GET /api/invoices` | `requireAuth` + `invoices` | Supports `?date=&status=&page=&limit=` |
| **Invoices** | `GET /api/invoices/:id` | `requireAuth` + `invoices` | Single invoice + GRN items |
| **Invoices** | `POST /api/invoices` | `requireAuth` + `invoices`, `addInvoices` | Atomic GRN entry + rep auth + `X-Idempotency-Key` |
| **Invoices** | `PUT /api/invoices/:id` | `requireAuth` + `invoices`, `editInvoices` | Updates supplier details, date & notes |
| **Invoices** | `POST /api/invoices/:id/pay` | `requireAuth` + `invoices`, `editInvoices` | Records partial or full settlement |
| **Invoices** | `DELETE /api/invoices/:id` | `requireAuth` + `invoices`, `deleteInvoices` | Removes invoice & logs audit snapshot |
| **Users** | `GET /api/users` / `GET /api/users/:id` | `requireAuth` + `users` | System login accounts & permissions |
| **Users** | `POST` / `PUT` / `DELETE /api/users/:id` | `requireAuth` + `users` + granular action | Guards last active admin & self-delete |
| **Sales Reps** | `GET /api/sales-reps` | `requireAuth` + `billing\|users\|invoices` | Active rep selector list |
| **Sales Reps** | `GET /api/sales-reps/manage` / `/:id` | `requireAuth` + `users` | Standalone rep directory |
| **Sales Reps** | `POST` / `PUT` / `DELETE /api/sales-reps/:id` | `requireAuth` + `users` + granular action | Billing-only rep CRUD |
| **Reports** | `GET /api/reports` | `requireAuth` + `reports` | Cached SQL-aggregated analytics (`?dateFrom=&dateTo=`) |
| **Audit Logs** | `GET /api/audit-logs` | `requireAuth` + `users\|settings\|reports` | Paginated audit trail (`?entityType=&action=&page=&limit=`) |
| **Printers** | `GET /api/printers/discover` | `requireAuth` + `billing\|barcodes\|settings\|sales` | Discovers CUPS, Windows Spooler, `/dev/usb/lp*` & probes LAN TCP printers |
| **Printers** | `POST /api/printers/test` | `requireAuth` + `billing\|barcodes\|settings` | Probes live TCP/OS spooler reachability, latency & printer status |
| **Printers** | `POST /api/printers/print` | `requireAuth` + `billing\|barcodes\|settings\|sales` | Sends ESC/POS/TSPL/ZPL buffers with `X-Idempotency-Key` 120s duplicate guard |

---

## 6. Transaction Boundaries & Duplicate Prevention

1. **Billing (`processBillTransaction`):** Checks `idempotency_key` before processing, verifies sales rep credentials inside SQLite, upserts customer metadata, merges duplicate product lines, validates live `available_qty`, calculates authoritative prices/discounts/taxes on the server, generates `BILL-YYYYMMDD-NNNN`, inserts bill + items, decrements stock with `WHERE id = ? AND available_qty >= ?`, and records an audit entry—all inside one atomic SQLite transaction.
2. **Supplier Invoices (`createInvoiceTransaction`):** Checks `idempotency_key`, verifies authorizing rep, recalculates line totals & GST against `enteredTotalValue` (`±0.05` tolerance), validates optional `productId` references, generates `GRN-YYYYMMDD-NNNN`, optionally updates product stock & cost/selling prices, and writes an audit record inside `db.transaction(...)`.
3. **Bill Deletion (`deleteBillTransaction`):** Atomically restores item quantities to `products` and logs a full JSON snapshot before removing the bill.
