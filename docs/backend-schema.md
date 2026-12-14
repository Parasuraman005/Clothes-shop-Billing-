# Backend Architecture & Database Schema (`backend-schema.md`)

**Application:** ThreadLine Retail POS  
**Backend Entry Point:** `/server.ts`  
**Modules:** `/server/auth.ts`, `/server/db.ts`  

---

## 1. Backend Architecture Overview

The backend is implemented as a modular Express v4 application (`server.ts`) running on Node.js via `tsx`. It exposes a JSON REST API under `/api/*`, delegates authentication and RBAC enforcement to `server/auth.ts`, and encapsulates all database schema creation, seeding, queries, and ACID transactions in `server/db.ts`.

### Key Processing Principles
- **Fail-Closed Middleware:** All routes except `/api/health`, `/api/auth/status`, `/api/auth/setup-admin`, and `/api/auth/login` pass through `requireAuth` before reaching route handlers.
- **Permission Gating:** Module routes enforce `requirePermission(moduleKey)` so non-admin roles cannot bypass UI restrictions via direct HTTP calls.
- **Atomic Transactions:** Inventory-affecting operations (`processBillTransaction`, `deleteBillTransaction`, `createInvoiceTransaction`, `payInvoiceTransaction`, `setupInitialAdmin`, `updateSettings`) execute inside `db.transaction(...)` blocks.

---

## 2. Database Technology & Configuration

- **Engine:** SQLite 3 via `better-sqlite3` (`^13.2.0`).
- **Database File:** `data/store.db` (directory created automatically on boot if absent).
- **Pragmas Enabled (`server/db.ts`):**
  - `PRAGMA journal_mode = WAL;` — Enables Write-Ahead Logging for higher read/write concurrency and crash resilience.
  - `PRAGMA foreign_keys = ON;` — Enforces relational integrity and `ON DELETE CASCADE` / `ON DELETE SET NULL` behaviors.

---

