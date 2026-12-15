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
    ['PRD-001', '890100100101', 'Classic Oxford Button-Down Shirt', 'Shirts', 'L', 'Ivory White', 'ThreadLine Studio', 780, 1499, null, '5', 1, 28, 6],
    ['PRD-002', '890100100102', 'Linen Mandarin Collar Shirt', 'Shirts', 'M', 'Sandstone Beige', 'ThreadLine Studio', 920, 1799, null, '12', 1, 18, 5],
    ['PRD-003', '890100100103', 'Selvedge Slim Tapered Denim', 'Trousers & Denim', '32', 'Raw Indigo', 'DenimCraft', 1350, 2699, 2499, '12', 1, 22, 5],
    ['PRD-004', '890100100104', 'Tailored Wool Blend Blazer', 'Outerwear', '40', 'Charcoal Slate', 'Savile Loom', 2900, 5499, null, '12', 1, 9, 3],
    ['PRD-005', '890100100105', 'Pleated Chino Trouser', 'Trousers & Denim', '34', 'Olive Khaki', 'ThreadLine Studio', 950, 1899, null, '12', 1, 24, 6],
    ['PRD-006', '890100100106', 'Combed Cotton Crewneck Tee', 'T-Shirts', 'M', 'Midnight Navy', 'Basics Co.', 320, 699, null, '5', 1, 45, 10],
    ['PRD-007', '890100100107', 'Fine Merino Knit Cardigan', 'Knitwear', 'L', 'Oatmeal', 'Savile Loom', 1650, 3299, null, '12', 1, 4, 5],
    ['PRD-008', '890100100108', 'Silk Blend Festive Kurta', 'Ethnic Wear', 'L', 'Deep Maroon', 'Vastra Heritage', 1450, 2899, 2599, '5', 1, 15, 4],
    ['PRD-009', '890100100109', 'A-Line Poplin Midi Dress', 'Dresses', 'S', 'Sage Green', 'Atelier Femme', 1200, 2499, null, '12', 1, 14, 4],
    ['PRD-010', '890100100110', 'Structured Trench Overcoat', 'Outerwear', 'M', 'Camel Tan', 'Savile Loom', 3400, 6499, null, '12', 1, 6, 3],
    ['PRD-011', '890100100111', 'Heavyweight Fleece Hoodie', 'Knitwear', 'XL', 'Obsidian Black', 'Basics Co.', 890, 1799, null, '12', 1, 3, 5],
    ['PRD-012', '890100100112', 'Handloom Cotton Stole', 'Accessories', 'Free Size', 'Muted Terracotta', 'Vastra Heritage', 410, 899, null, '5', 1, 30, 6],
  ] as const;

  const stmt = db.prepare(`
    INSERT INTO products (
      product_code, barcode, name, category, size, colour, brand, purchase_price, selling_price,
      offer_rate, gst_rate, gst_inclusive, available_qty, min_stock_level, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const p of starterProducts) {
    stmt.run(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10], p[11], p[12], p[13], now, now);
  }
}
