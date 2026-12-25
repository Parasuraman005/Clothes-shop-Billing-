# Deployment Guide (`DEPLOYMENT.md`)

This guide explains how **ThreadLine Retail POS** builds and deploys, including **important compatibility details** for **Netlify**, **Vercel**, and **Cloudflare**.

---

## 1. Architecture & Hosting Compatibility Overview

Inspecting `frontend/package.json`, `backend/package.json`, `database/package.json`, `backend/server.ts`, and `database/config/connection.ts`:
- **Frontend (`frontend/`):** Independent React 19 + Tailwind CSS v4 + Vite 8 SPA (`npm run build` at root outputs to `dist/`, or `cd frontend && npm run build` outputs to `frontend/dist/`).
- **Backend (`backend/`):** Independent Node.js (`26` LTS) + Express 4 REST API server (`cd backend && npm run start`, or root `npm run dev:backend`), using `cross-env` for `STANDALONE_BACKEND=true` / `NODE_ENV=production` (plus `--standalone` / `--production` / `--port` / `--host` CLI flags).
- **Database (`database/`):** Embedded SQLite 3 (`better-sqlite3`, a native C++ addon) writing to `./data/store.db` in WAL mode.

### Why You Cannot Run `better-sqlite3` Directly on Pure Serverless Functions
Netlify Functions, Vercel Serverless Functions, and Cloudflare Workers run in **ephemeral, stateless isolates/containers** where:
1. Local filesystem writes (`./data/store.db`) are **wiped** between cold starts or scaled invocations.
2. Native Node addons (`better-sqlite3`) and TCP raw socket printing (`net.Socket` port `9100`) are unsupported in Cloudflare Workers (no Node native bindings / raw TCP sockets) and cannot share a single-writer SQLite WAL file across serverless lambdas.

### Recommended Production Topology
1. **Option 1 — Single-Server Full Stack (Easiest & Preserves Direct LAN/USB Printing):**
   Run `npm run build && npm run start -- --production` (or set `NODE_ENV=production` in your host dashboard) on a persistent Node.js host with disk storage (e.g., **Cloud Run + Persistent Volume**, **Render Web Service with Persistent Disk**, **Railway with Volume**, **Fly.io with Volume**, or a **Linux VPS / Windows Store PC**). Serve both `dist/` and `/api/*` from port `3000`.
2. **Option 2 — Split Independent Hosting (Netlify / Vercel / Cloudflare Pages Frontend + Standalone Express Backend):**
   - Deploy **`frontend/`** (`cd frontend && npm run build` -> `frontend/dist`, or root `npm run build` -> `dist`) to **Netlify**, **Vercel**, or **Cloudflare Pages** with `VITE_API_BASE_URL=https://api.yourshop.com`.
   - Host **`backend/`** (`cd backend && npm run start`, which sets `STANDALONE_BACKEND=true NODE_ENV=production` via `cross-env`) alongside **`database/`** and **`shared/`** on a persistent-disk Node host (or on your **Store PC via Cloudflare Tunnel**).
   - Configure `APP_URL` and `ALLOWED_ORIGINS` on the backend to match your Netlify / Vercel / Cloudflare frontend URL.
3. **Option 3 — Native Cloudflare Serverless Stack (Pages / Workers Static Assets + Workers API + D1 + KV):**
   - Deploy `dist/` (or `frontend/dist/` via `frontend/wrangler.jsonc`) to **Cloudflare Pages** or **Cloudflare Workers Static Assets** (`frontend/public/_headers` sets security headers; SPA fallback uses native `"not_found_handling": "single-page-application"` — do **not** add `/* /index.html 200` to `_redirects` on Cloudflare Workers Static Assets).
   - Deploy `backend/worker.ts` to **Cloudflare Workers** backed by **D1**, **KV** (`CACHE_KV`, `RATE_LIMIT_KV`), and WAF/rate-limit rules (`cloudflare/wrangler.toml`, `cloudflare/deployment/waf-rate-limit-rules.json`).
   - Note: Direct USB/CUPS/TCP-9100 printer sockets return HTTP `501` on Workers; use browser thermal printing or a local store print bridge. See [`docs/CLOUDFLARE_ARCHITECTURE.md`](./docs/CLOUDFLARE_ARCHITECTURE.md) and [`docs/CLOUDFLARE_DEPLOYMENT.md`](./docs/CLOUDFLARE_DEPLOYMENT.md).

---

## 2. Production Build Settings (Shared Across Platforms)

- **Root Build:** `npm install` -> `npm run build` -> output `dist`
- **Frontend-Only Build:** `cd frontend && npm install && npm run build` -> output `frontend/dist`
- **Node.js Version:** `26` (latest 26.x LTS, pinned in `.node-version` and `.nvmrc`)

Verify all TypeScript layers and production builds locally in VS Code before deploying:
```bash
npm run lint
npm run build
```
You should see `dist/index.html` and `dist/assets/` created cleanly with zero TypeScript errors.

---

## 3. Deploying Frontend to Netlify

### Step-by-Step (Netlify Dashboard or CLI)
1. Push your repository to GitHub/GitLab/Bitbucket (verify `.env` and `data/` are excluded via `.gitignore`).
2. Build settings and SPA routing are pre-configured in the committed root [`netlify.toml`](./netlify.toml):
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
   - **Headers:** Serves `/sitemap.xml` as `application/xml; charset=utf-8` and `/robots.txt` as `text/plain; charset=utf-8` with `Cache-Control: public, max-age=3600`.
   - **SPA Fallback:** Non-forced `/* -> /index.html` (`status = 200`), so real static files like `/robots.txt` and `/sitemap.xml` are served directly before falling back to `index.html`.
   *(We intentionally do **not** commit `frontend/public/_redirects`, because `/* /index.html 200` triggers error `100324` on Cloudflare Workers Static Assets.)*
