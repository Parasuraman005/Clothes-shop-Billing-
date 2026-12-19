-- =============================================================================
-- ThreadLine Retail POS — Cloudflare D1 Default Seed (Idempotent)
-- Safe to run repeatedly; does not overwrite existing settings or categories.
-- =============================================================================

INSERT OR IGNORE INTO settings (
  id, shop_name, shop_address, phone, gstin, currency_symbol, tax_rate, printer_width, receipt_footer, low_stock_threshold
) VALUES (
  1,
  'ThreadLine Apparel Studio',
  '42 Cathedral Commercial Arcade, Anna Salai, Chennai - 600002',
  '+91 44 2815 4920',
  '33AABCT4829L1Z5',
  '₹',
  5,
  '80mm',
  'Thank you for shopping with us! Exchange within 7 days with original tags & bill.',
  5
);

INSERT OR IGNORE INTO categories (name, description, created_at) VALUES
  ('Shirts', 'Formal, casual, oxford, and linen shirts', CURRENT_TIMESTAMP),
  ('T-Shirts', 'Crewneck, polo, and graphic tees', CURRENT_TIMESTAMP),
  ('Trousers & Denim', 'Chinos, tailored trousers, and denim jeans', CURRENT_TIMESTAMP),
  ('Outerwear', 'Blazers, jackets, and overcoats', CURRENT_TIMESTAMP),
  ('Knitwear', 'Sweaters, cardigans, and hoodies', CURRENT_TIMESTAMP),
  ('Dresses', 'Midi, casual, and occasion dresses', CURRENT_TIMESTAMP),
  ('Ethnic Wear', 'Kurtas, festivewear, and traditional apparel', CURRENT_TIMESTAMP),
  ('Accessories', 'Stoles, belts, ties, and store accessories', CURRENT_TIMESTAMP);
