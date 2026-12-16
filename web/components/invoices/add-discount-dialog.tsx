"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DiscountDialogShell,
  fieldClassName,
} from "@/components/invoices/discount-dialog-shell";
import {
  DiscountField,
  NO_DISCOUNT,
  type DiscountDraft,
} from "@/components/sales/discount-field";
import { toNumber } from "@/lib/reports/format";
import { cn, fmt } from "@/lib/utils";
import type { AddDiscountInput } from "@/types/invoices/discount";
import type { Invoice } from "@/types/invoices/invoice";

const toCents = (value: number) => Math.round(value * 100);

export function AddDiscountDialog({
  invoice,
  needsApproval,
  isSaving,
  onAdd,
  onClose,
}: {
  invoice: Invoice;
  /** A credit branch's discount waits for the admin. */
  needsApproval: boolean;
  isSaving: boolean;
  onAdd: (input: AddDiscountInput) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<DiscountDraft>(NO_DISCOUNT);
  const [reason, setReason] = useState("");
  const [tried, setTried] = useState(false);

  // The same limits the API enforces: what is owed, and what is above cost.
  const due = toCents(toNumber(invoice.total) - toNumber(invoice.paidAmount));
  const aboveCost = invoice.sale.items.reduce(
    (sum, item) =>
      sum +
      Math.max(
        0,
        toCents(toNumber(item.lineTotal)) -
          toCents(toNumber(item.unitPurchasePrice ?? 0)) * item.quantitySold,
      ),
    0,
  );
  const most = Math.max(0, Math.min(due, aboveCost)) / 100;
  const value = Number(draft.value) || 0;
  const amount =
    draft.type === "percent"
      ? Math.round((due * value) / 100) / 100
      : value;

  const problem =
    most <= 0
      ? "This invoice can't be discounted: it is already at or below cost"
      : amount > most
        ? `The most you can take off is ${fmt(most)}`
        : tried && amount <= 0
          ? "Enter a discount"
          : null;
  const reasonProblem = tried && !reason.trim();

  const submit = () => {
    setTried(true);
    if (amount <= 0 || amount > most || !reason.trim()) return;
    onAdd({
      invoiceId: invoice.id,
      type: draft.type === "percent" ? "percent" : "amount",
      value,
      reason: reason.trim(),
    });
  };

  return (
    <DiscountDialogShell
      title="Add a discount"
      description={`${invoice.numberLabel} has ${fmt(due / 100)} still to pay.${
        needsApproval
          ? " An admin has to approve the discount before it counts."
          : ""
      }`}
      isSaving={isSaving}
      onClose={onClose}
    >
      <div className="grid gap-2">
        <span className="text-sm font-medium">Discount</span>
        <DiscountField
          label="Discount"
          draft={draft}
          onChange={setDraft}
          types={["amount", "percent"]}
          invalid={Boolean(problem)}
        />
        <p
          role={problem ? "alert" : undefined}
          className={cn(
            "text-sm",
            problem ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {problem ??
            (amount > 0
              ? `Takes off ${fmt(amount)}, leaving ${fmt((due - toCents(amount)) / 100)} to pay`
              : `Up to ${fmt(most)}`)}
        </p>
      </div>
      <div className="grid gap-2">
        <label htmlFor="discount-reason" className="text-sm font-medium">
          Reason
        </label>
        <textarea
          id="discount-reason"
          className={cn(
            fieldClassName,
            "min-h-[72px] resize-y py-2",
            reasonProblem && "border-destructive",
          )}
          value={reason}
          maxLength={500}
          disabled={isSaving}
          placeholder="e.g. Customer asked for a lower price on the balance."
          onChange={(e) => setReason(e.target.value)}
        />
        {reasonProblem ? (
          <p className="text-sm text-destructive">Enter a reason</p>
        ) : null}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button onClick={submit} disabled={isSaving || most <= 0}>
          {isSaving
            ? "Saving…"
            : needsApproval
              ? "Send for approval"
              : "Add discount"}
        </Button>
      </div>
    </DiscountDialogShell>
  );
}
