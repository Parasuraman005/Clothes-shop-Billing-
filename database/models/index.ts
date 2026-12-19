export interface SettingsRow {
  id: number;
  shop_name: string;
  shop_address: string;
  phone: string;
  phone2: string;
  instagram_id: string;
  whatsapp_number: string;
  website_url: string;
  logo_data_url: string;
  gstin: string;
  currency_symbol: string;
  tax_rate: number;
  printer_width: '80mm' | '58mm';
  receipt_footer: string;
  low_stock_threshold: number;
  theme_id: string;
  font_id: string;
  printer_config_json: string;
  receipt_config_json: string;
  page_config_json: string;
  shortcuts_json: string;
}

export interface UserRow {
  id: number;
  full_name: string;
  username: string;
  password_hash: string;
  role: 'admin' | 'manager' | 'sales_rep';
  phone: string;
  email: string;
  sales_rep_name: string;
  sales_password_hash: string;
  is_active: number;
  permissions_json: string;
  created_at: string;
  updated_at: string;
}

export interface SalesRepresentativeRow {
  id: number;
  full_name: string;
  rep_name: string;
  password_hash: string;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerRow {
  id: number;
  customer_code: string;
  name: string;
  phone: string;
  address: string;
  created_at: string;
  updated_at: string;
}

export interface CategoryRow {
  id: number;
  name: string;
  description: string;
  created_at: string;
}

export interface ProductRow {
  id: number;
  product_code: string;
  barcode: string;
  name: string;
  category: string;
  size: string;
  colour: string;
  brand: string;
  purchase_price: number;
  selling_price: number;
  offer_rate: number | null;
  gst_rate: string;
  gst_inclusive: number;
  available_qty: number;
  min_stock_level: number;
  created_at: string;
  updated_at: string;
}

export interface InvoiceRow {
  id: number;
  invoice_number: string;
  grn_number: string;
  invoice_date: string;
  supplier_name: string;
  supplier_phone: string;
  total_value: number;
  entered_total_value: number;
  paid_amount: number;
  payment_status: 'paid' | 'pending' | 'partial';
  notes: string;
  authorized_rep_name: string;
  idempotency_key: string | null;
  created_by: string;
  created_at: string;
}

export interface InvoiceItemRow {
  id: number;
  invoice_id: number;
  product_id: number | null;
  barcode: string;
  product_name: string;
  quantity: number;
  unit_cost: number;
  selling_rate: number;
  gst_rate: string;
  line_total: number;
}

export interface BillRow {
  id: number;
  bill_number: string;
  bill_date: string;
  bill_timestamp: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  returned_amount: number;
  payment_mode: 'Cash' | 'UPI' | 'Card';
  sales_rep_id: number;
  sales_rep_name: string;
  idempotency_key: string | null;
  created_by: string;
}

export interface BillItemRow {
  id: number;
  bill_id: number;
  product_id: number | null;
  barcode: string;
  product_name: string;
  category: string;
  gst_rate: string;
  size: string;
  colour: string;
  rate: number;
  quantity: number;
  returned_qty: number;
  amount: number;
}

export interface ReturnRow {
  id: number;
  return_bill_number: string;
  return_date: string;
  return_timestamp: string;
  return_type: 'product_return' | 'cash_refund';
  adjust_original_bill: number;
  original_bill_id: number | null;
  original_bill_number: string;
  customer_id: number | null;
  customer_name: string;
  customer_phone: string;
  customer_address: string;
  total_return_amount: number;
  refund_mode: 'Cash' | 'UPI' | 'Card';
  reason: string;
  sales_rep_id: number;
  sales_rep_name: string;
  idempotency_key: string | null;
  created_by: string;
  created_at: string;
}

export interface ReturnItemRow {
  id: number;
  return_id: number;
  original_bill_id: number;
  original_bill_number: string;
  original_bill_item_id: number;
  product_id: number | null;
  product_code: string;
  barcode: string;
  product_name: string;
  category: string;
  size: string;
  colour: string;
  rate: number;
  quantity: number;
  amount: number;
}

export interface DailyAccountRow {
  date: string;
  opening_balance: number;
  expenses: number;
  denoms_json: string;
  updated_by: string;
  updated_at: string;
}

export interface AuditLogRow {
  id: number;
  action: string;
  entity_type: string;
  entity_id: string;
  actor_id: number | null;
  actor_name: string;
  details_json: string;
  created_at: string;
}

export interface TempApiKeyRow {
  id: number;
  key_hash: string;
  user_id: number;
  username: string;
  role: 'admin' | 'manager' | 'sales_rep';
  expires_at: string;
  revoked: number;
  created_at: string;
  last_used_at: string | null;
}
