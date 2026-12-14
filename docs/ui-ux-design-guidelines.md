# UI/UX Design Guidelines (`ui-ux-design-guidelines.md`)

**Application:** ThreadLine Retail POS  
**Theme:** Modern Retail POS – Premium Blue & Neutral Theme  
**Styling Engine:** Tailwind CSS v4 (`@import "tailwindcss";` in `/src/index.css`)  

---

## 1. Design Philosophy & Visual Identity

ThreadLine Retail POS uses a **Modern Retail POS – Premium Blue & Neutral Theme** structured around a strict **60-30-10 color principle**:
- **60% Light Canvas & White Surfaces:** `#F5F7FA` application background and `#FFFFFF` cards, tables, modals, header, and footer.
- **30% Navy Blue & Light Blue:** `#173B57` navy blue for branding, navigation bars, and key summary cards, paired with `#EAF3FA` light blue for table headers, icon containers, and highlight boxes.
- **10% Action Blue:** `#2878B5` reserved for primary CTA buttons (`Login`, `Process`, `Confirm / Print`, `Add Product`, `Add New Invoice`, `Save Settings`) and active navigation/filter states.

### Core Visual Principles Implemented
- **Zero-Pill Metadata Discipline:** Statuses, dates, categories, and summary metrics render as clean text or icon-paired indicators rather than rounded capsule clutter.
- **Consistent Geometry & Elevation:** `12px` rounded cards (`rounded-xl`), `8px` rounded input fields and buttons (`rounded-lg`), light grey hairline borders (`#DCE3EC`), and subtle shadows (`shadow-[0_1px_3px_rgba(23,59,87,0.06)]`).
- **Tabular Financial Precision:** Numeric columns, quantities, currencies, and timestamps enforce `.tabular-nums` (`font-variant-numeric: tabular-nums`), with `JetBrains Mono` reserved for barcodes, bill numbers, live clock, and thermal receipts.

---

## 2. Color Palette (Exact Implemented Tokens)

### 2.1 60% Neutral Canvas & White Surfaces

| Role | Tailwind Class | HEX Code | Usage |
| :--- | :--- | :--- | :--- |
| **App Canvas Background** | `bg-[#F5F7FA]` | `#F5F7FA` | Main authenticated viewport background (`index.html`, `src/index.css`, `AppShell.tsx`), dialog footers, and print tray |
| **Primary Card / Header / Modal Surface** | `bg-white` | `#FFFFFF` | Cards, data tables, forms, modals, global header, and global footer |

### 2.2 30% Navy Blue, Light Blue & Structural Text

| Role | Tailwind Class | HEX Code | Usage |
| :--- | :--- | :--- | :--- |
| **Navy Blue Branding & Navigation** | `bg-[#173B57]` / `text-[#173B57]` | `#173B57` | Global nav bar, login left panel, billing summary card, shop title, page/section headings |
| **Light Blue Surface Accent** | `bg-[#EAF3FA]` | `#EAF3FA` | Table header rows (`bg-[#EAF3FA]/70`), dashboard icon tiles, payment total box, segmented filter background |
| **Primary Body Text** | `text-[#263445]` | `#263445` | Body copy, table rows, form labels, and input text |
| **Muted Helper Text** | `text-[#5A6B7F]` | `#5A6B7F` | Subtitles, shop address, serial numbers, placeholders |
| **Light Grey Border** | `border-[#DCE3EC]` | `#DCE3EC` | Card borders, input borders, table dividers, modal separators |

### 2.3 10% Action Blue & Semantic Status Colors

| Semantic State | Tailwind Classes | HEX Reference | Usage (Always Paired with Icon or Label) |
| :--- | :--- | :--- | :--- |
| **Action Blue (Primary CTA & Active State)** | `bg-[#2878B5] hover:bg-[#1f6397] text-white` | `#2878B5` | Primary buttons (`Login`, `Process`, `Confirm / Print`, `Add Product`, `Pay`, `Save`), active nav button, active payment mode |
| **Success (In Stock / Active / Paid)** | `text-green-700`, `bg-green-50`, `border-green-200` | `#15803D` / `#F0FDF4` | `In Stock`, `Active`, `Paid`, save confirmation banners |
| **Warning (Low Stock / Partial)** | `text-orange-600` | `#EA580C` | `Low Stock`, `Partial` payment status, low-stock dashboard counter |
| **Error (Out of Stock / Pending / Delete)** | `text-red-600`, `text-red-700`, `bg-red-600`, `bg-red-50` | `#DC2626` | `Out of Stock`, `Pending`, validation alerts, destructive delete buttons |

---

## 3. Typography System

Configured in `/index.html` (Google Fonts) and `/src/index.css` (`@theme`):

