-- Rollback for 0002_cloudflare_enhancements.sql (run manually only if needed)
DROP INDEX IF EXISTS idx_temp_api_keys_hash_active;
DROP INDEX IF EXISTS idx_bill_items_barcode_bill;
DROP INDEX IF EXISTS idx_products_category_qty;
DROP INDEX IF EXISTS idx_invoices_date_status;
DROP INDEX IF EXISTS idx_returns_date_type;
DROP INDEX IF EXISTS idx_returns_date_mode;
DROP INDEX IF EXISTS idx_bills_date_rep;
DROP INDEX IF EXISTS idx_bills_date_payment;
DROP INDEX IF EXISTS idx_rate_limit_violations_ip_tier;
DROP INDEX IF EXISTS idx_rate_limit_violations_created;
DROP TABLE IF EXISTS rate_limit_violations;
