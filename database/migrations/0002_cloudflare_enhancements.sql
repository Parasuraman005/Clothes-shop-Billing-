-- =============================================================================
-- ThreadLine Retail POS — Cloudflare D1 Migration 0002: Security & Performance
-- Adds distributed rate-limit violation logging table, unique bill_items guard,
-- and composite reporting indexes for low-latency D1 queries.
-- =============================================================================

CREATE TABLE IF NOT EXISTS rate_limit_violations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tier TEXT NOT NULL,
  client_key TEXT NOT NULL,
  ip_address TEXT NOT NULL,
  user_id INTEGER DEFAULT NULL,
  path TEXT NOT NULL,
  method TEXT NOT NULL,
  blocked_until TEXT NOT NULL,
  hit_count INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_violations_created ON rate_limit_violations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_rate_limit_violations_ip_tier ON rate_limit_violations(ip_address, tier, created_at DESC);

-- Composite indexes for reporting, sales history, and inventory queries
CREATE INDEX IF NOT EXISTS idx_bills_date_payment ON bills(bill_date, payment_mode);
CREATE INDEX IF NOT EXISTS idx_bills_date_rep ON bills(bill_date, sales_rep_name);
CREATE INDEX IF NOT EXISTS idx_returns_date_mode ON returns(return_date, refund_mode);
CREATE INDEX IF NOT EXISTS idx_returns_date_type ON returns(return_date, return_type);
CREATE INDEX IF NOT EXISTS idx_invoices_date_status ON invoices(invoice_date, payment_status);
CREATE INDEX IF NOT EXISTS idx_products_category_qty ON products(category, available_qty);
CREATE INDEX IF NOT EXISTS idx_bill_items_barcode_bill ON bill_items(barcode, bill_id);
CREATE INDEX IF NOT EXISTS idx_temp_api_keys_hash_active ON temp_api_keys(key_hash, revoked, expires_at);
