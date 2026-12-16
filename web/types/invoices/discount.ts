export type InvoiceDiscountStatus =
  | "pending"
  | "applied"
  | "rejected"
  | "removed";

interface Person {
  id: string;
  name: string;
}

/** A discount given on an invoice after the sale. */
export interface InvoiceDiscount {
  id: string;
  invoiceId: string;
  status: InvoiceDiscountStatus;
  type: "amount" | "percent";
  value: number | string;
  amount: number | string;
  reason: string;
  createdAt: string;
  requestedBy?: Person;
  reviewedBy?: Person | null;
  rejectionReason: string | null;
  removedBy?: Person | null;
  removalReason: string | null;
}

export interface AddDiscountInput {
  invoiceId: string;
  type: "amount" | "percent";
  value: number;
  reason: string;
}

export interface PendingDiscount extends InvoiceDiscount {
  requestedBy: Person;
  invoice: {
    id: string;
    numberLabel: string;
    total: number | string;
    paidAmount: number | string;
    customer: Person | null;
    sale: { store: Person };
  };
}
