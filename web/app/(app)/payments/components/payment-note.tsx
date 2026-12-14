"use client";

import { useCallback, useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { formatDisplayDate } from "@/lib/filters/dates";
import { toNumber } from "@/lib/reports/format";
import { fmt } from "@/lib/utils";
import type { Payment } from "@/types/payments/payment";

/** Two lines of a note; the whole of it opens when it doesn't fit. */
function ClampedText({ text, title }: { text: string; title: string }) {
  const [clipped, setClipped] = useState(false);
  const measure = useCallback((el: HTMLParagraphElement | null) => {
    if (el) setClipped(el.scrollHeight > el.clientHeight);
  }, []);

  return (
    <>
      <p
        ref={measure}
        className="line-clamp-2 break-words leading-snug text-foreground"
      >
        {text}
      </p>
      {clipped ? (
        <Popover>
          <PopoverTrigger className="mt-0.5 rounded-sm text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            Read more
          </PopoverTrigger>
          <PopoverContent className="w-80 gap-1.5 p-3">
            <p className="font-semibold">{title}</p>
            <p className="max-h-60 overflow-y-auto whitespace-pre-wrap break-words leading-relaxed">
              {text}
            </p>
          </PopoverContent>
        </Popover>
      ) : null}
    </>
  );
}

/** "$6 paid, $3 reversed" on what is left of a part-reversed payment. */
export function reversalSummary(payment: Payment): string | null {
  const reversed = payment.reversedPart ?? 0;
  if (reversed <= 0) return null;
  const paid = toNumber(payment.amount) + reversed;
  return `${fmt(paid)} paid, ${fmt(reversed)} reversed`;
}

export function PaymentNote({ payment }: { payment: Payment }) {
  const { reversedAt, reversedBy, reversalReason, source, note } = payment;
  const block = "mx-auto w-80 text-left";

  if (reversedAt) {
    const who = [reversedBy?.name, formatDisplayDate(reversedAt)]
      .filter(Boolean)
      .join(", ");
    return (
      <div className={block}>
        <div className="mb-1 flex items-baseline gap-2 text-xs text-muted-foreground">
          <strong className="t-rose rounded border border-current px-1.5 font-semibold">
            Reversed
          </strong>
          <span className="truncate">{who}</span>
        </div>
        <ClampedText text={reversalReason ?? ""} title="Why it was reversed" />
      </div>
    );
  }
  const original =
    source === "sale" ? (
      <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
        Collected at sale
      </span>
    ) : note ? (
      <div className={block}>
        <ClampedText text={note} title="Note" />
      </div>
    ) : null;
  const history = reversalSummary(payment);

  if (!history) return original ?? <span className="muted">—</span>;
  return (
    <div className="grid justify-items-center gap-1">
      <p>{history}</p>
      {original}
    </div>
  );
}
