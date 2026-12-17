# Deployment Guide (`DEPLOYMENT.md`)

This guide explains how **ThreadLine Retail POS** builds and deploys, including **important compatibility details** for **Netlify**, **Vercel**, and **Cloudflare**.

---

## 1. Architecture & Hosting Compatibility Overview

inspecting `package.json`, `vite.config.ts`, `backend/server.ts`, and `database/config/connection.ts` reveals:
- **Frontend (`frontend/`):** Static React 19 + Tailwind CSS v4 + Vite 8 SPA (`npm run build` outputs to `dist/`).
- **Backend (`backend/server.ts`):** Persistent Node.js + Express 4 server (`tsx backend/server.ts`), using `better-sqlite3` (a native C++ addon) and local disk storage (`./data/store.db` in WAL mode).

### Why You Cannot Run `better-sqlite3` Directly on Pure Serverless Functions
Netlify Functions, Vercel Serverless Functions, and Cloudflare Workers run in **ephemeral, stateless isolates/containers** where:
1. Local filesystem writes (`./data/store.db`) are **wiped** between cold starts or scaled invocations.
2. Native Node addons (`better-sqlite3`) and TCP raw socket printing (`net.Socket` port `9100`) are unsupported in Cloudflare Workers (no Node native bindings / raw TCP sockets) and cannot share a single-writer SQLite WAL file across serverless lambdas.

### Recommended Production Topology
1. **Option 1 — Single-Server Full Stack (Easiest & Preserves Direct LAN/USB Printing):**
   Run `npm run build && NODE_ENV=production npm run start` on a persistent Node.js host with disk storage (e.g., **Cloud Run + Cloud Storage/Persistent Volume**, **Render Web Service with Persistent Disk**, **Railway with Volume**, **Fly.io with Volume**, or a **Linux VPS / Store PC**). Serve both `dist/` and `/api/*` from port `3000`.
2. **Option 2 — Split Hosting (Netlify / Vercel / Cloudflare Pages Frontend + Persistent Backend):**
   - Deploy **`dist/`** (the Vite React frontend) to **Netlify**, **Vercel**, or **Cloudflare Pages** with `VITE_API_BASE_URL=https://api.yourshop.com`.
   - Host the **Express + SQLite backend** on a persistent-disk Node host (or on your **Store PC via Cloudflare Tunnel** so thermal printers & `./data/store.db` stay local while accessible over HTTPS!).
   - Configure `APP_URL` and `ALLOWED_ORIGINS` on the backend to match your Netlify / Vercel / Cloudflare frontend URL.

---

## 2. Production Build Settings (Shared Across Platforms)

- **Install Command:** `npm install`
- **Build Command:** `npm run build`
- **Output / Publish Directory:** `dist` (configured in `vite.config.ts` -> `build.outDir`)
- **Node.js Version:** `20` or `22` (`>= 20`)

Verify the production build locally in VS Code before deploying:
```bash
npm run lint
npm run build
```
You should see `dist/index.html` and `dist/assets/` created cleanly with zero TypeScript errors.

---

## 3. Deploying Frontend to Netlify

### Step-by-Step (Netlify Dashboard or CLI)
1. Push your repository to GitHub/GitLab/Bitbucket (verify `.env` and `data/` are excluded via `.gitignore`).
2. Add a `netlify.toml` (optional if configuring in UI) or set these values in **Netlify -> Site configuration -> Build & deploy**:
   - **Build command:** `npm run build`
   - **Publish directory:** `dist`
3. Configure SPA routing (so refreshing any route serves `index.html`):
   Create `frontend/public/_redirects` containing:
   ```text
   /*    /index.html   200
   ```
   *(Vite copies `frontend/public/*` into `dist/` during `npm run build`.)*
4. Set **Environment variables** in **Netlify -> Site configuration -> Environment variables**:
   - `VITE_API_BASE_URL` = `https://your-backend-domain.com` *(no trailing slash)*
   - `SITE_URL` = `https://your-site.netlify.app` *(optional; synced by `vite.config.ts` into `robots.txt`/`sitemap.xml`)*
5. On your **Backend host**, add your Netlify URL to `ALLOWED_ORIGINS`:
   ```dotenv
   ALLOWED_ORIGINS=https://your-site.netlify.app
   ```
6. **Deploy via Netlify CLI (optional):**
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
   - *(Note: Cloudflare Pages automatically serves `dist/index.html` for unknown paths when no `_redirects` overrides it, giving built-in SPA routing.)*
3. Under **Settings -> Environment variables** (Production):
   - `NODE_VERSION` = `22`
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

1. Run your production backend on port `3000`:
   ```bash
   NODE_ENV=production npm run start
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

---

## 6. Post-Deployment Verification Checklist

1. **Backend Health:** `curl https://your-backend-domain.com/api/health` returns `{"ok":true,"status":"healthy",...}`.
2. **CORS Check:** Open browser DevTools -> Network tab on your deployed frontend URL; `GET /api/auth/status` returns `200` with `Access-Control-Allow-Origin` matching your frontend URL (no `403 Cross-origin request blocked`).
3. **Persistence Check:** Complete first-run admin setup or create a test product/bill, restart the backend service, and confirm the created record remains visible.
4. **HTTPS Mixed-Content Check:** Never point an `https://` Netlify/Vercel/Cloudflare frontend to an `http://` backend URL — browsers block mixed content; always serve the backend over `https://`.
