# Application Workflow & Navigation Architecture (`app-flow.md`)

**Application:** ThreadLine Retail POS  
**Version:** `1.2.0`  
**State & Routing Entry Point:** [`frontend/src/App.tsx`](../frontend/src/App.tsx)

---

## 1. Application Entry & Navigation Overview

ThreadLine Retail POS uses **client-side SPA state routing** managed in `frontend/src/App.tsx` via `activeModule` (`ModuleKey`) paired with shared interconnected state (`todayISO`, `selectedDate`, `salesShowAllDates`, `reportDateRange`, `invoiceDateFilter`, `inventoryInitialLowStock`, `barcodePreselectedProductId`, and `billingTabs`).

All authenticated screens render inside `<AppShell>` (`frontend/src/components/AppShell.tsx`), which provides:
1. **Global Header:** Dynamic `shopName`, `shopAddress`, and optional logo from Store Settings (`settings` row `1`).
2. **Compact Navigation Bar:** One-click switching across `Dashboard` and 8 operational modules (`Billing`, `Inventory`, `Invoice Entry`, `Sales History`, `Users & Reps`, `Reports`, `Barcodes`, `Settings`), gated by user RBAC permissions and driven by customizable global keyboard shortcuts (`frontend/src/lib/shortcuts.ts`).
3. **Global Footer:** Developer credit (`Developed and Designed by Parasuraman`), live 1-second clock (`time · DD/MM/YYYY · Weekday`), active username, and `Logout` button (which revokes the temporary API key on the server).

---

## 2. End-to-End Application Flow Diagram

```mermaid
flowchart TD
    Start(["App Boot (frontend/src/App.tsx)"]) --> Status["GET /api/auth/status"]
    Status --> CheckSetup{"needsAdminSetup?"}

    CheckSetup -- "Yes (0 admins & no ADMIN_PASSCODE)" --> SetupForm["LoginPage: Create Administrator Form"]
    SetupForm --> PostSetup["POST /api/auth/setup-admin"]
    PostSetup --> AuthSuccess

    CheckSetup -- "No" --> LoginForm["LoginPage: Staff Login Form"]
    LoginForm --> PostLogin["POST /api/auth/login"]
    PostLogin -- "Invalid / Inactive (401)" --> LoginError["Show inline error"] --> LoginForm
    PostLogin -- "Valid (200)" --> AuthSuccess["Store Bearer Token & Temp API Key in JS Memory"]

    AuthSuccess --> FetchDash["GET /api/dashboard (Summary + Settings)"]
    FetchDash --> DashCheck{"autoNavigateToDefault?"}
    DashCheck -- "Yes" --> DefaultMod["Navigate to defaultLandingPage"]
    DashCheck -- "No" --> Dashboard["DashboardPage (Live KPIs + 8 Navigation Cards)"]

    Dashboard --> Billing["BillingPage (6 Tabs + Return Sale)"]
    Dashboard --> Inventory["InventoryPage (Low-Stock Sync + Barcode Link)"]
    Dashboard --> Invoices["InvoicesPage (GRN Entry + Payment Settlement)"]
    Dashboard --> Sales["SalesHistoryPage (Bills <-> Returns + Date Reports)"]
    Dashboard --> Users["UsersPage (Users + Sales Reps)"]
    Dashboard --> Reports["ReportsPage (Overview + 5 Financial Sub-Reports)"]
    Dashboard --> Barcodes["BarcodesPage (Code 128B Queue + Label Printer)"]
    Dashboard --> Settings["SettingsPage (Branding + Hardware Printers + Shortcuts)"]

    Billing & Inventory & Invoices & Sales & Users & Reports & Barcodes & Settings -- "Logout (POST /api/auth/logout)" --> ClearMem["Revoke Temp Key & Clear Memory State"] --> LoginForm
```

---

## 3. Authentication & Session Lifecycle

1. **First-Run Bootstrap:** When `GET /api/auth/status` returns `needsAdminSetup: true`, `LoginPage.tsx` captures the first administrator account and optionally seeds 12 starter garments (`POST /api/auth/setup-admin`).
2. **Standard Login:** `POST /api/auth/login` verifies credentials against `users` (`scrypt`) or `ADMIN_PASSCODE`, returning a `12h` Bearer token and a short-lived `tl_tmp_...` temporary API key.
3. **Automatic Key Rotation & Logout:** `frontend/src/lib/api.ts` automatically rotates the temporary API key via `POST /api/auth/temp-key` 90 seconds before expiry, and `handleLogout()` calls `POST /api/auth/logout` to revoke it immediately.

---

## 4. POS Billing, 6 Cart Tabs & Return Workflows

### 4.1 POS Checkout (`frontend/src/pages/BillingPage.tsx`)
- **6 Parallel Tabs (`1`–`6`):** Rendered in a single row (`grid-cols-6`), each holding independent items, customer info, discount type (`₹` or `%`), GST breakdown (`CGST` + `SGST`), payment mode (`Cash`, `UPI`, `Card`), and amount tendered/balance.
- **Smart Customer Search:** Typing 3+ letters or 4+ digits searches `/api/customers?search=...` and displays up to 3 suggestions; selecting a suggestion auto-fills phone & address.
- **Checkout Authorization & Printing:** Clicking **Process** (or pressing its configured shortcut) opens the compact authorization modal requiring Sales Rep ID + password (`ENTER` to confirm). On `POST /api/bills` (`201`), stock deducts atomically, an `X-Idempotency-Key` prevents duplicate bills, and the receipt is automatically queued to the configured thermal printer via `PrintQueueProvider`.

### 4.2 Return Sale & Cash Refund (`frontend/src/components/ReturnSaleModal.tsx`)
1. Clicking **Return Sale** opens the Return modal supporting **Product Return** or direct **Cash Refund (No Product)**.
2. Searching by barcode, product ID, or product name queries `GET /api/returns/eligible-items` to list previously sold items with remaining returnable quantities and original billed rates.
3. Users select **Scenario A** (*Adjust against original bill net sales*) or **Scenario B** (*Separate Return Bill leaving original bill unchanged*), pick the refund mode (`Cash` / `UPI` / `Card`), authorize with Sales Rep ID + password, and submit `POST /api/returns`.
4. Product returns atomically restore `products.available_qty`, update `bills.returned_amount` / `bill_items.returned_qty` (when Scenario A), generate a unique Return Bill Number, and print a Return Receipt.

---

## 5. Cross-Page Interconnections

- **Dashboard ↔ Modules:** Clicking KPI cards/shortcuts opens **Inventory** pre-filtered to low stock (`initialLowStock`), **Sales History** for today (`selectedDate`), or **Reports** with synced date ranges.
- **Inventory ↔ Barcode Studio:** Clicking **Open in Barcode Studio** on any garment modal navigates to `BarcodesPage` with that exact garment pre-queued (`preselectedProductId`).
- **Sales History ↔ Original/Return Bills ↔ Reports:** Clicking an original bill link on any Return row/modal opens the original bill; clicking a linked return on any bill opens the return bill; clicking **View Date in Reports** jumps straight to `ReportsPage` for that date.
- **Reports (`ReportsPage.tsx`):**
  - **Overview:** Displays gross/returns/net sales alongside clickable live stock valuation, stock alerts, pending supplier payables, and average bill cards.
  - **Accounts Report ↔ Daily Report ↔ Sales Report ↔ Monthly Report:** Cash opening balances, expenses, and denominations saved in `daily_accounts` sync immediately across **Accounts Report**, **Daily Report** edit/PDF export, **Sales Report** monthly net totals, and **Monthly Report** business performance.