## 3. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    SETTINGS {
        INTEGER id PK
        TEXT shop_name
        TEXT shop_address
        TEXT phone
        TEXT gstin
        TEXT currency_symbol
        REAL tax_rate
        TEXT printer_width
        TEXT receipt_footer
        INTEGER low_stock_threshold
    }

    USERS {
        INTEGER id PK
        TEXT full_name
        TEXT username UK
        TEXT password_hash
        TEXT role
        TEXT phone
        TEXT email
        INTEGER is_active
        TEXT permissions_json
        TEXT created_at
        TEXT updated_at
    }

    PRODUCTS {
        INTEGER id PK
        TEXT barcode UK
        TEXT name
        TEXT category
        TEXT size
        TEXT colour
        TEXT brand
        REAL purchase_price
        REAL selling_price
        INTEGER available_qty
        INTEGER min_stock_level
        TEXT created_at
        TEXT updated_at
    }

    BILLS {
        INTEGER id PK
        TEXT bill_number UK
        TEXT bill_date
        TEXT bill_timestamp
        TEXT customer_name
        TEXT customer_phone
        TEXT customer_address
        REAL subtotal
        REAL tax_amount
        REAL discount_amount
        REAL total_amount
        TEXT payment_mode
        INTEGER sales_rep_id FK
        TEXT sales_rep_name
        TEXT created_by
    }

    BILL_ITEMS {
        INTEGER id PK
        INTEGER bill_id FK
        INTEGER product_id FK
        TEXT barcode
        TEXT product_name
        TEXT size
        TEXT colour
        REAL rate
        INTEGER quantity
        REAL amount
    }

    INVOICES {
        INTEGER id PK
        TEXT invoice_number UK
        TEXT invoice_date
        TEXT supplier_name
        TEXT supplier_phone
        REAL total_value
        REAL paid_amount
        TEXT payment_status
        TEXT notes
        TEXT created_by
        TEXT created_at
    }

    INVOICE_ITEMS {
        INTEGER id PK
        INTEGER invoice_id FK
        INTEGER product_id FK
        TEXT barcode
        TEXT product_name
        INTEGER quantity
        REAL unit_cost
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

    USERS ||--o{ BILLS : "authorizes (sales_rep_id)"
    BILLS ||--|{ BILL_ITEMS : "contains (ON DELETE CASCADE)"
    PRODUCTS ||--o{ BILL_ITEMS : "referenced by (ON DELETE SET NULL)"
    INVOICES ||--|{ INVOICE_ITEMS : "contains (ON DELETE CASCADE)"
    PRODUCTS ||--o{ INVOICE_ITEMS : "linked to (ON DELETE SET NULL)"
```

---

## 4. Complete Database Schema

### 4.1 `settings` (Singleton Configuration Row)
Enforces `id = 1` via `CHECK (id = 1)`. Seeded automatically on first boot.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY CHECK (id = 1)` | Singleton identifier (`1`) |
| `shop_name` | `TEXT` | `NOT NULL` | Displayed in global header and receipts |
| `shop_address` | `TEXT` | `NOT NULL` | Displayed beneath shop name and on receipts |
| `phone` | `TEXT` | `NOT NULL` | Store contact telephone |
| `gstin` | `TEXT` | `NOT NULL` | Tax registration identifier |
| `currency_symbol` | `TEXT` | `NOT NULL` | Currency symbol (default `'₹'`) |
| `tax_rate` | `REAL` | `NOT NULL DEFAULT 0` | Percentage tax applied at checkout (clamped `0..50`) |
| `printer_width` | `TEXT` | `NOT NULL DEFAULT '80mm'` | `'80mm'` or `'58mm'` |
| `receipt_footer` | `TEXT` | `NOT NULL` | Footer note printed on thermal receipts |
| `low_stock_threshold` | `INTEGER` | `NOT NULL DEFAULT 5` | Default low-stock count threshold (`1..100`) |

### 4.2 `users`
Stores administrators, store managers, and sales representatives.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Unique user ID |
| `full_name` | `TEXT` | `NOT NULL` | Display name |
| `username` | `TEXT` | `NOT NULL UNIQUE COLLATE NOCASE` | Case-insensitive unique login username |
| `password_hash` | `TEXT` | `NOT NULL` | Format `<16-byte-hex-salt>:<64-byte-scrypt-hex>` |
| `role` | `TEXT` | `NOT NULL CHECK (role IN ('admin', 'manager', 'sales_rep'))` | Account role |
| `phone` | `TEXT` | `NOT NULL DEFAULT ''` | Contact phone |
| `email` | `TEXT` | `NOT NULL DEFAULT ''` | Contact email |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1` | `1` = Active, `0` = Deactivated |
| `permissions_json` | `TEXT` | `NOT NULL` | JSON object of boolean flags for 8 modules |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 timestamp |
| `updated_at` | `TEXT` | `NOT NULL` | ISO 8601 timestamp |

### 4.3 `products`
Stores garment SKUs, pricing, and live inventory stock.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `INTEGER` | `PRIMARY KEY AUTOINCREMENT` | Unique product ID |
| `barcode` | `TEXT` | `NOT NULL UNIQUE` | Unique product barcode (Code 128B compatible) |
| `name` | `TEXT` | `NOT NULL` | Garment name |
| `category` | `TEXT` | `NOT NULL` | Apparel category (Shirts, Trousers & Denim, etc.) |
| `size` | `TEXT` | `NOT NULL` | Garment size (`S`, `M`, `L`, `32`, `Free Size`, etc.) |
| `colour` | `TEXT` | `NOT NULL` | Garment colour |
| `brand` | `TEXT` | `NOT NULL DEFAULT ''` | Brand or label |
| `purchase_price` | `REAL` | `NOT NULL` | Cost price per unit |
| `selling_price` | `REAL` | `NOT NULL` | Retail selling rate per unit |
| `available_qty` | `INTEGER` | `NOT NULL DEFAULT 0` | Current stock count |
| `min_stock_level` | `INTEGER` | `NOT NULL DEFAULT 5` | Per-SKU low stock threshold |
| `created_at` | `TEXT` | `NOT NULL` | ISO 8601 timestamp |
| `updated_at` | `TEXT` | `NOT NULL` | ISO 8601 timestamp |

### 4.4 `bills` & `bill_items`
Stores completed POS transactions and itemized garment line records.

**`bills` columns:** `id` (PK), `bill_number` (`UNIQUE`, format `BILL-YYYYMMDD-NNNN`), `bill_date` (`YYYY-MM-DD`), `bill_timestamp` (ISO 8601), `customer_name`, `customer_phone`, `customer_address`, `subtotal`, `tax_amount`, `discount_amount`, `total_amount`, `payment_mode` (`'Cash' | 'UPI' | 'Card'`), `sales_rep_id`, `sales_rep_name`, `created_by`.

**`bill_items` columns:** `id` (PK), `bill_id` (`REFERENCES bills(id) ON DELETE CASCADE`), `product_id` (`REFERENCES products(id) ON DELETE SET NULL`), `barcode`, `product_name`, `size`, `colour`, `rate`, `quantity`, `amount`.

> **Design Note:** Product metadata (`barcode`, `product_name`, `size`, `colour`, `rate`) is snapshotted into `bill_items` at sale time so historical bills remain intact even if a catalog product is later edited or deleted (`ON DELETE SET NULL`).

### 4.5 `invoices` & `invoice_items`
Stores supplier purchase invoices and inward stock lines.

**`invoices` columns:** `id` (PK), `invoice_number` (`UNIQUE`), `invoice_date` (`YYYY-MM-DD`), `supplier_name`, `supplier_phone`, `total_value`, `paid_amount`, `payment_status` (`'paid' | 'pending' | 'partial'`), `notes`, `created_by`, `created_at`.

**`invoice_items` columns:** `id` (PK), `invoice_id` (`REFERENCES invoices(id) ON DELETE CASCADE`), `product_id` (`REFERENCES products(id) ON DELETE SET NULL`), `barcode`, `product_name`, `quantity`, `unit_cost`, `line_total`.

### 4.6 `audit_logs`
Immutable trail of sensitive mutations (`SETTINGS_UPDATED`, `INITIAL_ADMIN_CLAIMED`, `USER_CREATED`, `USER_UPDATED`, `USER_DELETED`, `PRODUCT_CREATED`, `PRODUCT_UPDATED`, `PRODUCT_DELETED`, `BILL_CREATED`, `BILL_DELETED_STOCK_RESTORED`, `INVOICE_CREATED`, `INVOICE_PAYMENT_RECORDED`, `INVOICE_DELETED`).

**Columns:** `id` (PK), `action`, `entity_type`, `entity_id`, `actor_id`, `actor_name`, `details_json`, `created_at`.

---

## 5. Authentication & Authorization Architecture

1. **Token Structure (`server/auth.ts`):** `<base64url(payload)>.<base64url(hmac_sha256_sig)>`
   - Payload: `{ uid: number, username: string, role: UserRole, exp: number }`, where `exp` is `Date.now() + 12 hours`.
2. **`requireAuth` Middleware:**
   - Parses `Authorization: Bearer <token>`.
   - Validates HMAC signature using `timingSafeEqual` and checks expiration.
   - If `uid === 0` and `process.env.ADMIN_PASSCODE` is configured, attaches a virtual `admin` session; otherwise fetches the user from SQLite and verifies `isActive === true`.
3. **`requirePermission(permission)` Middleware:**
   - Permits `role === 'admin'` unconditionally or checks `user.permissions[permission] === true`; otherwise returns `403 Forbidden`.

---

## 6. REST API Endpoints Reference

| Method & Path | Auth / Permission | Request Body / Query | Response (`200` / `201`) |
| :--- | :--- | :--- | :--- |
| `GET /api/health` | Public | — | `{ ok: true }` |
| `GET /api/auth/status` | Public | — | `{ needsAdminSetup: boolean, shopName: string }` |
| `POST /api/auth/setup-admin` | Public (One-time lock) | `{ fullName, username, password, seedSampleCatalog }` | `{ token, user }` (`201`) |
| `POST /api/auth/login` | Public | `{ username, password }` | `{ token, user }` |
| `GET /api/auth/me` | `requireAuth` | — | `{ user }` |
| `GET /api/dashboard` | `requireAuth` | — | `{ summary: DashboardSummary, settings: StoreSettings }` |
| `GET /api/settings` | `requireAuth` | — | `{ settings: StoreSettings }` |
| `PUT /api/settings` | `requireAuth` + `settings` | `StoreSettings` | `{ settings: StoreSettings }` |
| `GET /api/products` | `requireAuth` | `?search=...` | `{ products: Product[] }` |
| `POST /api/products` | `requireAuth` + `inventory` | Product fields | `{ product: Product }` (`201`) |
| `PUT /api/products/:id` | `requireAuth` + `inventory` | Product fields | `{ product: Product }` |
| `DELETE /api/products/:id` | `requireAuth` + `inventory` | — | `{ ok: true }` |
| `GET /api/sales-reps` | `requireAuth` + `billing` | — | `{ salesReps: SalesRepOption[] }` |
| `GET /api/bills` | `requireAuth` + `sales` | `?date=YYYY-MM-DD&search=...` | `{ bills: Bill[] }` |
| `GET /api/bills/:id` | `requireAuth` + `sales` | — | `{ bill: Bill }` |
| `POST /api/bills` | `requireAuth` + `billing` | `{ customerName, customerPhone, customerAddress, paymentMode, discountAmount, salesRepId, salesRepPassword, items }` | `{ bill: Bill }` (`201`) |
| `DELETE /api/bills/:id` | `requireAuth` + `sales` | — | `{ ok: true }` |
| `GET /api/invoices` | `requireAuth` + `invoices` | — | `{ invoices: SupplierInvoice[] }` |
| `POST /api/invoices` | `requireAuth` + `invoices` | Invoice + `updateStock` + `items[]` | `{ invoice: SupplierInvoice }` (`201`) |
| `POST /api/invoices/:id/pay` | `requireAuth` + `invoices` | `{ amount: number }` | `{ invoice: SupplierInvoice }` |
| `DELETE /api/invoices/:id` | `requireAuth` + `invoices` | — | `{ ok: true }` |
| `GET /api/users` | `requireAuth` + `users` | — | `{ users: AuthUser[] }` |
| `POST /api/users` | `requireAuth` + `users` | User fields + `password` | `{ user: AuthUser }` (`201`) |
| `PUT /api/users/:id` | `requireAuth` + `users` | User fields + optional `password` | `{ user: AuthUser }` |
| `DELETE /api/users/:id` | `requireAuth` + `users` | — | `{ ok: true }` |
| `GET /api/reports` | `requireAuth` + `reports` | `?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD` | `{ report: ReportsData }` |

---

## 7. Business Logic & Validation Rules

### 7.1 Billing Transaction (`processBillTransaction`)
1. Rejects empty item arrays or quantities `<= 0`.
2. Merges duplicate `productId` lines defensively.
3. Validates `salesRepPassword` against the selected active user (`salesRepId`), or scans all active users if `salesRepId === null` ("Verify by password only").
4. Re-reads authoritative `selling_price` and `available_qty` from SQLite (ignoring any client-supplied prices) and aborts if `available_qty < requestedQty`.
5. Computes `subtotal`, clamps `discountAmount` to `[0, subtotal]`, calculates `taxAmount = ((subtotal - discount) * settings.taxRate) / 100`, and sets `totalAmount`.
6. Generates sequential unique `BILL-YYYYMMDD-NNNN`.
7. Decrements stock with an atomic guard (`WHERE id = ? AND available_qty >= ?`), throwing on conflict so the transaction rolls back cleanly.

### 7.2 Bill Deletion (`deleteBillTransaction`)
1. Fetches the target bill and its `bill_items`.
2. Restores `available_qty = available_qty + item.quantity` for every linked product still in `products`.
3. Deletes the bill row (cascading `bill_items`) and writes a full JSON snapshot of the deleted bill into `audit_logs`.

### 7.3 User Management Safeguards
- Prevents deleting your own active account (`userId === actorId`).
- Prevents deleting, demoting, or deactivating the last active `admin` account in SQLite.

---

## 8. Error Handling, Indexing & Backup Strategy

- **API Error Format:** Consistent `{ "error": "Human-readable message" }` with HTTP status codes `400` (validation/constraint error), `401` (unauthenticated/invalid token), `403` (missing permission or locked setup), and `404` (entity not found).
- **Current Indexing:** Implicit unique B-tree indexes exist on `users.username`, `products.barcode`, `bills.bill_number`, and `invoices.invoice_number`.
- **Proposed Optimization:** Add explicit non-unique indexes on `bills(bill_date)` and `bill_items(bill_id)` / `invoice_items(invoice_id)` as transaction volume grows beyond 50,000 rows.
- **Backup & Recovery Strategy (Proposed for Operations):** Schedule daily online SQLite backups (`sqlite3 data/store.db ".backup 'backups/store-YYYYMMDD.db'"`) so WAL-mode transactions are snapshotted safely without stopping Express.
