# Product Requirements Document (`product-requirements-document.md`)

**Product Name:** ThreadLine Retail POS  
**Version:** `1.2.0`  
**Target Domain:** Clothing & Apparel Retail Management  
**Author Credit:** Developed and Designed by Parasuraman

---

## 1. Product Overview & Problem Statement

### 1.1 Product Overview
ThreadLine Retail POS is a full-stack web application purpose-built for clothing and apparel stores to manage multi-tab POS billing, product returns & cash refunds, garment inventory, supplier purchase invoices (with GRN tracking), daily sales & return registers, staff & sales representative accountability, financial & daily cash reconciliation reports, Code 128B barcode label printing, and dynamic store/printer configuration from one unified interface.

### 1.2 Problem Statement
Independent and growing clothing retailers often rely on disconnected spreadsheets, manual paper bills, or generic POS tools that lack apparel-specific attributes (size, colour, brand, category, GST inclusivity), sales representative password verification at checkout, atomic stock synchronization on sales/returns/deletions, and integrated thermal receipt & barcode sticker printing. This causes inventory shrinkage, duplicate bills, untracked vendor payables, and inconsistent daily cash closing.

### 1.3 Product Vision & Mission
- **Vision:** Deliver a fast, self-contained, offline-capable retail operations suite that any clothing store can deploy and run reliably with thermal receipt and barcode printer support.
- **Mission:** Synchronize every garment sale, product return, cash refund, vendor purchase, stock adjustment, daily cash reconciliation, and staff action inside a single reliable workspace.

---

## 2. Business Objectives & Product Goals

