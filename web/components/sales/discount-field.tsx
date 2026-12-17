"use client";

import type { DiscountType } from "@/lib/sale-discount";
import { cn } from "@/lib/utils";

export interface DiscountDraft {
  type: DiscountType;
  value: string;
}

export const NO_DISCOUNT: DiscountDraft = { type: "amount", value: "" };

/** What the API is sent, or undefined while nothing is typed. */
export function typedDiscount(draft: DiscountDraft) {
  const value = Number(draft.value);
  return value > 0 ? { type: draft.type, value } : undefined;
}

const TYPE_LABEL: Record<DiscountType, string> = {
  amount: "$",
  each: "$ each",
  percent: "%",
};

/** Percentages are switched off for now: discounts are typed as money. */
const HIDDEN_TYPES: DiscountType[] = ["percent"];

interface DiscountFieldProps {
  /** Names the control for screen readers, e.g. "Discount on Charger". */
  label: string;
  draft: DiscountDraft;
  onChange: (draft: DiscountDraft) => void;
  types: DiscountType[];
  invalid?: boolean;
}

export function DiscountField({
  label,
  draft,
  onChange,
  types,
  invalid,
}: DiscountFieldProps) {
  const choices = types.filter((type) => !HIDDEN_TYPES.includes(type));

  return (
    <div
      className={cn(
        "flex h-9 w-fit overflow-hidden rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring",
        invalid && "border-destructive",
      )}
    >
      <input
        aria-label={label}
        aria-invalid={invalid || undefined}
        className="num w-24 bg-transparent px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground"
        inputMode="decimal"
        placeholder="0.00"
        value={draft.value}
        onChange={(e) => {
          const value = e.target.value;
          if (/^\d*(\.\d{0,2})?$/.test(value)) onChange({ ...draft, value });
        }}
      />
      {choices.length === 1 ? (
        // Nothing to choose, so it is only a unit label.
        <span className="flex items-center border-l border-input px-2.5 text-xs font-medium text-muted-foreground">
          {TYPE_LABEL[choices[0]]}
        </span>
      ) : (
        <div role="group" aria-label={`${label}: type`} className="flex">
          {choices.map((type) => (
            <button
              key={type}
              type="button"
              aria-pressed={draft.type === type}
              className={cn(
                "border-l border-input px-2.5 text-xs font-medium focus-visible:underline focus-visible:outline-none",
                draft.type === type
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => onChange({ ...draft, type })}
            >
              {TYPE_LABEL[type]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
