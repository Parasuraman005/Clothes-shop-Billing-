# Environment Setup Guide — ThreadLine Retail POS

> Developed and designed by Parasuraman.  
> Template file: **`.env.example`** (never commit **`.env`**)

---

## 1. Create Your Local `.env` Safely (PowerShell)

```powershell
cd "D:\PROJECTS - CODE FILES\Threadline - POS"

# Copy template ONLY if .env does not already exist (never overwrite existing secrets!)
if (-not (Test-Path ".\.env")) {
  Copy-Item ".\.env.example" ".\.env"
  Write-Host "Created .env from .env.example"
} else {
  Write-Host ".env already exists — keeping existing secrets intact."
}
```

## 2. How Environment Variables Are Loaded

- **Backend (`backend/config/bootstrapEnv.ts`):** Loads root `.env`, then optional `backend/.env` (`override: true`), while preserving explicit CLI/shell flags such as `STANDALONE_BACKEND` and `NODE_ENV`.
- **Database (`database/config/connection.ts`):** Reads `DB_PATH` from root `.env` (or `database/.env`). Defaults to `./data/store.db` resolved relative to the project root.
- **Frontend (`vite.config.ts` / `frontend/vite.config.ts`):** Exposes **only** variables prefixed with `VITE_` to browser JavaScript. Also reads `SITE_URL` at build time for `dist/robots.txt` and `dist/sitemap.xml`.

> **Security rule:** Never place `SESSION_SECRET`, `ADMIN_PASSCODE`, `GEMINI_API_KEY`, or `DB_PATH` inside `frontend/` or any `VITE_*` variable.

## 3. Variable Reference

| Variable | Scope | Default / Example | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | Backend | `development` | Set to `production` when serving built `dist/` |
| `PORT` | Backend | `3000` | Express server port |
| `APP_URL` | Backend | `http://localhost:3000` | Public origin added to CORS allowlist |
| `SITE_URL` | Build (`vite.config.ts`) | *(blank)* | Public domain synced into `dist/robots.txt` & `dist/sitemap.xml` (auto-falls back to Netlify `URL` in prod) |
| `ALLOWED_ORIGINS` | Backend | *(blank)* | Comma-separated extra CORS origins (`http://localhost:5173` allowed automatically in dev) |
| `SESSION_SECRET` | Backend (SECRET) | *(blank)* | 64-char hex HMAC-SHA256 secret (`>=16` chars). If blank, a random secret is generated each boot (sessions reset on restart) |
| `ADMIN_PASSCODE` | Backend (SECRET) | *(blank)* | Optional override passcode for `admin`. Leave blank to use the first-run setup UI |
| `TEMP_API_KEY_TTL_MINUTES` | Backend | `15` | Clamped between `1` and `120` |
| `RATE_LIMIT_API_MAX` | Backend | `300` | Requests per minute per client IP |
| `RATE_LIMIT_WRITE_MAX` | Backend | `120` | Write requests per minute per client IP |
| `RATE_LIMIT_AUTH_MAX` | Backend | `25` | Auth attempts per 15 minutes per client IP |
| `DB_PATH` | Database / Backend | `./data/store.db` | Relative to project root or absolute persistent path |
| `VITE_API_BASE_URL` | Frontend (PUBLIC) | *(blank)* | Leave blank for same-origin (`http://localhost:3000`). Set to backend origin (no trailing slash) for split hosting |
| `GEMINI_API_KEY` | Backend (SECRET) | *(blank)* | Optional server-side key only if Gemini features are enabled |

## 4. Generating a Strong `SESSION_SECRET` (Local Only)

Run this in PowerShell and paste the output after `SESSION_SECRET=` in your local `.env`:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Do **not** commit `.env`, `data/store.db`, or any real API keys. Confirm `.gitignore` excludes both `.env` and `data/`.
