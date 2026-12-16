"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DiscountDialogShell,
  fieldClassName,
} from "@/components/invoices/discount-dialog-shell";
import { cn } from "@/lib/utils";

/** Asks why, before a discount is rejected or taken back. */
export function ReasonDialog({
  title,
  description,
  action,
  isSaving,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  action: string;
  isSaving: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      setError("Enter a reason");
      return;
    }
    onConfirm(trimmed);
  };

  return (
    <DiscountDialogShell
      title={title}
      description={description}
      isSaving={isSaving}
      onClose={onClose}
    >
      <div className="grid gap-2">
        <label htmlFor="discount-why" className="text-sm font-medium">
          Reason
        </label>
        <textarea
          id="discount-why"
          className={cn(
            fieldClassName,
            "min-h-[88px] resize-y py-2",
            error && "border-destructive",
          )}
          value={reason}
          maxLength={500}
          autoFocus
          disabled={isSaving}
          onChange={(e) => {
            setReason(e.target.value);
            setError(null);
          }}
        />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
      </div>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button variant="destructive" onClick={submit} disabled={isSaving}>
          {isSaving ? "Saving…" : action}
        </Button>
      </div>
    </DiscountDialogShell>
  );
}
