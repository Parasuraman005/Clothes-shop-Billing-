# Environment & Keys Setup Guide (`ENV_KEY_SETUP.md`)

This guide explains **which file to edit**, **where to obtain or generate each key**, and **which layer (Frontend, Backend, or Database) uses each variable** in **ThreadLine Retail POS**.

---

## 1. Which File Should You Edit?

Both the **Backend** (`backend/config/bootstrapEnv.ts`, loading root `.env` then overriding with `backend/.env` while preserving explicit `cross-env`/shell `STANDALONE_BACKEND` and `NODE_ENV`) and the **Frontend bundler** (`vite.config.ts` via `envDir` resolved from `fileURLToPath(import.meta.url)`) read environment variables from the **root `.env` file** at the repository root:

```text
/
├── .env              <-- CREATE & EDIT THIS FILE (ignored by git; used at runtime)
├── .env.example      <-- Root template (safe to commit; copy from here)
├── backend/.env.example   <-- Reference template for backend-only variables
├── frontend/.env.example  <-- Reference template for frontend-only variables
└── database/.env.example  <-- Reference template for database path variable
```

### Quick Setup Command

Run this from the project root directory to create your active `.env` file:

```bash
cp .env.example .env
```

*(On Windows PowerShell — never overwrites an existing `.env`: `if (-not (Test-Path ".\.env")) { Copy-Item ".\.env.example" ".\.env" }`. See also [`ENVIRONMENT_SETUP.md`](./ENVIRONMENT_SETUP.md).)*

- **Local / Self-Hosted (VPS, Docker, local machine):** Edit **`/.env`** directly, then restart the server (`npm run dev` or `npm run start`).
- **AI Studio / Cloud Hosting:** Platform-injected variables (`GEMINI_API_KEY`, `APP_URL`, `DISABLE_HMR`) are managed in the hosting **Secrets / Environment Variables** panel; use **`/.env`** for any extra overrides like `TEMP_API_KEY_TTL_MINUTES` or `ALLOWED_ORIGINS`.

> **Security Rule:** Never commit **`/.env`** to Git, and never place private keys (`SESSION_SECRET`, `ADMIN_PASSCODE`, `GEMINI_API_KEY`) inside `frontend/` or prefix them with `VITE_`. Anything starting with `VITE_` is embedded into browser JavaScript.

---

## 2. Complete Variable Reference by Layer

### A. Frontend Variables (`frontend/`)

| Variable | Default | Where to Get / How to Set | File(s) That Read It |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | *(blank)* | **Leave blank** when serving from the same origin or Vite dev proxy. Set this if you host the frontend and backend on **different domains** (e.g., `https://api.yourshop.com` — no trailing `/`). | `frontend/src/services/httpClient.ts` |
| `VITE_API_PROXY_TARGET` | `http://localhost:3000` | Backend target URL used by `frontend/vite.config.ts` when running the standalone frontend dev server (`cd frontend && npm run dev` on port `5173`). | `frontend/vite.config.ts` |
| `SITE_URL` | *(blank)* | Public production origin (no trailing slash) synced into `dist/robots.txt` and `dist/sitemap.xml` at build time. Read from shell env or `.env`; on Netlify production builds, falls back automatically to Netlify's built-in `URL` env var. | `vite.config.ts`, `frontend/vite.config.ts` |

> **Important:** After changing `VITE_API_BASE_URL`, rebuild the frontend (`npm run build`) or restart `npm run dev` so Vite injects the new value.

---

### B. Backend Variables (`backend/`)

#### 1. Temporary API Keys & Sessions

| Variable | Default | Where to Get / How to Set | File(s) That Read It |
| :--- | :--- | :--- | :--- |
| `TEMP_API_KEY_TTL_MINUTES` | `15` | **Set any number from `1` to `120` (minutes).** Recommended: `15` (standard security) or `30`–`60` for busy counters. You do **not** generate temporary API keys manually—the backend generates cryptographically random `tl_tmp_...` keys at login, stores only their SHA-256 hashes in SQLite (`temp_api_keys`), rotates them automatically in client memory 90 seconds before expiry, and revokes them on logout. | `backend/config/env.ts`, `backend/services/apiKeyService.ts` |
| `SESSION_SECRET` | *(auto-generated at boot)* | **Optional** (recommended for production). If omitted, the server generates a secure random 32-byte secret on startup (users simply log in again after a server restart). To keep Bearer sessions valid across server restarts, generate a 64-character hex string in your terminal (command below) and paste it into `/.env`. | `backend/config/env.ts`, `backend/services/authService.ts` |
| `ADMIN_PASSCODE` | *(blank)* | **Optional emergency override** for the built-in `admin` username. Leave blank to use the normal interactive first-run Admin Setup screen (`POST /api/auth/setup-admin`). If you need a break-glass admin passcode, choose a strong password (12+ chars) and set it here. | `backend/config/env.ts`, `backend/controllers/authController.ts` |

**How to generate a secure `SESSION_SECRET` (optional):**

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
*(Or with OpenSSL: `openssl rand -hex 32`)*

---

#### 2. CORS, Networking & Rate Limiting

