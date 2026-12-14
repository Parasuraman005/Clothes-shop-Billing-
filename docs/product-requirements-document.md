# Product Requirements Document (`product-requirements-document.md`)

**Product Name:** ThreadLine Retail POS  
**Version:** 1.0.0  
**Target Domain:** Clothing & Apparel Retail Management  
**Author Credit:** Developed and Designed by Parasuraman  

---

## 1. Product Overview & Problem Statement

### 1.1 Product Overview
ThreadLine Retail POS is a responsive web application purpose-built for clothing and apparel stores to manage checkout billing, garment inventory, supplier purchase invoices, daily sales registers, staff & sales representative accountability, retail analytics, barcode tag generation, and store configuration from one unified interface.

### 1.2 Problem Statement
Independent and growing clothing retailers often rely on disconnected spreadsheets, manual paper bills, or generic POS tools that lack clothing-specific attributes (size, colour, category), sales representative password verification at checkout, atomic stock synchronization on bill deletion, and built-in barcode hang-tag printing. This causes inventory shrinkage, duplicate or inconsistent bills, untracked vendor payables, and slow customer checkout.

### 1.3 Product Vision & Mission
- **Vision:** Deliver a fast, self-contained retail operations suite that any clothing store can deploy and operate reliably from a browser with thermal receipt and barcode printer support.
- **Mission:** Synchronize every garment sale, vendor purchase, stock adjustment, and staff action inside a single reliable, intuitive workspace.

---

## 2. Business Objectives & Product Goals

1. **Accelerate Counter Checkout:** Enable cashiers to look up garments by barcode scan, name, or rate and finalize bills with thermal printing in minimal clicks.
2. **Eliminate Stock Discrepancies:** Enforce atomic inventory deductions on billing and automatic stock restoration when a bill is voided/deleted.
3. **Enforce Staff Accountability:** Require per-transaction password verification by an active sales representative so every bill is accurately attributed.
4. **Centralize Supplier Payables:** Track purchase invoices, inward stock receipts, and partial/full vendor payments alongside retail sales.
5. **Simplify Hardware Workflows:** Provide browser-native `80mm`/`58mm` thermal receipts and scannable Code 128B barcode sheets without external paid software.

---

## 3. Target Audience, Personas & Roles

### 3.1 User Personas

| Persona | Primary Responsibilities | Key Modules Used |
| :--- | :--- | :--- |
| **Store Owner / Administrator** | Configures store identity, manages staff accounts & permissions, reviews financial reports, oversees supplier payables | All 8 modules (`Users & Reps`, `Settings`, `Reports`, `Invoices`, `Sales History`, `Inventory`, `Billing`, `Barcodes`) |
| **Store Manager** | Manages garment stock, logs supplier invoices, reconciles daily cash/UPI/card totals, handles bill corrections | `Billing`, `Inventory`, `Invoice Entry`, `Sales History`, `Reports`, `Barcodes` |
| **Sales Representative / Cashier** | Assists customers on the floor, scans garments at POS, authorizes checkout with personal password, prints tags | `Billing`, `Inventory` (stock lookup), `Sales History`, `Barcodes` |

### 3.2 Roles & Default Module Permissions (`server/auth.ts`)

| Module | Administrator (`admin`) | Store Manager (`manager`) | Sales Representative (`sales_rep`) |
| :--- | :---: | :---: | :---: |
| Billing (POS) | Yes | Yes | Yes |
| Inventory | Yes | Yes | Yes |
| Invoice Entry | Yes | Yes | Configurable (Default: No) |
| Sales History | Yes | Yes | Yes |
| Users & Sales Representatives | Yes | Configurable (Default: No) | Configurable (Default: No) |
| Reports | Yes | Yes | Configurable (Default: No) |
| Barcodes | Yes | Yes | Yes |
| Settings | Yes | Configurable (Default: No) | Configurable (Default: No) |

*(Administrators can customize individual module checkboxes per user inside **Users & Sales Representatives**.)*

---

## 4. Functional Requirements & Prioritization

### 4.1 Feature Prioritization (MoSCoW)

| Priority | Features | Status in v1.0.0 |
| :--- | :--- | :--- |
| **Must Have** | Secure login & first-run admin setup; 8-card Dashboard; Global dynamic header/footer; POS Billing with search, cart, customer info, payment mode (`Cash`/`UPI`/`Card`), sales rep password verification, and thermal print; Inventory CRUD; Supplier Invoice Entry (`View`/`Pay`/`Delete`); Sales History (`DD/MM/YYYY`, 3 summary cards, `View`/`Print`/`Delete` with stock restore); Users & Sales Reps management | **Implemented** |
| **Should Have** | Date-range Reports with payment split, rep leaderboard, stock valuation, and CSV export; Code 128B Barcode label sheet generator; Store Settings (tax rate, printer width, currency, receipt footer) | **Implemented** |
| **Could Have** | Multi-branch cloud sync; automated GST HSN tax breakup; customer loyalty points & garment return/exchange credit notes; automated database backup scheduler | **Future Enhancement** |

### 4.2 Core Feature Descriptions & Acceptance Criteria

1. **Login & Authentication (`LoginPage.tsx`)**
   - *Criteria:* Displays store backdrop image, app info panel (`ThreadLine Retail`, logo, description, `Version 1.0.0`), login form with eye-icon password visibility toggle, and footer credit (`Developed and Designed by Parasuraman`). Blocks deactivated users and invalid credentials.
