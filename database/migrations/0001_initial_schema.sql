-- =============================================================================
-- ThreadLine Retail POS — Cloudflare D1 Migration 0001: Initial Schema
-- Preserves all 15 normalized tables, constraints, foreign keys & indexes
-- from the existing SQLite database (data/store.db).
-- =============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  shop_name TEXT NOT NULL,
  shop_address TEXT NOT NULL,
  phone TEXT NOT NULL,
  phone2 TEXT NOT NULL DEFAULT '',
  instagram_id TEXT NOT NULL DEFAULT '',
  whatsapp_number TEXT NOT NULL DEFAULT '',
  website_url TEXT NOT NULL DEFAULT '',
  logo_data_url TEXT NOT NULL DEFAULT '',
  gstin TEXT NOT NULL,
  currency_symbol TEXT NOT NULL,
  tax_rate REAL NOT NULL DEFAULT 0 CHECK (tax_rate >= 0 AND tax_rate <= 50),
  printer_width TEXT NOT NULL DEFAULT '80mm' CHECK (printer_width IN ('80mm', '58mm')),
  receipt_footer TEXT NOT NULL,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 1),
  theme_id TEXT NOT NULL DEFAULT 'navy_retail',
  font_id TEXT NOT NULL DEFAULT 'plus_jakarta_sans',
  printer_config_json TEXT NOT NULL DEFAULT '{}',
  receipt_config_json TEXT NOT NULL DEFAULT '{}',
  page_config_json TEXT NOT NULL DEFAULT '{}',
  shortcuts_json TEXT NOT NULL DEFAULT '[]'
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'sales_rep')),
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  sales_rep_name TEXT NOT NULL DEFAULT '',
  sales_password_hash TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  permissions_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_representatives (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  full_name TEXT NOT NULL,
  rep_name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_code TEXT NOT NULL DEFAULT '',
  barcode TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  size TEXT NOT NULL,
  colour TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  purchase_price REAL NOT NULL CHECK (purchase_price >= 0),
  selling_price REAL NOT NULL CHECK (selling_price >= 0),
  offer_rate REAL DEFAULT NULL CHECK (offer_rate IS NULL OR offer_rate >= 0),
  gst_rate TEXT NOT NULL DEFAULT '5',
  gst_inclusive INTEGER NOT NULL DEFAULT 1 CHECK (gst_inclusive IN (0, 1)),
  available_qty INTEGER NOT NULL DEFAULT 0 CHECK (available_qty >= 0),
  min_stock_level INTEGER NOT NULL DEFAULT 5 CHECK (min_stock_level >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_number TEXT NOT NULL UNIQUE,
  grn_number TEXT NOT NULL DEFAULT '',
  invoice_date TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  supplier_phone TEXT NOT NULL DEFAULT '',
  total_value REAL NOT NULL CHECK (total_value >= 0),
  entered_total_value REAL NOT NULL DEFAULT 0 CHECK (entered_total_value >= 0),
  paid_amount REAL NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  payment_status TEXT NOT NULL CHECK (payment_status IN ('paid', 'pending', 'partial')),
  notes TEXT NOT NULL DEFAULT '',
  authorized_rep_name TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT DEFAULT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  barcode TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost REAL NOT NULL CHECK (unit_cost >= 0),
  selling_rate REAL NOT NULL DEFAULT 0 CHECK (selling_rate >= 0),
  gst_rate TEXT NOT NULL DEFAULT '0',
  line_total REAL NOT NULL CHECK (line_total >= 0)
);

CREATE TABLE IF NOT EXISTS bills (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_number TEXT NOT NULL UNIQUE,
  bill_date TEXT NOT NULL,
  bill_timestamp TEXT NOT NULL,
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_address TEXT NOT NULL DEFAULT '',
  subtotal REAL NOT NULL CHECK (subtotal >= 0),
  tax_amount REAL NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  discount_amount REAL NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  total_amount REAL NOT NULL CHECK (total_amount >= 0),
  returned_amount REAL NOT NULL DEFAULT 0 CHECK (returned_amount >= 0),
  payment_mode TEXT NOT NULL CHECK (payment_mode IN ('Cash', 'UPI', 'Card')),
  sales_rep_id INTEGER NOT NULL,
  sales_rep_name TEXT NOT NULL,
  idempotency_key TEXT DEFAULT NULL,
  created_by TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS bill_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_id INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  barcode TEXT NOT NULL,
  product_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  gst_rate TEXT NOT NULL DEFAULT '5',
  size TEXT NOT NULL DEFAULT '',
  colour TEXT NOT NULL DEFAULT '',
  rate REAL NOT NULL CHECK (rate >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  returned_qty INTEGER NOT NULL DEFAULT 0 CHECK (returned_qty >= 0),
  amount REAL NOT NULL CHECK (amount >= 0)
);

CREATE TABLE IF NOT EXISTS returns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  return_bill_number TEXT NOT NULL UNIQUE,
  return_date TEXT NOT NULL,
  return_timestamp TEXT NOT NULL,
  return_type TEXT NOT NULL CHECK (return_type IN ('product_return', 'cash_refund')),
  adjust_original_bill INTEGER NOT NULL DEFAULT 1 CHECK (adjust_original_bill IN (0, 1)),
  original_bill_id INTEGER REFERENCES bills(id) ON DELETE SET NULL,
  original_bill_number TEXT NOT NULL DEFAULT '',
  customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
  customer_phone TEXT NOT NULL DEFAULT '',
  customer_address TEXT NOT NULL DEFAULT '',
  total_return_amount REAL NOT NULL CHECK (total_return_amount >= 0),
  refund_mode TEXT NOT NULL CHECK (refund_mode IN ('Cash', 'UPI', 'Card')),
  reason TEXT NOT NULL DEFAULT '',
  sales_rep_id INTEGER NOT NULL DEFAULT 0,
  sales_rep_name TEXT NOT NULL DEFAULT '',
  idempotency_key TEXT DEFAULT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS return_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  return_id INTEGER NOT NULL REFERENCES returns(id) ON DELETE CASCADE,
  original_bill_id INTEGER NOT NULL REFERENCES bills(id) ON DELETE CASCADE,
  original_bill_number TEXT NOT NULL,
  original_bill_item_id INTEGER NOT NULL REFERENCES bill_items(id) ON DELETE CASCADE,
  product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_code TEXT NOT NULL DEFAULT '',
  barcode TEXT NOT NULL,
  product_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL DEFAULT '',
  colour TEXT NOT NULL DEFAULT '',
  rate REAL NOT NULL CHECK (rate >= 0),
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  amount REAL NOT NULL CHECK (amount >= 0)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  actor_id INTEGER,
  actor_name TEXT NOT NULL,
  details_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_accounts (
  date TEXT PRIMARY KEY,
  opening_balance REAL NOT NULL DEFAULT 0 CHECK (opening_balance >= 0),
  expenses REAL NOT NULL DEFAULT 0 CHECK (expenses >= 0),
  denoms_json TEXT NOT NULL DEFAULT '{}',
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS temp_api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  username TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'manager', 'sales_rep')),
  expires_at TEXT NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0 CHECK (revoked IN (0, 1)),
  created_at TEXT NOT NULL,
  last_used_at TEXT DEFAULT NULL
);

