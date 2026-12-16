import { apiFetch } from "@/service/client";
import type {
  AddDiscountInput,
  InvoiceDiscount,
  PendingDiscount,
} from "@/types/invoices/discount";

const path = (id: string) => `/api/invoices/discounts/${id}`;

export function addDiscount({
  invoiceId,
  ...input
}: AddDiscountInput): Promise<InvoiceDiscount> {
  return apiFetch<InvoiceDiscount>(`/api/invoices/${invoiceId}/discounts`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function approveDiscount(id: string): Promise<InvoiceDiscount> {
  return apiFetch<InvoiceDiscount>(`${path(id)}/approve`, { method: "PATCH" });
}

export function rejectDiscount(
  id: string,
  reason: string,
): Promise<InvoiceDiscount> {
  return apiFetch<InvoiceDiscount>(`${path(id)}/reject`, {
    method: "PATCH",
    body: JSON.stringify({ reason }),
  });
}

export function removeDiscount(
  id: string,
  reason: string,
): Promise<InvoiceDiscount> {
  return apiFetch<InvoiceDiscount>(`${path(id)}/remove`, {
    method: "PATCH",
    body: JSON.stringify({ reason }),
  });
}

export function listPendingDiscounts(
  storeId?: string,
): Promise<PendingDiscount[]> {
  const query = storeId ? `?storeId=${encodeURIComponent(storeId)}` : "";
  return apiFetch<PendingDiscount[]>(
    `/api/invoices/discounts/pending${query}`,
  );
}
