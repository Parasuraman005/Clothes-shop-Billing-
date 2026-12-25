# ThreadLine Retail POS — Cloudflare Deployment Guide

This guide lists the exact steps to deploy **ThreadLine Retail POS** to your own **Cloudflare account** (Pages + Workers + D1 + KV). Live cloud deployment has **not** been executed from this local workspace because it requires your Cloudflare account credentials and resource IDs.

---

## 1. Prerequisites & Account Setup

1. Install dependencies locally: `npm install`
2. Create or log in to a Cloudflare account and authenticate Wrangler:
   ```bash
   npx wrangler login
   npx wrangler whoami
   ```
3. Run local preflight verification before deploying:
   ```bash
   npm run cf:typecheck
   npm run test:worker
   npm run build
   ```

---

## 2. Create Cloudflare D1 Database & KV Namespaces

Create resources per environment (example shown for **production**; repeat with `-staging` for staging):

```bash
# D1 database
npx wrangler d1 create threadline-pos-db-production

# KV namespaces (cache + distributed rate limiter)
npx wrangler kv namespace create CACHE_KV --env production
npx wrangler kv namespace create RATE_LIMIT_KV --env production
```

Copy the returned `database_id` and KV `id` values into `cloudflare/wrangler.toml` under `[env.production]` (and `[env.staging]`), replacing all `REPLACE_WITH_*` placeholders.

*(Optional)* If you plan to use native edge rate limiting bindings (`[[ratelimits]]`), uncomment the block in `cloudflare/wrangler.toml` with unique positive `namespace_id` values.

---

## 3. Apply D1 Schema Migrations

```bash
# Apply to local D1 simulator (for `wrangler dev`)
npx wrangler d1 migrations apply threadline-pos-db --local --config cloudflare/wrangler.toml

# Apply to remote staging D1
npx wrangler d1 migrations apply threadline-pos-db-staging --remote --config cloudflare/wrangler.toml --env staging

# Apply to remote production D1
npx wrangler d1 migrations apply threadline-pos-db-production --remote --config cloudflare/wrangler.toml --env production
```

> **Note:** Rollback scripts live under `database/migrations/rollbacks/` so Wrangler ignores them during forward migrations.

---

## 4. Export & Import Existing SQLite Data (`./data/store.db`)

The exporter opens `./data/store.db` in **read-only mode** — it never alters or deletes your local database.

```bash
# 1. Export live data (excludes ephemeral temp_api_keys by default)
npm run cf:export-d1
# Output: database/exports/d1-data-import.sql (gitignored!)

# 2. Import into remote D1 (choose staging or production)
npx wrangler d1 execute threadline-pos-db-production --remote \
  --config cloudflare/wrangler.toml --env production \
  --file database/exports/d1-data-import.sql

# 3. Optional: if starting a brand-new empty store instead of importing store.db:
npx wrangler d1 execute threadline-pos-db-production --remote \
  --config cloudflare/wrangler.toml --env production \
  --file database/seed/0001_seed_defaults.sql
npx wrangler d1 execute threadline-pos-db-production --remote \
  --config cloudflare/wrangler.toml --env production \
  --file database/seed/0002_seed_sample_products.sql
```

### Important Password Hash Migration Note (`scrypt` → `PBKDF2-SHA256`)

Cloudflare Workers V8 isolates do not provide Node's native `crypto.scrypt`.
- Any **newly created** user or sales representative password in the Worker is hashed with Web Crypto `PBKDF2-SHA256` (`100,000` iterations).
- Any **imported legacy `scrypt` hash** from `./data/store.db` (`salt:hex` format) will **fail closed** on login until reset.
- **Recommended cutover procedure:**
  1. Set a temporary strong `ADMIN_PASSCODE` secret on the Worker (`wrangler secret put ADMIN_PASSCODE`).
  2. Sign in once as `admin` using `ADMIN_PASSCODE`.
  3. Re-save passwords for each staff user (`Users`) and sales representative (`Sales Reps`) so they are rehashed with `PBKDF2-SHA256`.
  4. Remove or rotate `ADMIN_PASSCODE` once verified.

---

## 5. Configure Worker Secrets & Variables

Update non-secret URLs in `cloudflare/wrangler.toml`:
- `APP_URL`: exact frontend origin (e.g., `https://pos.yourdomain.com`)
- `ALLOWED_ORIGINS`: comma-separated allowed browser origins (no trailing slashes, no `*`)
- `TEMP_API_KEY_TTL_MINUTES`: `15` (clamped `1..120`)
- `API_TIMEOUT_MS`: `25000`

Upload secrets via Wrangler (**never** commit secrets to Git):

```bash
# Generate a strong random 64-hex signing secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Upload to production Worker
npx wrangler secret put SESSION_SECRET --config cloudflare/wrangler.toml --env production

# Optional emergency admin bootstrap/override passcode for password resets
npx wrangler secret put ADMIN_PASSCODE --config cloudflare/wrangler.toml --env production
```

---

## 6. Deploy the Cloudflare Worker Backend

### Option A — Cloudflare GitHub Integration (`Root directory: backend`)
`backend/wrangler.jsonc` and `wrangler@^4.177.0` (`backend/package.json`) let Cloudflare Workers Builds deploy the API Worker directly from the `backend/` folder with no `--config` flag:
- **Root directory:** `backend`
- **Build command:** `bun run build` *(runs `tsc --noEmit && tsc -p tsconfig.worker.json --noEmit`)*
- **Deploy command:** `bun run deploy` *(runs local `wrangler deploy` using `backend/wrangler.jsonc`)*