-- Core B-tree & unique idempotency indexes
CREATE INDEX IF NOT EXISTS idx_users_role_active ON users(role, is_active);
CREATE INDEX IF NOT EXISTS idx_sales_reps_active ON sales_representatives(is_active);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS idx_products_code ON products(product_code);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_qty ON products(available_qty);
CREATE INDEX IF NOT EXISTS idx_bills_date ON bills(bill_date);
CREATE INDEX IF NOT EXISTS idx_bills_customer_id ON bills(customer_id);
CREATE INDEX IF NOT EXISTS idx_bills_payment_mode ON bills(payment_mode);
CREATE UNIQUE INDEX IF NOT EXISTS idx_bills_idempotency ON bills(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bill_items_bill_id ON bill_items(bill_id);
CREATE INDEX IF NOT EXISTS idx_bill_items_product_id ON bill_items(product_id);
CREATE INDEX IF NOT EXISTS idx_returns_date ON returns(return_date);
CREATE INDEX IF NOT EXISTS idx_returns_original_bill ON returns(original_bill_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_returns_idempotency ON returns(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_return_items_return_id ON return_items(return_id);
CREATE INDEX IF NOT EXISTS idx_return_items_bill_item_id ON return_items(original_bill_item_id);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(payment_status);
CREATE INDEX IF NOT EXISTS idx_invoices_grn ON invoices(grn_number);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invoices_idempotency ON invoices(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON invoice_items(invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_items_product_id ON invoice_items(product_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_temp_api_keys_user ON temp_api_keys(user_id, revoked);
CREATE INDEX IF NOT EXISTS idx_temp_api_keys_expires ON temp_api_keys(expires_at);