2. **Main Dashboard (`DashboardPage.tsx`)**
   - *Criteria:* Renders 8 navigation cards arranged 4 per row on desktop with icon, title, live context metric, hover state, and permission enforcement.
3. **Global Layout (`AppShell.tsx`)**
   - *Criteria:* Dynamically displays Shop Name and Shop Address from Settings; provides compact navigation bar highlighting the active page; renders live-updating time/date/day, logged-in username, Logout button, and developer credit in the footer.
4. **POS Billing (`BillingPage.tsx`)**
   - *Criteria:* Searches by barcode, product name, or rate with live suggestions; displays 6-column billing table plus item count and total quantity; captures Customer Name, Phone, Address; opens centered Payment Modal (`Total Bill Amount`, `Cash`/`UPI`/`Card`, `Sales Rep Password`, `Confirm / Print`); verifies rep password server-side; atomically saves bill, decrements inventory, and opens thermal receipt print preview.
5. **Inventory Management (`InventoryPage.tsx`)**
   - *Criteria:* Displays `"Inventory Section"` header, `"Add Product"` button, search bar, category filters, 11-column garment table (`S.No`, `Barcode`, `Product Name`, `Category`, `Size`, `Colour`, `Purchase Price`, `Selling Price`, `Available Qty`, `Stock Status`, `Actions`), and `View`/`Edit`/`Delete` actions with confirmation dialog.
6. **Supplier Invoice Entry (`InvoicesPage.tsx`)**
   - *Criteria:* Displays `"Invoice Details"` header, `"Add New Invoice"` button, 7-column table, `View` modal, `Delete` confirmation, and `Pay` button visible **only** for `pending` or `partial` invoices; updates payment status automatically upon payment.
7. **Sales History (`SalesHistoryPage.tsx`)**
   - *Criteria:* Defaults to current date in `DD/MM/YYYY` format; supports search by customer name, bill number, or phone; displays 3 summary cards (`Total Sales`, `Number of Bills`, `Payment Summary` showing Cash/UPI/Card) that update dynamically; supports `View`, `Print`, and `Delete` (which restores inventory quantities and writes an audit record).
8. **Users, Reports, Barcodes & Settings**
   - *Criteria:* Dedicated functional pages accessible from Dashboard and top nav bar, with full CRUD/export/printing capabilities.

---

## 5. Business Rules

1. **No Negative Inventory:** POS checkout cannot sell quantities exceeding `availableQty` for any SKU.
2. **Authorized Billing Only:** Only active (`is_active = 1`) staff accounts with valid passwords can authorize a POS bill.
3. **Immutable Audit Trail:** Every bill creation, bill deletion (with full snapshot), invoice payment, product mutation, user update, and settings change writes a timestamped entry to `audit_logs`.
4. **Last-Admin Protection:** The system blocks deleting, deactivating, or demoting the final active administrator account.
5. **Conditional Invoice Payment:** The `Pay` action is strictly hidden once an invoice reaches `paid` status.
6. **Authoritative Server Pricing:** Bill totals, discounts, and taxes are recalculated server-side from database prices to prevent client tampering.

---

## 6. Non-Functional Requirements & Suggested KPIs

### 6.1 Non-Functional Requirements
- **Usability:** New cashiers should complete standard 3-item checkouts without training friction via auto-focused barcode search and keyboard `Enter` add-to-bill.
- **Data Integrity:** Zero orphaned line items (`ON DELETE CASCADE`) and zero stock drift across bill creation/deletion.
- **Responsiveness:** Fully usable on desktop POS terminals (`1440px`), tablets (`768px+`), and mobile browsers (`375px+`).

### 6.2 Suggested Operational KPIs & Targets *(Proposed Benchmarks — Not Contractual Commitments)*

| Metric | Suggested Target | Measurement Method |
| :--- | :--- | :--- |
| **Average Checkout Time** | `< 20 seconds` for 1–3 items | Time from first barcode scan to receipt print modal |
| **API Response Latency (Local LAN/Host)** | `< 100 ms` (p95) | Express `/api/*` request duration |
| **Inventory Accuracy Variance** | `< 1%` monthly variance | Physical stock count vs `products.available_qty` |
| **Zero Unattributed Bills** | `100%` of bills linked to active sales rep | `bills.sales_rep_id` populated on all rows |

---

## 7. Scope, Limitations & Assumptions

### 7.1 In-Scope (Delivered in v1.0.0)
- Single-store POS billing, inventory management, supplier invoices, daily sales history, staff & sales rep RBAC, reporting with CSV export, Code 128B barcode printing, and store settings.

### 7.2 Out-of-Scope / Current Limitations
- Live online payment gateway processing (Razorpay/Stripe/UPI QR dynamic polling) — UPI/Card/Cash are recorded as tender modes after terminal confirmation.
- Multi-branch real-time stock transfers across separate physical locations.
- Automated email/SMS receipt delivery to customers.
- Self-service "Forgot Password" email links (handled by store admin via **Users & Reps**).

### 7.3 Assumptions
- Store operates with a single SQLite database on a persistent host volume (`data/store.db`).
- Connected thermal receipt printers and barcode label printers are accessible via the browser's OS print dialog.
