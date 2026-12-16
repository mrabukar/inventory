"use client";

import { useState } from "react";
import Link from "next/link";

import { ReasonDialog } from "@/components/invoices/reason-dialog";
import { Button } from "@/components/ui/button";
import {
  useApproveDiscount,
  useRejectDiscount,
} from "@/hooks/invoices/use-discounts";
import { formatRelativeTime } from "@/lib/format-relative-time";
import { toNumber } from "@/lib/reports/format";
import { fmt } from "@/lib/utils";
import { useAppStore } from "@/store/app";
import type { PendingDiscount } from "@/types/invoices/discount";

export function PendingDiscounts({
  discounts,
  readOnly,
}: {
  discounts: PendingDiscount[];
  readOnly: boolean;
}) {
  const addToast = useAppStore((s) => s.addToast);
  const addErrorToast = useAppStore((s) => s.addErrorToast);
  const approve = useApproveDiscount();
  const reject = useRejectDiscount();
  const [rejecting, setRejecting] = useState<PendingDiscount | null>(null);

  if (discounts.length === 0) return null;

  const failed = (title: string) => (e: unknown) =>
    addErrorToast({
      title,
      sub: e instanceof Error ? e.message : "Something went wrong",
    });

  return (
    <section aria-label="Discounts awaiting approval" className="mb-6">
      <h2 className="mb-2 text-sm font-semibold text-foreground">
        Discounts after a sale
      </h2>
      <ol className="grid gap-3">
        {discounts.map((discount) => {
          const { invoice } = discount;
          const due = toNumber(invoice.total) - toNumber(invoice.paidAmount);
          const amount = toNumber(discount.amount);
          return (
            <li
              key={discount.id}
              className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-border bg-card px-5 py-4"
            >
              <div className="min-w-0 flex-1 basis-64 text-sm">
                <p className="font-semibold text-foreground">
                  {invoice.sale.store.name},{" "}
                  <Link
                    href={`/invoices/${invoice.id}`}
                    className="text-primary hover:underline"
                  >
                    {invoice.numberLabel}
                  </Link>
                  {invoice.customer ? `, ${invoice.customer.name}` : ""}
                </p>
                <p className="break-words text-muted-foreground">
                  {discount.requestedBy.name}{" "}
                  {formatRelativeTime(discount.createdAt)}: {discount.reason}
                </p>
              </div>
              <div className="text-right">
                <p className="num text-lg font-semibold text-foreground">
                  −{fmt(amount)}
                </p>
                <p className="num text-xs text-muted-foreground">
                  {fmt(due)} owed, {fmt(due - amount)} after
                </p>
              </div>
              {readOnly ? null : (
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={approve.isPending}
                    onClick={() => setRejecting(discount)}
                  >
                    Reject
                  </Button>
                  <Button
                    size="sm"
                    disabled={approve.isPending}
                    onClick={() =>
                      approve.mutate(discount.id, {
                        onSuccess: () =>
                          addToast({ title: "Discount approved" }),
                        onError: failed("Couldn't approve the discount"),
                      })
                    }
                  >
                    Approve
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {rejecting ? (
        <ReasonDialog
          title="Reject this discount?"
          description={`${rejecting.requestedBy.name} sees your reason on the invoice.`}
          action="Reject discount"
          isSaving={reject.isPending}
          onClose={() => setRejecting(null)}
          onConfirm={(reason) =>
            reject.mutate(
              { id: rejecting.id, reason },
              {
                onSuccess: () => {
                  setRejecting(null);
                  addToast({ title: "Discount rejected" });
                },
                onError: failed("Couldn't reject the discount"),
              },
            )
          }
        />
      ) : null}
    </section>
  );
}
