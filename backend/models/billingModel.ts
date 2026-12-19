import type {
  Bill,
  BillItem,
  Customer,
  PaymentMode,
  ReturnBill,
  ReturnEligibleBillItem,
  ReturnItem,
  ReturnType,
} from '../../shared/types.ts';

export type {
  Bill,
  BillItem,
  Customer,
  PaymentMode,
  ReturnBill,
  ReturnEligibleBillItem,
  ReturnItem,
  ReturnType,
};

export interface CreateBillItemPayload {
  productId: number;
  quantity: number;
  rate?: number;
}

export interface CreateBillPayload {
  customerId?: number | null;
  customerName: string;
  customerPhone?: string;
  customerAddress?: string;
  discountAmount?: number;
  paymentMode: PaymentMode;
  salesRepId: number;
  salesRepPassword: string;
  items: CreateBillItemPayload[];
}

export interface CreateReturnPayload {
  returnType: ReturnType;
  adjustOriginalBill?: boolean;
  originalBillId?: number | null;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  refundMode: PaymentMode;
  reason?: string;
  cashRefundAmount?: number;
  salesRepId: number;
  salesRepPassword: string;
  items?: Array<{
    originalBillItemId: number;
    quantity: number;
  }>;
}
