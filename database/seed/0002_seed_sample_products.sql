-- =============================================================================
-- ThreadLine Retail POS — Optional Starter Garment Catalog Seed (Idempotent)
-- Only import if starting a brand-new empty store database.
-- =============================================================================

INSERT OR IGNORE INTO products (
  product_code, barcode, name, category, size, colour, brand, purchase_price, selling_price,
  offer_rate, gst_rate, gst_inclusive, available_qty, min_stock_level, created_at, updated_at
) VALUES
  ('PRD-001', '890100100101', 'Classic Oxford Button-Down Shirt', 'Shirts', 'L', 'Ivory White', 'ThreadLine Studio', 780, 1499, NULL, '5', 1, 28, 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-002', '890100100102', 'Linen Mandarin Collar Shirt', 'Shirts', 'M', 'Sandstone Beige', 'ThreadLine Studio', 920, 1799, NULL, '12', 1, 18, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-003', '890100100103', 'Selvedge Slim Tapered Denim', 'Trousers & Denim', '32', 'Raw Indigo', 'DenimCraft', 1350, 2699, 2499, '12', 1, 22, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-004', '890100100104', 'Tailored Wool Blend Blazer', 'Outerwear', '40', 'Charcoal Slate', 'Savile Loom', 2900, 5499, NULL, '12', 1, 9, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-005', '890100100105', 'Pleated Chino Trouser', 'Trousers & Denim', '34', 'Olive Khaki', 'ThreadLine Studio', 950, 1899, NULL, '12', 1, 24, 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-006', '890100100106', 'Combed Cotton Crewneck Tee', 'T-Shirts', 'M', 'Midnight Navy', 'Basics Co.', 320, 699, NULL, '5', 1, 45, 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-007', '890100100107', 'Fine Merino Knit Cardigan', 'Knitwear', 'L', 'Oatmeal', 'Savile Loom', 1650, 3299, NULL, '12', 1, 4, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-008', '890100100108', 'Silk Blend Festive Kurta', 'Ethnic Wear', 'L', 'Deep Maroon', 'Vastra Heritage', 1450, 2899, 2599, '5', 1, 15, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-009', '890100100109', 'A-Line Poplin Midi Dress', 'Dresses', 'S', 'Sage Green', 'Atelier Femme', 1200, 2499, NULL, '12', 1, 14, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-010', '890100100110', 'Structured Trench Overcoat', 'Outerwear', 'M', 'Camel Tan', 'Savile Loom', 3400, 6499, NULL, '12', 1, 6, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-011', '890100100111', 'Heavyweight Fleece Hoodie', 'Knitwear', 'XL', 'Obsidian Black', 'Basics Co.', 890, 1799, NULL, '12', 1, 3, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('PRD-012', '890100100112', 'Handloom Cotton Stole', 'Accessories', 'Free Size', 'Muted Terracotta', 'Vastra Heritage', 410, 899, NULL, '5', 1, 30, 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);
