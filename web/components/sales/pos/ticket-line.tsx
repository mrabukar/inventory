"use client";

import { useState } from "react";
import { Minus, Plus, Trash2, X } from "lucide-react";
import { DiscountField, NO_DISCOUNT } from "@/components/sales/discount-field";
import {
  quantityOf,
  unitPriceOf,
  type LineRow,
  type SaleForm,
} from "@/hooks/sales/use-sale-form";
import { formatProductLabel } from "@/lib/products/format";
import { cn, fmt } from "@/lib/utils";

const stepClassName =
  "flex size-8 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-35";

export function TicketLine({ form, row }: { form: SaleForm; row: LineRow }) {
  const [discountOpen, setDiscountOpen] = useState(false);
  const stock = form.rowFor(row);
  if (!stock) return null;

  const name = formatProductLabel(stock.product.name, stock.product.model);
  const quantity = quantityOf(row);
  const over = form.rowOver(row);
  const quoted = form.itemQuote(row);
  const price = unitPriceOf(stock);
  const setQty = (qty: string) => form.updateRow(row.key, { qty });
  const showDiscount = discountOpen || row.discount.value !== "";

  return (
    <li className="grid gap-2 px-4 py-3">
      <div className="flex items-baseline gap-3">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
          {name}
          <span className="num ml-2 text-xs font-normal text-muted-foreground">
            {fmt(price)} each
          </span>
        </p>
        <p className="num text-sm font-semibold text-foreground">
          {fmt(quoted?.price.total ?? 0)}
        </p>
        <button
          type="button"
          aria-label={`Remove ${name}`}
          className="self-center text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() =>
            form.setRows((rows) => rows.filter((r) => r.key !== row.key))
          }
        >
          <Trash2 className="size-4" />
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className={cn(
            "flex h-9 overflow-hidden rounded-md border border-input",
            over && "border-destructive",
          )}
        >
          <button
            type="button"
            aria-label={`One fewer ${name}`}
            className={stepClassName}
            disabled={quantity <= 1}
            onClick={() => setQty(String(quantity - 1))}
          >
            <Minus className="size-3.5" />
          </button>
          <input
            aria-label={`Quantity of ${name}`}
            aria-invalid={over || quantity < 1 || undefined}
            inputMode="numeric"
            className="num w-12 border-x border-input bg-background text-center text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            value={row.qty}
            onChange={(e) => setQty(e.target.value.replace(/\D/g, ""))}
          />
          <button
            type="button"
            aria-label={`One more ${name}`}
            className={stepClassName}
            disabled={quantity >= stock.quantity}
            onClick={() => setQty(String(quantity + 1))}
          >
            <Plus className="size-3.5" />
          </button>
        </div>

        {showDiscount ? (
          <div className="ml-auto flex items-center gap-2">
            <DiscountField
              label={`Discount on ${name}`}
              draft={row.discount}
              onChange={(discount) => form.updateRow(row.key, { discount })}
              // For one unit, "$ each" would say the same as "$".
              types={
                quantity > 1 || row.discount.type === "each"
                  ? ["amount", "percent", "each"]
                  : ["amount", "percent"]
              }
              invalid={Boolean(quoted?.problem)}
            />
            <button
              type="button"
              aria-label={`Remove discount on ${name}`}
              title="Remove discount"
              className="text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => {
                form.updateRow(row.key, { discount: NO_DISCOUNT });
                setDiscountOpen(false);
              }}
            >
              <X className="size-4" />
            </button>
          </div>
        ) : form.canDiscount ? (
          <button
            type="button"
            className="ml-auto text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={() => setDiscountOpen(true)}
          >
            Add discount
          </button>
        ) : null}
      </div>

      {over ? (
        <p role="alert" className="text-xs text-destructive">
          Only {stock.quantity} available
        </p>
      ) : quoted?.problem ? (
        <p role="alert" className="text-xs text-destructive">
          {quoted.problem}
        </p>
      ) : null}
    </li>
  );
}
