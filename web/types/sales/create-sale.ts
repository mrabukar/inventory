import type { Discount } from "@/lib/sale-discount";

export interface CreateSaleItemInput {
  productId: string;
  quantitySold: number;
  discount?: Discount;
}

export interface CreateSaleInput {
  /** A discount on the whole sale, after any on its items. */
  saleDiscount?: Discount;
  items: CreateSaleItemInput[];
  saleDate: string;
  customerId?: string;
  locationId?: string;
  /** Billing orgs only. Portion of the sale paid at recording time (0 = credit). */
  paidAmount?: number;
  note?: string;
}

export interface CorrectSaleItemInput {
  saleItemId: string;
  correctedQuantity: number;
}

export interface CorrectSaleInput {
  items: CorrectSaleItemInput[];
  reason: string;
}