| Token | Font Family | Weights Loaded | Applied To |
| :--- | :--- | :--- | :--- |
| `--font-display` | `Inter`, sans-serif | `500`, `600`, `700`, `800` | Bold shop names, page headings, card titles, section headings (`h1`–`h4`) |
| `--font-sans` | `Inter`, sans-serif | `400`–`700` | Regular-weight body text, table cells, descriptions, buttons, and inputs |
| `--font-mono` | `JetBrains Mono`, monospace | `400`, `500`, `600` | Barcodes, bill numbers, live footer clock, and thermal receipt formatting |

### Type Scale Hierarchy
- **Global Shop Title (`<h1>`):** `text-2xl font-bold tracking-tight text-[#173B57]` (`24px`)
- **Page / Modal Headings (`<h2>`, `<h3>`):** `text-xl font-bold` (`20px`) / `text-lg font-bold` (`18px`)
- **Summary KPI Figures:** `text-2xl` to `text-3xl font-bold tabular-nums` (`24px`–`30px`)
- **Table & Form Body Text:** `text-sm font-normal` (`14px`)
- **Table Headers, Subtitles & Compact Nav:** `text-xs` (`12px`)
- **Thermal Receipt Text:** `text-[11px]` body, `text-[10px]` metadata/items, `text-[9px]` footer

---

## 4. Layout, Spacing & Responsive Breakpoints

- **Viewport Container:** Centered `max-w-[1440px]` wrapper with `px-4 sm:px-6 py-6` padding (`AppShell.tsx`).
- **Tailwind Default Breakpoints Used:**
  - **Mobile (`< 640px`):** Single-column grids (`grid-cols-1`), horizontally scrollable compact nav bar and data tables (`overflow-x-auto`), stacked footer sections.
  - **Tablet (`sm: 640px`, `md: 768px`):** 2-column dashboard grid (`sm:grid-cols-2`), 2-column login split (`md:grid-cols-2`), 3-column sales summary row (`md:grid-cols-3`).
  - **Desktop (`lg: 1024px+`):** 4-column dashboard card grid (`lg:grid-cols-4` — 2 rows of 4 cards), centered horizontal nav bar, 12-column POS split (`lg:col-span-8` billing table / `lg:col-span-4` customer & navy summary panel), and 12-column Barcode Studio (`5` / `7` split).

---

## 5. Core UI Components & Interaction States

### 5.1 Global Shell (`AppShell.tsx`)
- **Header:** White (`#FFFFFF`) header displaying bold `#173B57` shop name (`settings.shopName`) and `#5A6B7F` shop address (`settings.shopAddress`).
- **Navigation Bar:** Navy blue (`#173B57`) compact horizontal bar beneath the header. Active module uses Action Blue (`bg-[#2878B5] text-white`); allowed links use `text-[#EAF3FA] hover:bg-white/10`; restricted items use `text-white/35 cursor-not-allowed`.
- **Footer:** White (`#FFFFFF`) bar with `#DCE3EC` border, developer credit (`#173B57`), live clock (`#263445`), active username, and `Logout` button.

### 5.2 Buttons, Inputs & Interactive States
- **Primary Button:** `rounded-lg bg-[#2878B5] px-4 py-2 text-sm font-semibold text-white hover:bg-[#1f6397] disabled:opacity-60`.
- **Secondary / Outline Button:** `rounded-lg border border-[#DCE3EC] bg-white px-4 py-2 text-sm font-medium text-[#263445] hover:bg-[#EAF3FA]`.
- **Destructive Button:** `rounded-lg bg-red-600 text-white hover:bg-red-700` (inside `ConfirmDialog`) or `border-red-200 text-red-600 hover:bg-red-50`.
- **Inputs & Selects:** `rounded-lg border border-[#DCE3EC] bg-white px-3.5 py-2 text-sm text-[#263445] focus:border-[#2878B5] focus:outline-none focus:ring-2 focus:ring-[#2878B5]/15`.

### 5.3 Print Media Stylesheets (`src/index.css`)
- Under `@media print`, `.no-print` elements and outer page chrome are hidden; `#thermal-print-area` (`80mm` or `58mm`) and `#barcode-print-area` render cleanly in pure `#000000` on `#ffffff`.

---

## 6. Accessibility & Proposed Future Enhancements

- **Implemented Accessibility:** Explicit `<label htmlFor="...">` bindings on login and POS forms, `aria-label` on icon-only buttons, `role="alert"` on validation errors, `role="dialog"` + `aria-modal="true"` on modals, and icon + text pairing on all status indicators.
- **Proposed Future Enhancements:** Global `Escape`-key modal dismissal, POS keyboard hotkeys (`F2`/`F9`), and skeleton table loading placeholders.
