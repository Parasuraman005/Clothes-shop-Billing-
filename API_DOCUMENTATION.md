# API Documentation (`API_DOCUMENTATION.md`)

**Base URL (Local Full-Stack / Express):** `http://localhost:3000/api`  
**Base URL (Cloudflare Workers / Separate Frontend Host):** `${VITE_API_BASE_URL}/api`  
**Express Router Entry:** [`backend/routes/index.ts`](./backend/routes/index.ts)  
**Cloudflare Worker Entry:** [`backend/worker.ts`](./backend/worker.ts) → [`backend/src/routes/registerRoutes.ts`](./backend/src/routes/registerRoutes.ts)

---

## 1. Authentication, Headers & Security Model

### Required Headers
All endpoints **except** `/api/health`, `/api/auth/status`, `/api/auth/setup-admin`, and `/api/auth/login` require authentication via **either or both**:
- `Authorization: Bearer <token>` — HMAC-SHA256 signed token issued at login/setup (`12h` expiry).
- `X-API-Key: <tempApiKey>` (or `Authorization: ApiKey <tempApiKey>`) — Short-lived `tl_tmp_...` key issued at login, rotated automatically by `frontend/src/services/httpClient.ts` (re-exported via `frontend/src/lib/api.ts`) 90 seconds before expiry via `POST /api/auth/temp-key`, and revoked on logout.

If both headers are sent, the backend validates that both belong to the same active user.

### Optional Headers
- `Content-Type: application/json` (required for JSON request bodies; max body limit `2mb`).
- `X-Idempotency-Key: <uuid>` — Prevents duplicate submissions on `POST /api/bills`, `POST /api/returns`, `POST /api/invoices`, and `POST /api/printers/print`.

### Rate Limits, Client Timeouts & CORS
- **Express Backend (`backend/middleware/rateLimitMiddleware.ts`):**
  - Auth (`POST /api/auth/login`, `POST /api/auth/setup-admin`): `25 req / 15 min` per IP (`RATE_LIMIT_AUTH_MAX`).
  - Write mutations (`POST`, `PUT`, `PATCH`, `DELETE`): `120 req / 1 min` per IP (`RATE_LIMIT_WRITE_MAX`).
  - General API (`GET /api/*`): `300 req / 1 min` per IP (`RATE_LIMIT_API_MAX`).
- **Cloudflare Worker Backend (`backend/src/middleware/rateLimit.ts`):** 5-tier distributed rate limiting (optional native `RL_*` bindings + `RATE_LIMIT_KV` sliding windows + temporary blocks + D1 `rate_limit_violations` auditing):
  - `auth`: `10 req / 15 min` per IP (2 violations → `30 min` block).
  - `billing`: `60 req / 1 min` per IP + User ID (3 violations → `5 min` block).
  - `inventory`: `90 req / 1 min` per IP + User ID (3 violations → `5 min` block).
  - `reports`: `30 req / 1 min` per IP + User ID (2 violations → `3 min` block).
  - `read`: `180 req / 1 min` per IP + User ID (4 violations → `2 min` block).
  - Production uses Cloudflare's immutable `CF-Connecting-IP` header and ignores spoofable `X-Forwarded-For` headers.
- Responses include `X-Request-Id`, `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`, and `Retry-After` on HTTP `429`. The frontend client (`frontend/src/services/httpClient.ts`) enforces a `20s` `AbortController` timeout and surfaces `Retry-After` seconds on `ApiError.retryAfterSeconds`.
- Cross-origin requests require the origin to match `APP_URL`, dev localhost/127.0.0.1 ports (when not in production), or an entry in `ALLOWED_ORIGINS`. Unauthorized origins receive `403`. No wildcard `*` origins are permitted.

### Error Format
All errors return JSON:
```json
{
  "error": "Human-readable error description"
}
```

---

## 2. Endpoints Reference

### Health
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Runs `SELECT 1` on SQLite / D1 and returns `{ ok: true, status: "healthy", runtime?: "cloudflare-workers", timestamp }`, or `503` if degraded. |

