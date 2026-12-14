import type Database from 'better-sqlite3';

export function seedDefaultSettings(db: Database.Database): void {
  const existingSettings = db.prepare('SELECT id FROM settings WHERE id = 1').get();
  if (!existingSettings) {
    db.prepare(`
      INSERT INTO settings (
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
      )
    `).run();
  }
}

export function seedSampleInventory(db: Database.Database, now: string): void {
  const existingProducts = db.prepare('SELECT COUNT(*) AS cnt FROM products').get() as { cnt: number };
  if (existingProducts.cnt > 0) return;

  const starterProducts = [
    ['890100100101', 'Classic Oxford Button-Down Shirt', 'Shirts', 'L', 'Ivory White', 'ThreadLine Studio', 780, 1499, 28, 6],
    ['890100100102', 'Linen Mandarin Collar Shirt', 'Shirts', 'M', 'Sandstone Beige', 'ThreadLine Studio', 920, 1799, 18, 5],
    ['890100100103', 'Selvedge Slim Tapered Denim', 'Trousers & Denim', '32', 'Raw Indigo', 'DenimCraft', 1350, 2699, 22, 5],
    ['890100100104', 'Tailored Wool Blend Blazer', 'Outerwear', '40', 'Charcoal Slate', 'Savile Loom', 2900, 5499, 9, 3],
    ['890100100105', 'Pleated Chino Trouser', 'Trousers & Denim', '34', 'Olive Khaki', 'ThreadLine Studio', 950, 1899, 24, 6],
    ['890100100106', 'Combed Cotton Crewneck Tee', 'T-Shirts', 'M', 'Midnight Navy', 'Basics Co.', 320, 699, 45, 10],
    ['890100100107', 'Fine Merino Knit Cardigan', 'Knitwear', 'L', 'Oatmeal', 'Savile Loom', 1650, 3299, 4, 5],
    ['890100100108', 'Silk Blend Festive Kurta', 'Ethnic Wear', 'L', 'Deep Maroon', 'Vastra Heritage', 1450, 2899, 15, 4],
    ['890100100109', 'A-Line Poplin Midi Dress', 'Dresses', 'S', 'Sage Green', 'Atelier Femme', 1200, 2499, 14, 4],
    ['890100100110', 'Structured Trench Overcoat', 'Outerwear', 'M', 'Camel Tan', 'Savile Loom', 3400, 6499, 6, 3],
    ['890100100111', 'Heavyweight Fleece Hoodie', 'Knitwear', 'XL', 'Obsidian Black', 'Basics Co.', 890, 1799, 3, 5],
    ['890100100112', 'Handloom Cotton Stole', 'Accessories', 'Free Size', 'Muted Terracotta', 'Vastra Heritage', 410, 899, 30, 6],
  ] as const;

  const stmt = db.prepare(`
    INSERT INTO products (
      barcode, name, category, size, colour, brand, purchase_price, selling_price, available_qty, min_stock_level, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const p of starterProducts) {
    stmt.run(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], now, now);
  }
}
