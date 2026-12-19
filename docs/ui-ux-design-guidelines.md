# UI/UX Design Guidelines (`ui-ux-design-guidelines.md`)

**Application:** ThreadLine Retail POS  
**Version:** `1.2.0`  
**Default Theme:** *Modern Retail POS – Navy Retail* (plus live configurable themes & font families in Store Settings)  
**Styling Engine:** Tailwind CSS v4 (`@import "tailwindcss";` in [`frontend/src/index.css`](../frontend/src/index.css))

---

## 1. Design Philosophy & Visual Identity

ThreadLine Retail POS follows a high-clarity **60-30-10 retail color hierarchy**:
- **60% Neutral Light Canvas & White Surfaces:** `#F5F7FA` application background and `#FFFFFF` cards, tables, modals, header, and footer.
- **30% Primary Navy & Soft Blue Tints:** `#173B57` navy for branding, top navigation bar, and key headers, paired with `#EAF3FA` light blue for table headers, icon containers, active summary boxes, and segmented controls.
- **10% Action Blue & Semantic States:** `#2878B5` for primary actions (`Login`, `Process`, `Return Sale`, `Add Product`, `Save Entry`, `Download PDF`) and active tabs.

### Core Visual Principles
- **Single-Viewport Counter Ergonomics:** POS Billing, Inventory, Sales History, and Reports are structured inside `h-full flex flex-col min-h-0` containers with sticky table headers so primary workflows stay anchored without excessive outer-page scrolling.
- **Single-Row 6-Tab POS Switcher:** Billing tabs `1`–`6` sit in a compact single horizontal row (`grid-cols-6`) below the Billing Summary so cashiers can switch parallel customer carts with one click or shortcut key.
- **Tabular Financial Precision:** All currency figures, quantities, GST/CGST/SGST splits, and timestamps enforce `.tabular-nums`, paired with monospace formatting for barcodes, bill/return numbers, and thermal receipts.
- **Dynamic Store Theming & Typography:** Configured via CSS custom properties (`frontend/src/lib/themes.ts`) from Store Settings (`themeId` & `fontId`, including *Plus Jakarta Sans*, *Inter*, *DM Sans*, *Manrope*, *Space Grotesk*, etc., loaded in `frontend/index.html`).

---

## 2. Semantic Color Tokens

| Role / State | Classes / Variables | HEX Reference | Usage |
| :--- | :--- | :--- | :--- |
| **App Background** | `bg-[#F5F7FA]` | `#F5F7FA` | Viewport canvas, modal footers, print tray background |
| **Card / Surface** | `bg-white border-[#DCE3EC]` | `#FFFFFF` / `#DCE3EC` | Cards, data tables, forms, modals, header/footer |
| **Primary Navy** | `bg-[#173B57]` / `text-[#173B57]` | `#173B57` | Navigation bar, shop title, headings, totals |
| **Soft Tint** | `bg-[#EAF3FA]` | `#EAF3FA` | Table headers, summary callouts, hover highlights |
| **Action Blue** | `bg-[#2878B5] hover:bg-[#1f6397]` | `#2878B5` | Primary buttons, active navigation & billing tabs |
| **Success** | `text-green-700`, `bg-emerald-50` | `#15803D` | In Stock, Active, Paid, saved confirmation banners |
| **Warning / Return** | `text-amber-700`, `bg-amber-50` | `#B45309` | Low Stock, Partial invoices, Product Return / Adjusted badges |
| **Error / Refund** | `text-red-600`, `text-rose-700`, `bg-rose-50` | `#DC2626` | Out of Stock, Pending payables, Cash Refunds, Delete actions |

---

## 3. Print & Hardware Output Styling (`frontend/src/index.css`)

- **`@media print`:** Hides `.no-print` chrome and renders `#thermal-print-area` (`80mm` or `58mm`) or `#barcode-print-area` cleanly in `#000000` on `#FFFFFF`.
- **Direct Raw Printer Modes:** Receipts (`ThermalReceipt.tsx`, `shared/escpos.ts`) and barcode labels (`BarcodesPage.tsx`) also compile directly to raw ESC/POS, TSPL, and ZPL command streams when hardware printers are configured in **Settings → Printer Settings**.