3. Set **Environment variables** in **Netlify -> Site configuration -> Environment variables**:
   - `VITE_API_BASE_URL` = `https://your-backend-domain.com` *(no trailing slash)*
   - `SITE_URL` = `https://your-custom-domain.com` *(optional — on Netlify production builds, `vite.config.ts` automatically falls back to Netlify's built-in `URL` env var when syncing `dist/robots.txt` and `dist/sitemap.xml`)*
4. On your **Backend host**, add your Netlify URL to `ALLOWED_ORIGINS`:
   ```dotenv
   ALLOWED_ORIGINS=https://your-site.netlify.app
   ```
5. **Deploy via Netlify CLI (optional):**
   ```bash
   npm install -g netlify-cli
   netlify login
   netlify deploy --prod --dir=dist
   ```

---

## 4. Deploying Frontend to Vercel

### Step-by-Step (Vercel Dashboard or CLI)
1. Import your Git repository in **Vercel -> Add New Project**.
2. Set **Framework Preset** to **Vite**, and override build settings:
   - **Install Command:** `npm install`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add **Environment Variables** in **Vercel -> Settings -> Environment Variables**:
   - `VITE_API_BASE_URL` = `https://your-backend-domain.com` *(no trailing slash)*
   - `SITE_URL` = `https://your-app.vercel.app`
4. If your app needs client-side path fallback for direct deep links, add `vercel.json` at the repo root:
   ```json
   {
     "rewrites": [
       { "source": "/(.*)", "destination": "/index.html" }
     ]
   }
   ```
5. On your **Backend host**, allow your Vercel origin in `ALLOWED_ORIGINS` (add preview URLs too if testing preview deployments):
   ```dotenv
   ALLOWED_ORIGINS=https://your-app.vercel.app
   ```
6. **Deploy via Vercel CLI (optional):**
   ```bash
   npm install -g vercel
   vercel login
   vercel --prod
   ```

---

## 5. Deploying with Cloudflare (Cloudflare Pages + Optional Cloudflare Tunnel)

### Part A: Frontend on Cloudflare Pages
1. Open **Cloudflare Dashboard -> Workers & Pages -> Create -> Pages -> Connect to Git**.
2. Configure build settings:
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
   - *(`frontend/public/_headers` is copied into `dist/` automatically for security headers, and SPA fallback is configured natively via `frontend/wrangler.jsonc` `"not_found_handling": "single-page-application"` for Workers Static Assets or automatically on Cloudflare Pages — do **not** add `/* /index.html 200` to `_redirects` on Workers Static Assets, as it triggers error `100324` infinite loop.)*
3. Under **Settings -> Environment variables** (Production):
   - `NODE_VERSION` = `26`
   - `VITE_API_BASE_URL` = `https://api.yourdomain.com` *(no trailing slash)*
4. Deploy directly via **Wrangler CLI (optional)**:
   ```bash
   npm install -g wrangler
   wrangler login
   npm run build
   wrangler pages deploy dist --project-name=threadline-pos
   ```

### Part B: Exposing Your Local/VPS Backend + SQLite Safely via Cloudflare Tunnel (Best for Store Hardware)
Because this app uses **SQLite (`better-sqlite3`)** and **local LAN/USB thermal printers**, **Cloudflare Tunnel (`cloudflared`)** is an ideal companion: your Express server and `./data/store.db` stay safely on your store machine or VPS (no exposed router ports needed), while Cloudflare exposes `https://api.yourdomain.com` with automatic HTTPS!

1. Run your production backend on port `3000` (works on Windows CMD, PowerShell, macOS, and Linux):
   ```bash
   npm run start -- --production
   ```
2. Set `/.env` on the backend machine:
   ```dotenv
   NODE_ENV=production
   PORT=3000
   DB_PATH=./data/store.db
   APP_URL=https://api.yourdomain.com
   ALLOWED_ORIGINS=https://your-site.pages.dev,https://pos.yourdomain.com
   SESSION_SECRET=<64-char-hex-secret>
   ```
3. Point your Cloudflare Tunnel ingress rule to `http://127.0.0.1:3000`:
   ```bash
   cloudflared tunnel run --url http://127.0.0.1:3000 <your-tunnel-name>
   ```
4. Set `VITE_API_BASE_URL=https://api.yourdomain.com` in Cloudflare Pages and redeploy `dist/`.

### Part C: Native Cloudflare Workers + D1 + KV Deployment (No Local PC / VPS Needed)
For full edge-hosted deployment using `backend/worker.ts`, **Cloudflare D1**, **Cloudflare KV**, and **WAF Rate Limiting**, follow the complete step-by-step runbook in [`docs/CLOUDFLARE_DEPLOYMENT.md`](./docs/CLOUDFLARE_DEPLOYMENT.md) (Wrangler resource creation, D1 migrations, read-only SQLite export via `npm run cf:export-d1`, `scrypt`→`PBKDF2-SHA256` password reset cutover, secrets, CI/CD, and backups).

---

## 6. Post-Deployment Verification Checklist

1. **Backend Health:** `curl https://your-backend-domain.com/api/health` returns `{"ok":true,"status":"healthy",...}`.
2. **CORS Check:** Open browser DevTools -> Network tab on your deployed frontend URL; `GET /api/auth/status` returns `200` with `Access-Control-Allow-Origin` matching your frontend URL (no `403 Cross-origin request blocked`).
3. **Persistence Check:** Complete first-run admin setup or create a test product/bill, restart the backend service, and confirm the created record remains visible.
4. **HTTPS Mixed-Content Check:** Never point an `https://` Netlify/Vercel/Cloudflare frontend to an `http://` backend URL — browsers block mixed content; always serve the backend over `https://`.
