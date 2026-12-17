import type Database from 'better-sqlite3';

function getCols(db: Database.Database, table: string): Set<string> {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return new Set(cols.map((c) => c.name));
}

export function runMigrations(db: Database.Database): void {
  // Users table migrations
  const userCols = getCols(db, 'users');
  if (!userCols.has('sales_rep_name')) {
    db.exec(`ALTER TABLE users ADD COLUMN sales_rep_name TEXT NOT NULL DEFAULT ''`);
  }
  if (!userCols.has('sales_password_hash')) {
    db.exec(`ALTER TABLE users ADD COLUMN sales_password_hash TEXT NOT NULL DEFAULT ''`);
  }

  // Products table migrations
  const prodCols = getCols(db, 'products');
  if (!prodCols.has('product_code')) {
    db.exec(`ALTER TABLE products ADD COLUMN product_code TEXT NOT NULL DEFAULT ''`);
  }
  if (!prodCols.has('offer_rate')) {
    db.exec(`ALTER TABLE products ADD COLUMN offer_rate REAL DEFAULT NULL`);
  }
  if (!prodCols.has('gst_rate')) {
    db.exec(`ALTER TABLE products ADD COLUMN gst_rate TEXT NOT NULL DEFAULT '5'`);
  }
  if (!prodCols.has('gst_inclusive')) {
    db.exec(`ALTER TABLE products ADD COLUMN gst_inclusive INTEGER NOT NULL DEFAULT 1`);
  }
  // Backfill product_code for existing rows safely
  db.exec(`
    UPDATE products
    SET product_code = 'PRD-' || printf('%03d', id)
    WHERE product_code = '' OR product_code IS NULL
  `);

  // Invoices table migrations
  const invCols = getCols(db, 'invoices');
  if (!invCols.has('grn_number')) {
    db.exec(`ALTER TABLE invoices ADD COLUMN grn_number TEXT NOT NULL DEFAULT ''`);
  }
  if (!invCols.has('entered_total_value')) {
    db.exec(`ALTER TABLE invoices ADD COLUMN entered_total_value REAL NOT NULL DEFAULT 0`);
  }
  if (!invCols.has('authorized_rep_name')) {
    db.exec(`ALTER TABLE invoices ADD COLUMN authorized_rep_name TEXT NOT NULL DEFAULT ''`);
  }
  db.exec(`
    UPDATE invoices
    SET grn_number = 'GRN-' || printf('%04d', id)
    WHERE grn_number = '' OR grn_number IS NULL
  `);
  db.exec(`
    UPDATE invoices
    SET entered_total_value = total_value
    WHERE entered_total_value = 0 AND total_value > 0
  `);

  // Invoice items table migrations
  const invItemCols = getCols(db, 'invoice_items');
  if (!invItemCols.has('selling_rate')) {
    db.exec(`ALTER TABLE invoice_items ADD COLUMN selling_rate REAL NOT NULL DEFAULT 0`);
  }
  if (!invItemCols.has('gst_rate')) {
    db.exec(`ALTER TABLE invoice_items ADD COLUMN gst_rate TEXT NOT NULL DEFAULT '0'`);
  }

  // Bills & bill_items table migrations
  const billCols = getCols(db, 'bills');
  if (!billCols.has('customer_id')) {
    db.exec(`ALTER TABLE bills ADD COLUMN customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL`);
  }
  if (!billCols.has('returned_amount')) {
    db.exec(`ALTER TABLE bills ADD COLUMN returned_amount REAL NOT NULL DEFAULT 0`);
  }

  const billItemCols = getCols(db, 'bill_items');
  if (!billItemCols.has('category')) {
    db.exec(`ALTER TABLE bill_items ADD COLUMN category TEXT NOT NULL DEFAULT ''`);
  }
  if (!billItemCols.has('gst_rate')) {
    db.exec(`ALTER TABLE bill_items ADD COLUMN gst_rate TEXT NOT NULL DEFAULT '5'`);
  }
  if (!billItemCols.has('returned_qty')) {
    db.exec(`ALTER TABLE bill_items ADD COLUMN returned_qty INTEGER NOT NULL DEFAULT 0`);
  }
  db.exec(`
    UPDATE bill_items
    SET
      category = COALESCE((SELECT p.category FROM products p WHERE p.id = bill_items.product_id), category),
      gst_rate = COALESCE((SELECT p.gst_rate FROM products p WHERE p.id = bill_items.product_id), gst_rate)
    WHERE product_id IS NOT NULL AND (category = '' OR category IS NULL)
  `);

  // Settings table migrations
  const settingsCols = getCols(db, 'settings');
  const settingsAlterations: Array<[string, string]> = [
    ['phone2', `TEXT NOT NULL DEFAULT ''`],
    ['instagram_id', `TEXT NOT NULL DEFAULT ''`],
    ['whatsapp_number', `TEXT NOT NULL DEFAULT ''`],
    ['website_url', `TEXT NOT NULL DEFAULT ''`],
    ['logo_data_url', `TEXT NOT NULL DEFAULT ''`],
    ['theme_id', `TEXT NOT NULL DEFAULT 'navy_retail'`],
    ['font_id', `TEXT NOT NULL DEFAULT 'plus_jakarta_sans'`],
    ['printer_config_json', `TEXT NOT NULL DEFAULT '{}'`],
    ['receipt_config_json', `TEXT NOT NULL DEFAULT '{}'`],
    ['page_config_json', `TEXT NOT NULL DEFAULT '{}'`],
    ['shortcuts_json', `TEXT NOT NULL DEFAULT '[]'`],
  ];
  for (const [col, def] of settingsAlterations) {
    if (!settingsCols.has(col)) {
      db.exec(`ALTER TABLE settings ADD COLUMN ${col} ${def}`);
    }
  }

  // Backfill default & existing product categories into categories table
  const now = new Date().toISOString();
  const defaultCats: Array<[string, string]> = [
    ['Shirts', 'Formal, casual, oxford, and linen shirts'],
    ['T-Shirts', 'Crewneck, polo, and graphic tees'],
    ['Trousers & Denim', 'Chinos, tailored trousers, and denim jeans'],
    ['Outerwear', 'Blazers, jackets, and overcoats'],
    ['Knitwear', 'Sweaters, cardigans, and hoodies'],
    ['Dresses', 'Midi, casual, and occasion dresses'],
    ['Ethnic Wear', 'Kurtas, festivewear, and traditional apparel'],
    ['Accessories', 'Stoles, belts, ties, and store accessories'],
  ];
  const insertCat = db.prepare(
    `INSERT OR IGNORE INTO categories (name, description, created_at) VALUES (?, ?, ?)`
  );
  for (const [name, desc] of defaultCats) {
    insertCat.run(name, desc, now);
  }
  const existingProductCats = db
    .prepare(`SELECT DISTINCT category FROM products WHERE TRIM(category) != ''`)
    .all() as Array<{ category: string }>;
  for (const row of existingProductCats) {
    insertCat.run(row.category.trim(), '', now);
  }

  // Backfill any historical billed customers into customers table if customers table is empty
  const custCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM customers`).get() as { cnt: number }).cnt;
  if (custCount === 0) {
    const billCustomers = db
      .prepare(`
        SELECT DISTINCT customer_name, customer_phone, customer_address
        FROM bills
        WHERE TRIM(customer_name) != '' AND LOWER(TRIM(customer_name)) != 'walk-in customer'
        ORDER BY id ASC
      `)
      .all() as Array<{ customer_name: string; customer_phone: string; customer_address: string }>;

    const insertCust = db.prepare(`
      INSERT INTO customers (customer_code, name, phone, address, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    let idx = 1;
    for (const bc of billCustomers) {
      insertCust.run(
        `CUST-${String(idx).padStart(3, '0')}`,
        bc.customer_name.trim(),
        (bc.customer_phone || '').trim(),
        (bc.customer_address || '').trim(),
        now,
        now
      );
      idx += 1;
    }
  }

  // Idempotency keys for duplicate transaction protection on existing DBs
  if (!billCols.has('idempotency_key')) {
    db.exec(`ALTER TABLE bills ADD COLUMN idempotency_key TEXT DEFAULT NULL`);
  }
  if (!invCols.has('idempotency_key')) {
    db.exec(`ALTER TABLE invoices ADD COLUMN idempotency_key TEXT DEFAULT NULL`);
  }

  // Performance B-tree indexes across hot query paths and foreign keys
  db.exec(`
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
  `);
}