| Variable | Default | Where to Get / How to Set | File(s) That Read It |
| :--- | :--- | :--- | :--- |
| `ALLOWED_ORIGINS` | *(blank)* | Comma-separated list of extra frontend **origins** (`scheme://host[:port]`, **no trailing slash or path**). Same-origin requests, `http://localhost:PORT`, `http://127.0.0.1:PORT`, and `APP_URL` are already allowed automatically. Copy any extra browser URL from your address bar (for example: `https://pos.yourstore.com,http://192.168.1.50:3000`). | `backend/config/env.ts`, `backend/middleware/securityMiddleware.ts` |
| `APP_URL` | *(blank / platform-injected)* | In AI Studio / Cloud Run, this is **automatically injected**. When self-hosting behind a reverse proxy or custom domain, set it to your exact public site URL (e.g., `https://pos.yourstore.com`). | `backend/config/env.ts` |
| `PORT` | `3000` | Listening port for Express + Vite. Keep `3000` in AI Studio; locally you may change it if port `3000` is occupied. | `backend/config/env.ts`, `backend/server.ts` |
| `NODE_ENV` | `development` | Set to `production` when running the compiled bundle via `npm run start`; leave unset or `development` for `npm run dev`. | `backend/config/env.ts`, `backend/server.ts` |
| `RATE_LIMIT_API_MAX` | `300` | Max general `/api/*` requests per minute per IP (`1`–`...`). Increase only if a shared store LAN IP hits `429` limits. | `backend/config/env.ts`, `backend/middleware/rateLimitMiddleware.ts` |
| `RATE_LIMIT_WRITE_MAX` | `120` | Max `POST` / `PUT` / `DELETE` requests per minute per IP. | `backend/config/env.ts`, `backend/middleware/rateLimitMiddleware.ts` |
| `RATE_LIMIT_AUTH_MAX` | `25` | Max login / first-run setup attempts per 15 minutes per IP. | `backend/config/env.ts`, `backend/middleware/rateLimitMiddleware.ts` |

---

### C. Database Variables (`database/`)

| Variable | Default | Where to Get / How to Set | File(s) That Read It |
| :--- | :--- | :--- | :--- |
| `DB_PATH` | `./data/store.db` | File path for the SQLite database (relative to project root or an absolute path like `/var/data/store.db`). Leave as `./data/store.db` to preserve existing store records; parent directories are created automatically. | `database/config/connection.ts` |

---

### D. Platform / External API Variables

| Variable | Default | Where to Get / How to Set | Notes |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | `MY_GEMINI_API_KEY` | **Google AI Studio → Get API key** (`aistudio.google.com/apikey`), or injected automatically via the AI Studio **Secrets** panel. | Reserved in `/.env.example` for server-side Gemini features; **not required** for core POS billing, inventory, or temporary API keys. |

---

## 3. Ready-to-Use `/.env` Examples

### Local Development Example (`/.env`)

```dotenv
PORT=3000
DB_PATH=./data/store.db

# Temporary API key lifetime (minutes, 1-120)
TEMP_API_KEY_TTL_MINUTES=15

# Leave blank for same-origin /api proxy
VITE_API_BASE_URL=

# Optional extra CORS origins (example: Vite standalone port or LAN IP)
ALLOWED_ORIGINS=http://localhost:5173
```

### Self-Hosted Production Example (`/.env`)

```dotenv
NODE_ENV=production
PORT=3000
APP_URL=https://pos.yourstore.com
ALLOWED_ORIGINS=https://pos.yourstore.com

DB_PATH=/var/lib/threadline/store.db

# Generate via: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
SESSION_SECRET=replace_with_64_char_random_hex_string
TEMP_API_KEY_TTL_MINUTES=15

RATE_LIMIT_API_MAX=300
RATE_LIMIT_WRITE_MAX=120
RATE_LIMIT_AUTH_MAX=25

VITE_API_BASE_URL=
```

---

## 4. Verification After Editing `/.env`

1. Restart the server (`npm run dev` locally, or `npm run build && npm run start` in production).
2. Confirm the API is healthy:
   ```bash
   curl http://127.0.0.1:3000/api/health
   ```
   Expected response:
   ```json
   {"ok":true,"status":"healthy","timestamp":"..."}
   ```
3. Log in through the UI: the backend automatically issues a Bearer token + temporary API key (`tl_tmp_...` valid for `TEMP_API_KEY_TTL_MINUTES`), attaches `X-API-Key` in memory on API requests, rotates it before expiry, and revokes it when you log out.

---

## 5. Cloudflare Workers & Pages Variables (`cloudflare/wrangler.toml`)

When deploying the serverless Worker backend (`backend/worker.ts`) instead of Express:
- **Non-secret `[vars]` in `cloudflare/wrangler.toml`:** `ENVIRONMENT`, `APP_URL`, `ALLOWED_ORIGINS`, `TEMP_API_KEY_TTL_MINUTES`, `API_TIMEOUT_MS` (default `25000` ms).
- **Bindings:** `DB` (D1 database), `CACHE_KV` (KV cache), `RATE_LIMIT_KV` (KV distributed rate limiter), optional `ASSETS_R2` (R2 bucket), and optional native `RL_AUTH` / `RL_BILLING` / `RL_INVENTORY` / `RL_REPORTS` / `RL_READ` rate-limit bindings.
- **Secrets (never put in `wrangler.toml` or Git):**
  ```bash
  npx wrangler secret put SESSION_SECRET --config cloudflare/wrangler.toml --env production
  npx wrangler secret put ADMIN_PASSCODE --config cloudflare/wrangler.toml --env production
  ```
- **Cloudflare Pages frontend env var (public only):** `VITE_API_BASE_URL=https://api.yourdomain.com`.

> See [`docs/CLOUDFLARE_DEPLOYMENT.md`](./docs/CLOUDFLARE_DEPLOYMENT.md) for the complete deployment and `scrypt`→`PBKDF2-SHA256` cutover workflow.