Before the first live deploy:
1. Create your D1 database (`bunx wrangler d1 create threadline-pos-db` from `backend/`) and replace `database_id` in `backend/wrangler.jsonc`.
2. Apply migrations (`bun run db:migrate:remote` from `backend/`).
3. Upload secrets (`bunx wrangler secret put SESSION_SECRET` and optional `ADMIN_PASSCODE` from `backend/`).
4. Set `APP_URL` and `ALLOWED_ORIGINS` in `backend/wrangler.jsonc` to your live frontend origin.
5. *(Optional)* Create `CACHE_KV` and `RATE_LIMIT_KV` namespaces and uncomment the `kv_namespaces` block in `backend/wrangler.jsonc` (both gracefully bypass when unbound).

### Option B — Multi-Environment CLI Deploy (`cloudflare/wrangler.toml`)

```bash
# Local end-to-end test with Wrangler dev
npx wrangler dev --config cloudflare/wrangler.toml

# Deploy to staging
npx wrangler deploy --config cloudflare/wrangler.toml --env staging

# Deploy to production
npx wrangler deploy --config cloudflare/wrangler.toml --env production
```

Verify health:
```bash
curl https://threadline-pos-api.<your-subdomain>.workers.dev/api/health
```

---

## 7. Deploy the Frontend to Cloudflare Pages

1. Push your repository to GitHub (confirm `database/exports/*.sql` and `.env` are ignored by Git).
2. In **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, select the repo.
3. Configure build settings:
   - **Framework preset:** `Vite`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Add environment variable (public, **no secrets**):
   - `VITE_API_BASE_URL` = `https://api.yourdomain.com` (or your Worker `*.workers.dev` URL, **no trailing slash**).
5. `frontend/public/_headers` is copied automatically into `dist/` for security headers. SPA fallback routing is handled natively via `frontend/wrangler.jsonc` (`"not_found_handling": "single-page-application"`) on Cloudflare Workers Static Assets and automatically on Cloudflare Pages — do **not** add a `/* /index.html 200` rule to `_redirects`, which causes Cloudflare error `100324`.

---

## 8. Custom Domains, HTTPS & WAF Rules

1. Attach custom domain `pos.yourdomain.com` to the **Cloudflare Pages** project.
2. Attach custom domain `api.yourdomain.com` to the **Cloudflare Worker** (`Workers → Settings → Domains & Routes`).
3. Ensure `APP_URL` and `ALLOWED_ORIGINS` in `cloudflare/wrangler.toml` match `https://pos.yourdomain.com`, then redeploy the Worker.
4. Set SSL/TLS mode to **Full (strict)** in your Cloudflare Zone.
5. Apply the edge rate-limiting and WAF rule templates documented in `cloudflare/deployment/waf-rate-limit-rules.json` under **Security → WAF**.

---

## 9. Rate-Limit Thresholds Summary

See [`docs/CLOUDFLARE_ARCHITECTURE.md`](./CLOUDFLARE_ARCHITECTURE.md#4-multi-tier-rate-limiting-matrix) for the complete 5-tier matrix (`auth`, `billing`, `inventory`, `reports`, `read`), `Retry-After` headers, temporary blocks, and `rate_limit_violations` audit logging.

---

## 10. GitHub CI/CD Example

Create `.github/workflows/deploy-cloudflare.yml` using GitHub Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`:
1. Run `npm ci`
2. Run `npm run cf:typecheck`, `npm run test:worker`, `npm run build`
3. Run `npx wrangler d1 migrations apply threadline-pos-db-production --remote --config cloudflare/wrangler.toml --env production`
4. Run `npx wrangler deploy --config cloudflare/wrangler.toml --env production`
5. Deploy Pages via Git integration or `npx wrangler pages deploy dist --project-name threadline-pos`

---

## 11. Monitoring, Logs & Scheduled Cleanup

- **Live Worker logs:**
  ```bash
  npx wrangler tail --config cloudflare/wrangler.toml --env production
  ```
- **Observability:** Enabled in `cloudflare/wrangler.toml` (`[observability] enabled = true`). View error rates, CPU time, and D1 query latency in the Cloudflare dashboard.
- **Inspect rate-limit abuse events:**
  ```bash
  npx wrangler d1 execute threadline-pos-db-production --remote \
    --config cloudflare/wrangler.toml --env production \
    --command "SELECT tier, ip_address, path, hit_count, blocked_until, created_at FROM rate_limit_violations ORDER BY id DESC LIMIT 25;"
  ```
- **Daily cron trigger (`0 3 * * *`):** Automatically purges expired/revoked `temp_api_keys` and `rate_limit_violations` older than 30 days.

---

## 12. Backups, Recovery & Rollback

- **D1 Time Travel (Point-in-Time Recovery):**
  ```bash
  npx wrangler d1 time-travel info threadline-pos-db-production --config cloudflare/wrangler.toml --env production
  npx wrangler d1 time-travel restore threadline-pos-db-production --timestamp=<ISO_TIMESTAMP> --config cloudflare/wrangler.toml --env production
  ```
- **Manual SQL export backup:**
  ```bash
  npx wrangler d1 export threadline-pos-db-production --remote --output=backup-$(date +%F).sql --config cloudflare/wrangler.toml --env production
  ```
- **Worker rollback:** Use `npx wrangler rollback --config cloudflare/wrangler.toml --env production` or revert in **Workers → Deployments**.
- **Schema rollback (use cautiously — drops tables/indexes):**
  Execute `database/migrations/rollbacks/0002_cloudflare_enhancements.down.sql` before `0001_initial_schema.down.sql` after taking a backup.
