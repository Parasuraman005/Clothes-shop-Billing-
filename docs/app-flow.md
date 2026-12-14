# Application Workflow & Navigation Architecture (`app-flow.md`)

**Application:** ThreadLine Retail POS  
**State & Routing Entry Point:** `/src/App.tsx`  

---

## 1. Application Entry & Navigation Overview

ThreadLine Retail POS uses **client-side SPA state routing** managed in `src/App.tsx` via the `activeModule` state (`ModuleKey`), eliminating full-page browser reloads while preserving the in-memory authentication Bearer token.

All authenticated screens are wrapped inside `<AppShell>` (`src/components/AppShell.tsx`), which renders:
1. **Global Header:** Dynamic `shopName` and `shopAddress` from store settings.
2. **Compact Navigation Bar:** Direct one-click switching between `Dashboard` and the 8 store modules (`Billing`, `Inventory`, `Invoice Entry`, `Sales History`, `Users & Reps`, `Reports`, `Barcodes`, `Settings`), with permission gating per logged-in user.
3. **Global Footer:** Application credit (`Developed and Designed by Parasuraman`), live 1-second clock (`time · DD/MM/YYYY · Weekday`), active username, and `Logout` button.

---

## 2. End-to-End Application Flow Diagram

```mermaid
flowchart TD
    Start(["App Boot (src/App.tsx)"]) --> Status["GET /api/auth/status"]
    Status --> CheckSetup{"needsAdminSetup?"}

    CheckSetup -- "Yes (0 admins & no ADMIN_PASSCODE)" --> SetupForm["LoginPage: Create Administrator Form"]
    SetupForm --> PostSetup["POST /api/auth/setup-admin"]
    PostSetup --> AuthSuccess

    CheckSetup -- "No" --> LoginForm["LoginPage: Staff Login Form"]
    LoginForm --> PostLogin["POST /api/auth/login"]
    PostLogin -- "Invalid / Inactive (401)" --> LoginError["Show inline alert error"] --> LoginForm
    PostLogin -- "Valid (200)" --> AuthSuccess["Store Bearer Token & User in React Memory"]

    AuthSuccess --> FetchDash["GET /api/dashboard (Summary + Settings)"]
    FetchDash --> Dashboard["DashboardPage (8 Navigation Cards, 4 per row)"]

    Dashboard --> Nav{"Select Module (if permitted)"}
    Nav --> Billing["BillingPage (POS)"]
    Nav --> Inventory["InventoryPage"]
    Nav --> Invoices["InvoicesPage"]
    Nav --> Sales["SalesHistoryPage"]
    Nav --> Users["UsersPage"]
    Nav --> Reports["ReportsPage"]
    Nav --> Barcodes["BarcodesPage"]
    Nav --> Settings["SettingsPage"]

    Billing & Inventory & Invoices & Sales & Users & Reports & Barcodes & Settings --> HeaderNav["Switch via Global Nav Bar or Logout"]
    HeaderNav -- "Logout" --> ClearMem["Clear Token & User State"] --> LoginForm
```

---

## 3. Authentication & First-Run Bootstrap Flows

### 3.1 First-Run Administrator Claim
1. On initial load, `App.tsx` calls `GET /api/auth/status`.
2. If no `admin` user exists in `data/store.db` and `process.env.ADMIN_PASSCODE` is unset, `needsAdminSetup` returns `true`.
3. `LoginPage.tsx` renders **Create Administrator Account** (`Full Name`, `Admin Username`, `Password`, `Confirm Password`, and optional `Pre-load starter clothing catalog (12 garments with barcodes)` checkbox).
4. Submitting calls `POST /api/auth/setup-admin`, which atomically hashes the password (`scrypt`), inserts the administrator, optionally seeds 12 garments, locks the setup endpoint permanently, and returns `{ token, user }`.

### 3.2 Standard Login & Logout
1. When an admin exists (or `ADMIN_PASSCODE` is set), `LoginPage.tsx` renders **Staff Login** (`Username`, `Password` with Eye/EyeOff visibility toggle, `Login` button).
2. `POST /api/auth/login` verifies either the `ADMIN_PASSCODE` override (for username `admin`) or the user's SQLite `scrypt` password hash and `is_active = 1` flag.
3. On success, `token` and `user` are stored in React state, `GET /api/dashboard` loads live metrics and store settings, and the user lands on `DashboardPage`.
4. Clicking **Logout** in the global footer clears `token`, `user`, and `dashboardSummary` from memory and returns immediately to `LoginPage`.

> **Note on Password Recovery:** Self-service email password recovery is not implemented in v1.0.0. Administrators reset staff or sales representative passwords directly from the **Users & Sales Representatives** module (`Edit` → `New Password`).

---

## 4. Dashboard & Role-Based Navigation

- **Layout:** `DashboardPage.tsx` presents 8 cards in a 4-column desktop grid (`2x4`).
- **RBAC Enforcement:**
  - Each card and top navigation button checks `user.role === 'admin' || user.permissions[moduleKey]`.
  - Restricted modules appear muted/disabled in the UI (`Permission required`) and are also blocked server-side via `requirePermission(...)` returning HTTP `403`.
- **Live Sync:** Whenever a bill is processed, inventory is modified, an invoice is added/paid, a bill is deleted, or staff accounts change, `App.tsx` invokes `refreshDashboardAndSettings(token)` so dashboard KPIs stay current.

---

## 5. POS Billing & Payment Authorization Workflow

