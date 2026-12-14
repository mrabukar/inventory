"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { toNumber } from "@/lib/reports/format";
import { cn, fmt } from "@/lib/utils";
import type {
  Payment,
  ReversePaymentInput,
} from "@/types/payments/payment";

const fieldClassName =
  "flex w-full rounded-md border border-input bg-background px-3 text-sm text-foreground ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50";

interface ReversePaymentDialogProps {
  payment: Payment;
  isSaving: boolean;
  onReverse: (input: ReversePaymentInput) => void;
  onClose: () => void;
}

export function ReversePaymentDialog({
  payment,
  isSaving,
  onReverse,
  onClose,
}: ReversePaymentDialogProps) {
  const paid = toNumber(payment.amount);
  const [amountText, setAmountText] = useState(String(paid));
  const [amountError, setAmountError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const amount = Number(amountText);
  const amountProblem = !/^\d+(\.\d{1,2})?$/.test(amountText.trim())
    ? "Enter an amount, with at most 2 decimals"
    : amount <= 0 || amount > paid
      ? `Enter more than 0, up to ${fmt(paid)}`
      : null;
  const owedAfter =
    toNumber(payment.invoice.total) -
    toNumber(payment.invoice.paidAmount) +
    amount;

  const submit = () => {
    const trimmed = reason.trim();
    setAmountError(amountProblem);
    setError(trimmed ? null : "Say why this payment is being reversed");
    if (amountProblem || !trimmed) return;
    onReverse({ amount, reason: trimmed });
  };

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !isSaving) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/80" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 grid w-[calc(100%-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 border border-border bg-background p-6 shadow-lg sm:rounded-lg">
          <div className="grid gap-1.5 pr-6">
            <Dialog.Title className="text-lg font-semibold leading-none tracking-tight">
              Reverse this payment?
            </Dialog.Title>
            <Dialog.Description className="text-sm text-muted-foreground">
              {`Payment of ${fmt(paid)} on ${payment.invoice.numberLabel}. What you reverse is owed again and stays in this list, marked as reversed. This can't be undone.`}
            </Dialog.Description>
          </div>

          <div className="grid gap-2">
            <label
              htmlFor="reverse-amount"
              className="text-sm font-medium leading-none"
            >
              Amount to reverse <span className="text-destructive">*</span>
            </label>
            <input
              id="reverse-amount"
              type="text"
              inputMode="decimal"
              className={cn(
                fieldClassName,
                "num h-10",
                amountError && "border-destructive",
              )}
              value={amountText}
              disabled={isSaving}
              aria-describedby="reverse-amount-hint"
              onChange={(e) => {
                setAmountText(e.target.value);
                setAmountError(null);
              }}
            />
            <p
              id="reverse-amount-hint"
              className={cn(
                "text-sm",
                amountError ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {amountError ??
                (amountProblem
                  ? `Up to ${fmt(paid)}`
                  : `${payment.invoice.numberLabel} will owe ${fmt(owedAfter)}`)}
            </p>
          </div>

          <div className="grid gap-2">
            <label
              htmlFor="reverse-reason"
              className="text-sm font-medium leading-none"
            >
              Reason <span className="text-destructive">*</span>
            </label>
            <textarea
              id="reverse-reason"
              className={cn(
                fieldClassName,
                "min-h-[88px] resize-y py-2",
                error && "border-destructive",
              )}
              value={reason}
              maxLength={500}
              autoFocus
              disabled={isSaving}
              placeholder="e.g. Entered by mistake, the customer didn't pay."
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={submit}
              disabled={isSaving}
            >
              {isSaving ? "Reversing…" : "Reverse payment"}
            </Button>
          </div>

          <Dialog.Close
            type="button"
            className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            disabled={isSaving}
          >
            <X className="size-4" />
            <span className="sr-only">Close</span>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
