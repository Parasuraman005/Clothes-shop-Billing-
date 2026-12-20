import type {
  GstRateOption,
  InvoiceItem,
  InvoicePaymentStatus,
  Product,
  ProductCategory,
  SupplierInvoice,
} from '../../shared/types.ts';

export type {
  GstRateOption,
  InvoiceItem,
  InvoicePaymentStatus,
  Product,
  ProductCategory,
  SupplierInvoice,
};

export interface ProductPayloadModel {
  productCode?: string;
  barcode: string;
  name: string;
  category: string;
  size: string;
  colour: string;
  brand?: string;
  purchasePrice: number;
  sellingPrice: number;
  offerRate?: number | null;
  gstRate?: GstRateOption;
  gstInclusive?: boolean;
  availableQty?: number;
  minStockLevel?: number;
}