```mermaid
sequenceDiagram
    actor Cashier
    participant UI as BillingPage.tsx
    participant API as Express /api/bills
    participant DB as SQLite (server/db.ts)
    participant Print as ThermalReceiptModal

    Cashier->>UI: Scan barcode or search name/rate
    UI-->>Cashier: Show live filtered suggestions (stock, size, colour, rate)
    Cashier->>UI: Select item / Press Enter on exact barcode
    UI->>UI: Add to cart or increment qty (validate <= availableQty)
    Cashier->>UI: Enter optional Customer Name, Phone, Address, Discount
    Cashier->>UI: Click "Process"
    UI-->>Cashier: Open Payment Modal (Cash / UPI / Card + Rep Selector + Rep Password)
    Cashier->>UI: Choose Payment Mode, enter Sales Rep Password, click "Confirm / Print"
    UI->>API: POST /api/bills
    API->>DB: BEGIN TRANSACTION
    DB->>DB: Verify active Sales Rep scrypt password
    DB->>DB: Re-check stock >= qty for every item
    DB->>DB: Insert bills + bill_items, decrement products.available_qty, log audit
    alt Validation or Stock Error
        DB-->>API: ROLLBACK + error message
        API-->>UI: HTTP 400 { error }
        UI-->>Cashier: Display inline error inside Payment Modal
    else Success
        DB-->>API: COMMIT + return Bill
        API-->>UI: HTTP 201 { bill }
        UI->>UI: Clear cart & customer inputs, reload catalog
        UI->>Print: Open ThermalReceiptModal (80mm/58mm)
        Cashier->>Print: Click "Print Thermal Receipt" (window.print())
    end
```

---

## 6. Module-by-Module Workflows

### 6.1 Inventory (`InventoryPage.tsx`)
- **Browse & Filter:** Fetches `GET /api/products`; filters live in-memory by search query (barcode, name, category, size, colour, brand) and category tabs (`All`, `Shirts`, etc.).
- **Add / Edit Product:** Modal validates required fields and non-negative pricing; includes a `Generate` button creating an `890...` barcode. Submits `POST /api/products` or `PUT /api/products/:id`.
- **View & Delete:** `View` opens a clean read-only details modal; `Delete` opens `ConfirmDialog` before calling `DELETE /api/products/:id`.

### 6.2 Invoice Entry (`InvoicesPage.tsx`)
- **List:** Loads `GET /api/invoices` and `GET /api/products`.
- **Add New Invoice:** Captures invoice date, invoice number, supplier details, payment status (`pending`, `partial`, `paid`), optional stock increment checkbox (`Automatically increment linked product quantities in Inventory`), and multi-row product lines linked to inventory items or manual descriptions.
- **Pay Pending/Partial Invoices:** The `Pay` button renders only when `paymentStatus` is `'pending'` or `'partial'`. Submitting `POST /api/invoices/:id/pay` increments `paidAmount` and transitions status to `'partial'` or `'paid'`.
- **View & Delete:** Opens itemized modal or deletes after `ConfirmDialog`.

### 6.3 Sales History (`SalesHistoryPage.tsx`)
- **Date & Search Filtering:** Defaults to today's date (`DD/MM/YYYY` editable text box synchronized with a native `<input type="date">` picker, plus an `All Dates` toggle). Search filters client-side by customer name, bill number, phone, or sales rep.
- **Dynamic Summary Cards:** `Total Sales`, `Number of Bills`, and `Payment Summary` (`Cash`, `UPI`, `Card`) recalculate live from the filtered dataset.
- **View / Print / Delete:**
  - `View` opens full itemized bill details (with direct `Print Receipt` shortcut).
  - `Print` opens `ThermalReceiptModal` for reprinting.
  - `Delete` requires confirmation (`ConfirmDialog`), then invokes `DELETE /api/bills/:id`, atomically restoring sold item quantities to `products` and archiving an audit snapshot.

### 6.4 Users & Sales Representatives (`UsersPage.tsx`)
- **Account Lifecycle:** Admins create accounts (`admin`, `manager`, `sales_rep`), assign module permissions, toggle `Active`/`Inactive` status, update passwords, and delete non-self accounts.
- **Deactivation Effect:** Inactive users are blocked from both `POST /api/auth/login` and POS sales rep authorization in `BillingPage`.

### 6.5 Reports (`ReportsPage.tsx`)
- **Date Range & Presets:** Supports `Today`, `7 Days`, `30 Days`, or custom start/end dates querying `GET /api/reports?dateFrom=...&dateTo=...`.
- **CSV Export:** Generates and downloads `store-report-YYYY-MM-DD-to-YYYY-MM-DD.csv` client-side via `Blob` URL.

### 6.6 Barcodes (`BarcodesPage.tsx`)
- **Queue & Print:** Users search garments, add SKUs to the print queue, adjust copy counts (`+`/`-`), preview scannable Code 128B SVG tags (`encodeCode128B`), and print via `window.print()` targeting `#barcode-print-area`.

### 6.7 Settings (`SettingsPage.tsx`)
- **Live Store Propagation:** Updating `Shop Name`, `Shop Address`, `Phone`, `GSTIN`, `Currency Symbol`, `Tax Rate (%)`, `Printer Paper Width`, `Low Stock Threshold`, or `Receipt Footer` via `PUT /api/settings` immediately updates `settings` state in `App.tsx`, refreshing the Global Header, Billing tax rate, Inventory alerts, and Thermal Receipts without reload.