### Authentication (`/api/auth`)
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/auth/status` | Public | Returns `{ needsAdminSetup, shopName, logoDataUrl, themeId, fontId }`. |
| `POST` | `/api/auth/setup-admin` | Public (one-time) | Creates first active admin (if no admins exist and `ADMIN_PASSCODE` unset). Body: `{ fullName, username, password, seedSampleCatalog }`. |
| `POST` | `/api/auth/login` | Public | Authenticates username/password and returns `{ token, user, tempApiKey, tempApiKeyExpiresAt }`. |
| `POST` | `/api/auth/temp-key` | `requireAuth` | Rotates the caller's temporary API key and returns `{ tempApiKey, expiresAt }`. |
| `POST` | `/api/auth/logout` | `requireAuth` | Revokes the active temporary API key and writes an audit log. |
| `GET` | `/api/auth/me` | `requireAuth` | Returns `{ user }` for the authenticated session. |

### Dashboard & Settings
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/dashboard` | `requireAuth` | Returns `{ summary, settings }` (live today's sales, bill count, product count, low stock count, pending invoices, active staff). |
| `GET` | `/api/settings` | `requireAuth` | Returns `{ settings }`. |
| `PUT` | `/api/settings` | `settings` + `modifySettings` | Updates store profile, GSTIN, currency, printer config, receipt config, page layout, theme/font, and keyboard shortcuts. |

### Products & Categories
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/categories` | `inventory` \| `billing` \| `invoices` \| `barcodes` | Lists all categories. |
| `POST` | `/api/categories` | `inventory` + (`addProducts` \| `editProducts`) | Creates a category `{ name, description }`. |
| `PUT` | `/api/categories/:id` | `inventory` + `editProducts` | Renames/updates category and cascades product category names. |
| `DELETE` | `/api/categories/:id` | `inventory` + `deleteProducts` | Deletes a category (guarded if referenced). |
| `GET` | `/api/products/next-code` | `inventory` | Returns `{ nextProductCode }` (e.g., `PRD-013`). |
| `GET` | `/api/products` | `billing` \| `inventory` \| `invoices` \| `barcodes` | Lists products (supports `?search=...`, optional pagination `?page=&limit=`). |
| `GET` | `/api/products/:id` | `billing` \| `inventory` \| `invoices` \| `barcodes` | Fetches a single product by ID. |
| `POST` | `/api/products` | `inventory` + `addProducts` | Creates a product SKU with barcode, GST slab, pricing, and initial stock. |
| `PUT` | `/api/products/:id` | `inventory` + `editProducts` | Updates product details/pricing/stock. |
| `DELETE` | `/api/products/:id` | `inventory` + `deleteProducts` | Deletes a product SKU. |

### Customers
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/customers` | `billing` \| `sales` | Searches customers (`?search=...` matches name, phone, or `CUST-###`). |
| `GET` | `/api/customers/:id` | `billing` \| `sales` | Fetches a single customer record. |
| `POST` | `/api/customers` | `billing` \| `sales` | Creates a customer `{ name, phone, address }`. |
| `PUT` | `/api/customers/:id` | `billing` \| `sales` | Updates customer details. |
| `DELETE` | `/api/customers/:id` | `sales` + `deleteBills` | Removes a customer record. |

### Bills & Returns
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/bills` | `sales` | Lists bills (supports `?date=YYYY-MM-DD`, `?search=...`, `?page=&limit=`). |
| `GET` | `/api/bills/:id` | `sales` | Fetches full bill with line items and linked returns. |
| `POST` | `/api/bills` | `billing` + `createBills` (+ `applyDiscounts` if discount > 0) | Atomically verifies sales rep password, saves bill, updates/creates customer, and deducts stock. Honors `X-Idempotency-Key`. |
| `PUT` | `/api/bills/:id` | `sales` + `editBills` | Updates customer info & payment mode on an existing bill. |
| `DELETE` | `/api/bills/:id` | `sales` + `deleteBills` | Deletes bill and restores sold quantities back to inventory. |
| `GET` | `/api/returns/eligible-items` | `billing` + `processReturns` | Searches previously billed items eligible for return (`?search=...`). |
| `GET` | `/api/returns` | `sales` | Lists product returns and cash refunds (`?date=`, `?search=`). |
| `GET` | `/api/returns/:id` | `sales` | Fetches a return bill by ID. |
| `POST` | `/api/returns` | `billing` + `processReturns` | Processes Scenario A (adjusted on original bill), Scenario B (separate return bill), or `cash_refund` (no product stock change) with sales rep authorization. Honors `X-Idempotency-Key`. |

### Supplier Invoices & GRNs (`/api/invoices`)
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/invoices` | `invoices` | Lists supplier invoices (`?page=&limit=`). |
| `GET` | `/api/invoices/:id` | `invoices` | Fetches invoice and line items. |
| `POST` | `/api/invoices` | `invoices` + `addInvoices` | Records purchase invoice, generates GRN, and optionally updates inventory stock/costs. Honors `X-Idempotency-Key`. |
| `PUT` | `/api/invoices/:id` | `invoices` + `editInvoices` | Updates supplier metadata, invoice date, and notes. |
| `POST` | `/api/invoices/:id/pay` | `invoices` + `editInvoices` | Records a payment `{ amount }` against an invoice and updates `paymentStatus`. |
| `DELETE` | `/api/invoices/:id` | `invoices` + `deleteInvoices` | Deletes invoice (and reverts stock adjustments where applicable). |

### Users & Sales Representatives
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/users` | `users` | Lists system user accounts. |
| `GET` | `/api/users/:id` | `users` | Gets a single user account. |
| `POST` | `/api/users` | `users` + `addUsers` | Creates a user with role & granular permissions. |
| `PUT` | `/api/users/:id` | `users` + `editUsers` | Updates user profile, password, permissions, or active status (prevents deactivating the last active admin). |
| `DELETE` | `/api/users/:id` | `users` + `deleteUsers` | Deletes a user account (guarded against last admin). |
| `GET` | `/api/sales-reps` | `billing` \| `users` \| `invoices` | Lists active authorized sales reps for billing/invoice verification dropdowns. |
| `GET` | `/api/sales-reps/manage` | `users` | Lists managed sales representative records. |
| `GET` | `/api/sales-reps/:id` | `users` | Fetches a single sales rep. |
| `POST` | `/api/sales-reps` | `users` + `addSalesReps` | Creates a billing-only sales rep account. |
| `PUT` | `/api/sales-reps/:id` | `users` + `editSalesReps` | Updates sales rep name, status, or password. |
| `DELETE` | `/api/sales-reps/:id` | `users` + `deleteSalesReps` | Deletes a sales rep. |

### Reports, Daily Accounts, Audit Logs & Printers
| Method | Endpoint | Auth / Permission | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/reports` | `reports` | Returns aggregated analytics for `?dateFrom=YYYY-MM-DD&dateTo=YYYY-MM-DD` (gross/net sales, returns, exact daily payment breakdown, sales by rep, top products, category breakdown, live inventory valuation, payables summary). |
| `GET` | `/api/reports/daily-accounts` | `reports` | Lists persisted `daily_accounts` records (`?dateFrom=&dateTo=`). Returns `{ accounts }`. |
| `PUT` | `/api/reports/daily-accounts/:date` | `reports` | Saves `{ openingBalance, expenses, denoms }` for `YYYY-MM-DD`. Returns `{ account }`. |
| `GET` | `/api/audit-logs` | `users` \| `settings` \| `reports` | Lists recent audit trail events (`?entityType=&limit=`). |
| `GET` | `/api/printers/discover` | `settings` \| `billing` \| `barcodes` \| `inventory` \| `sales` | Express: discovers OS spooler, USB, and saved LAN printers. **Cloudflare Worker:** returns `501` `{ bridgeRequired: true }` (use browser print or local print bridge). |
| `POST` | `/api/printers/test` | `settings` \| `billing` \| `barcodes` | Express: probes TCP `9100` or OS spooler printer connectivity. **Cloudflare Worker:** returns `501` `{ bridgeRequired: true }`. |
| `POST` | `/api/printers/print` | Role-scoped (`billing`/`sales`/`barcodes`/`inventory`/`settings`) | Express: dispatches raw Base64 ESC/POS, TSPL, or ZPL payload to configured printer. Honors `X-Idempotency-Key`. **Cloudflare Worker:** returns `501` `{ bridgeRequired: true }`. |

---

## 3. Quick Verification Example (`curl`)

```bash
# 1. Health check
curl http://127.0.0.1:3000/api/health

# 2. Login and inspect token + tempApiKey
curl -X POST http://127.0.0.1:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"YOUR_PASSWORD"}'

# 3. Call a protected endpoint
curl http://127.0.0.1:3000/api/products \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "X-API-Key: YOUR_TEMP_API_KEY"
```