1. **Accelerate Counter Checkout:** Support up to **6 independent billing tabs**, barcode scanning, smart customer lookup, CGST/SGST tax breakdown, and instant thermal printing with keyboard shortcuts.
2. **Eliminate Stock Discrepancies:** Enforce atomic inventory deductions on billing, automatic stock additions on approved returns/inward invoices, and stock restoration when a bill is voided/deleted.
3. **Support Complete Return & Refund Workflows:** Process both **Scenario A** (return adjusted against the original bill's net sales) and **Scenario B** (separate Return Bill leaving the original bill unchanged), plus direct **Cash Refunds** with zero stock impact.
4. **Enforce Staff Accountability:** Require per-transaction password verification by an active sales representative on bills, returns, and inward supplier invoices, backed by immutable `audit_logs`.
5. **Unify Financial & Operational Visibility:** Interconnect Billing, Sales History, Inventory, Supplier Invoices, Barcode Studio, and 5 specialized Reports views backed by persistent SQLite records.

---

## 3. Target Audience, Personas & Roles

### 3.1 User Personas

| Persona | Primary Responsibilities | Key Modules Used |
| :--- | :--- | :--- |
| **Store Owner / Administrator** | Configures store identity & printers, manages staff accounts & granular permissions, oversees financial/monthly reports, manages supplier payables | All 8 operational modules + Dashboard (`Billing`, `Inventory`, `Invoices`, `Sales History`, `Users & Reps`, `Reports`, `Barcodes`, `Settings`) |
| **Store Manager** | Manages garment stock, logs supplier GRN invoices, authorizes returns/refunds, reconciles daily cash & expenses, reviews reports | `Billing`, `Inventory`, `Invoice Entry`, `Sales History`, `Reports`, `Barcodes` |
| **Sales Representative / Cashier** | Assists customers on the floor, scans garments across parallel POS tabs, authorizes checkout with personal password, reprints tags | `Billing`, `Inventory` (stock lookup), `Sales History`, `Barcodes` |

### 3.2 Roles & Default Module Permissions (`shared/permissions.ts`)

| Module / Action | Administrator (`admin`) | Store Manager (`manager`) | Sales Representative (`sales_rep`) |
| :--- | :---: | :---: | :---: |
| Dashboard | Yes | Yes | Yes |
| Billing (`billing`, `createBills`) | Yes | Yes | Yes |
| Apply Discounts (`applyDiscounts`) | Yes | Yes | Configurable (Default: No) |
| Process Returns (`processReturns`) | Yes | Yes | Configurable (Default: No) |
| Inventory (`inventory`) + `addProducts`/`editProducts` | Yes | Yes | View Only (`add`/`edit`: No) |
| Delete Products (`deleteProducts`) | Yes | Configurable (Default: No) | Configurable (Default: No) |
| Invoice Entry (`invoices`) + `addInvoices`/`editInvoices` | Yes | Yes | Configurable (Default: No) |
| Delete Invoices (`deleteInvoices`) | Yes | Configurable (Default: No) | Configurable (Default: No) |
| Sales History (`sales`) | Yes | Yes | Yes |
| Edit Bills (`editBills`) | Yes | Yes | Configurable (Default: No) |
| Delete Bills (`deleteBills`) | Yes | Configurable (Default: No) | Configurable (Default: No) |
| Users & Sales Reps (`users` + CRUD actions) | Yes | Configurable (Default: No) | Configurable (Default: No) |
| Reports (`reports`, `exportReports`) | Yes | Yes | Configurable (Default: No) |
| Barcodes (`barcodes`, `printBarcodes`) | Yes | Yes | Yes |
| Settings (`settings`, `modifySettings`) | Yes | Configurable (Default: No) | Configurable (Default: No) |

---

## 4. Core Feature Specifications & Acceptance Criteria

1. **Login & First-Run Admin Setup (`frontend/src/pages/LoginPage.tsx`):**
   - Split-screen login with dynamic shop logo/branding from store settings, password visibility toggle, and one-time first-run admin bootstrap (`POST /api/auth/setup-admin`) with optional 12-item starter garment catalog.
2. **Main Dashboard (`frontend/src/pages/DashboardPage.tsx`):**
   - Live KPIs (today's net sales, bills, total SKUs, low-stock count, pending invoices, active staff) and permission-gated navigation cards linking directly into filtered modules (e.g., low-stock inventory, today's sales, date-range reports).
3. **POS Billing (`frontend/src/pages/BillingPage.tsx`) & Returns (`frontend/src/components/ReturnSaleModal.tsx`):**
   - **6 Independent Billing Tabs (`1`–`6`)** fitted in a single row preserving separate carts, customer fields, discounts, payment modes, and totals.
   - **Smart Customer Search:** Triggers up to 3 suggestions after 3+ characters or 4+ digits (by Name, Phone, or `CUST-###`), auto-populating Phone & Address or allowing new walk-in entry.
   - **Billing Summary & Payment:** Live Total Bill Value, ₹/% Discount toggle, separate CGST & SGST breakdown, Net Bill Value, prominent Total Amount, and `Cash` / `UPI` / `Card` payment selection with amount received & change calculation.
   - **Process & Auth Modal:** Sales Rep ID + password verification with `ENTER` confirmation, idempotency protection against double submission, atomic stock deduction, and automatic thermal receipt dispatch.
   - **Return Sale / Cash Refund:** Search previously sold items by barcode/product ID/name, validate against remaining eligible quantity, compute refund from original billed rate, support Scenario A (adjusted on original bill), Scenario B (separate Return Bill), or standalone Cash Refund, restore stock automatically (for product returns), and print Return Bills.
4. **Inventory Management (`frontend/src/pages/InventoryPage.tsx`):**
   - `PRD-###` & Code 128B barcodes, size, colour, brand, purchase/selling/offer rates, GST slabs (`Exempted`, `0%`, `5%`, `12%`, `18%`, Inclusive/Exclusive), low-stock filtering synced from Dashboard/Reports, direct label printing, and one-click **Open in Barcode Studio** pre-queuing.
5. **Supplier Invoice Entry (`frontend/src/pages/InvoicesPage.tsx`):**
   - Automatic `GRN-YYYYMMDD-NNNN` tracking, GST line verification against entered invoice total, optional inventory inward stock & cost updates, `Pay` settlement modal (visible only for `pending` / `partial` invoices), `View`, `Edit`, and `Delete`.
6. **Sales History (`frontend/src/pages/SalesHistoryPage.tsx`):**
   - Unified ledger displaying Regular Sales, Product Returns, and Cash Refunds with `DD/MM/YYYY` + calendar picker, `All Dates` toggle, dynamic net summary cards, interactive links between Original Bills ↔ Linked Return Bills, `View Date in Reports`, thermal reprinting, bill editing, and stock-restoring deletion.
7. **Reports & Analytics (`frontend/src/pages/ReportsPage.tsx`):**
   - **Overview:** Gross sales, Product returns, Cash refunds, Net revenue, plus interconnected live store valuation, low/out-of-stock alerts, pending supplier payables, and average bill metrics.
   - **Accounts Report:** Persistent per-date Opening Balance, Expenses, and Cash Denomination Calculator saved in SQLite (`daily_accounts`), PDF export, and WhatsApp summary share.
   - **Daily Report Files:** Descending chronological daily files with `View`, instant date-scoped `PDF`, clickable daily sales jump to Sales History, and `Edit` (restricted to current and previous date).
   - **Sales Report:** Month-scoped exact daily Cash/UPI/Card/Expenses/Net breakdown with sticky cumulative footer and Monthly Sales PDF.
   - **Sales Representative-Wise Report:** Date-range rep performance, configurable incentive `%`, and Incentive PDF.
   - **Monthly Report:** Consolidated month-scoped total sales, bill count, paid invoices, expenses, incentives, active reps, and highest/lowest sales days (with exact bill counts) + Monthly Business PDF.
8. **Users, Barcodes & Settings:**
   - Granular RBAC user management + standalone Sales Rep CRUD (`UsersPage.tsx`), Code 128B sticker queue (`BarcodesPage.tsx`), and store branding, live USB/LAN/OS spooler printer discovery/testing, print queue monitor, receipt designer, themes/fonts, and customizable keyboard shortcuts (`SettingsPage.tsx`).

---

## 5. Business Rules

1. **No Negative Inventory:** POS checkout cannot sell quantities exceeding `availableQty`.
2. **Return Quantity Guard:** Return quantities cannot exceed `quantity - returnedQty` across prior returns on the original bill item.
3. **Authorized Operations Only:** Only active (`is_active = 1`) staff accounts with valid passwords can authorize bills, returns, or GRN invoices.
4. **Immutable Audit Trail:** Bills, returns, bill edits/deletions, invoice payments, product/user/settings changes, logouts, and printer jobs write entries to `audit_logs`.
5. **Last-Admin Protection:** The system blocks deleting, deactivating, or demoting the final active administrator account.
6. **Authoritative Server Calculations:** Bill totals, discounts, GST, return amounts, and daily closing balances are validated/computed server-side.
