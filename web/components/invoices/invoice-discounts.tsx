"use client";

import { useState } from "react";
import { Percent } from "lucide-react";

import { AddDiscountDialog } from "@/components/invoices/add-discount-dialog";
import { ReasonDialog } from "@/components/invoices/reason-dialog";
import { Button } from "@/components/ui/button";
import { useAddDiscount, useRemoveDiscount } from "@/hooks/invoices/use-discounts";
import { formatDisplayDate } from "@/lib/filters/dates";
import { toNumber } from "@/lib/reports/format";
import { fmt } from "@/lib/utils";
import { useAppStore } from "@/store/app";
import type { InvoiceDiscount } from "@/types/invoices/discount";
import type { Invoice } from "@/types/invoices/invoice";

const STATUS_LABEL: Record<InvoiceDiscount["status"], string> = {
  pending: "Waiting for approval",
  applied: "Applied",
  rejected: "Rejected",
  removed: "Removed",
};

/** Giving, listing and taking back an invoice's later discounts. Not printed. */
export function InvoiceDiscounts({ invoice }: { invoice: Invoice }) {
  const user = useAppStore((s) => s.user);
  const addToast = useAppStore((s) => s.addToast);
  const addErrorToast = useAppStore((s) => s.addErrorToast);
  const add = useAddDiscount();
  const remove = useRemoveDiscount();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<InvoiceDiscount | null>(null);

  // The side whose money it is: an admin for direct sales, a credit branch's
  // manager for its own invoices.
  const branchInvoice = invoice.sale.store?.type === "credit";
  const canGive = branchInvoice
    ? user?.isCreditBranch === true
    : user?.role === "admin" && !user.hasStores;
  const discounts = invoice.discounts ?? [];
  const waiting = discounts.some((d) => d.status === "pending");
  const due = toNumber(invoice.total) - toNumber(invoice.paidAmount);
  const canAdd = canGive && !waiting && due > 0;

  if (!canAdd && discounts.length === 0) return null;

  const failed = (title: string) => (e: unknown) =>
    addErrorToast({
      title,
      sub: e instanceof Error ? e.message : "Something went wrong",
    });

  return (
    <section
      aria-label="Discounts after the sale"
      className="invoice-no-print mx-auto mb-4 w-full max-w-2xl rounded-lg border border-border bg-card"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-3">
        <h2 className="text-sm font-semibold text-foreground">
          Discounts after the sale
        </h2>
        {canAdd ? (
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
            <Percent className="size-4" />
            Add discount
          </Button>
        ) : null}
      </div>

      {discounts.length > 0 ? (
        <ul className="divide-y divide-border border-t border-border">
          {discounts.map((discount) => {
            const live =
              discount.status === "applied" || discount.status === "pending";
            const why = discount.rejectionReason ?? discount.removalReason;
            return (
              <li key={discount.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium text-foreground">
                    <span className={live ? "num" : "num line-through"}>
                      {fmt(toNumber(discount.amount))}
                    </span>{" "}
                    <span className="font-normal text-muted-foreground">
                      {STATUS_LABEL[discount.status]},{" "}
                      {formatDisplayDate(discount.createdAt)}
                      {discount.requestedBy
                        ? `, by ${discount.requestedBy.name}`
                        : ""}
                    </span>
                  </p>
                  <p className="break-words text-muted-foreground">
                    {discount.reason}
                  </p>
                  {why ? (
                    <p className="break-words text-destructive">{why}</p>
                  ) : null}
                </div>
                {canGive && live ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setRemoving(discount)}
                  >
                    {discount.status === "pending" ? "Withdraw" : "Remove"}
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {adding ? (
        <AddDiscountDialog
          invoice={invoice}
          needsApproval={branchInvoice}
          isSaving={add.isPending}
          onClose={() => setAdding(false)}
          onAdd={(input) =>
            add.mutate(input, {
              onSuccess: () => {
                setAdding(false);
                addToast({
                  title: branchInvoice
                    ? "Sent for approval"
                    : "Discount added",
                });
              },
              onError: failed("Couldn't add the discount"),
            })
          }
        />
      ) : null}

      {removing ? (
        <ReasonDialog
          title={
            removing.status === "pending"
              ? "Withdraw this discount?"
              : "Remove this discount?"
          }
          description={
            removing.status === "pending"
              ? "The admin will no longer be asked to approve it."
              : `The customer owes ${fmt(toNumber(removing.amount))} again. It stays in this list, marked as removed.`
          }
          action={removing.status === "pending" ? "Withdraw" : "Remove discount"}
          isSaving={remove.isPending}
          onClose={() => setRemoving(null)}
          onConfirm={(reason) =>
            remove.mutate(
              { id: removing.id, reason },
              {
                onSuccess: () => {
                  setRemoving(null);
                  addToast({ title: "Discount removed" });
                },
                onError: failed("Couldn't remove the discount"),
              },
            )
          }
        />
      ) : null}
    </section>
  );
}
