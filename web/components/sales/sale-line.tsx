"use client";

import { useState } from "react";
import { Trash2, X } from "lucide-react";
import { DiscountField, NO_DISCOUNT } from "@/components/sales/discount-field";
import { QuantityStepper } from "@/components/sales/quantity-stepper";
import { Combobox } from "@/components/ui/combobox";
import {
  quantityOf,
  unitPriceOf,
  type LineRow,
  type SaleForm,
} from "@/hooks/sales/use-sale-form";
import { formatProductLabel } from "@/lib/products/format";
import { cn, fmt } from "@/lib/utils";

/** Shared with the column headings above the lines. */
export const lineGridClassName =
  "grid grid-cols-[auto_minmax(0,1fr)_2rem] items-center gap-x-3 gap-y-2 sm:grid-cols-[minmax(0,1fr)_8.25rem_6rem_2rem]";

const iconButtonClassName =
  "flex size-8 items-center justify-center rounded-md text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function SaleLine({ form, row }: { form: SaleForm; row: LineRow }) {
  const [discountOpen, setDiscountOpen] = useState(false);
  const stock = form.rowFor(row);
  const name = stock
    ? formatProductLabel(stock.product.name, stock.product.model)
    : "product";
  const quantity = quantityOf(row);
  const over = form.rowOver(row);
  const quoted = form.itemQuote(row);
  const showDiscount = discountOpen || row.discount.value !== "";

  // A product already on another line isn't offered again.
  const taken = new Set(
    form.rows.filter((r) => r.key !== row.key).map((r) => r.productId),
  );
  const items = form.inStock
    .filter((s) => !taken.has(s.productId))
    .map((s) => ({
      value: s.productId,
      label: `${formatProductLabel(s.product.name, s.product.model)} · ${s.product.category.name} · ${s.quantity} available`,
      keywords: [s.product.name, s.product.model ?? "", s.product.category.name],
    }));

  return (
    <li className="grid gap-2">
      <div className={lineGridClassName}>
        <div className="col-span-3 sm:col-span-1">
          <Combobox
            value={row.productId}
            onValueChange={(productId) =>
              form.updateRow(row.key, {
                productId,
                stock: form.inStock.find((s) => s.productId === productId),
                qty: productId ? "1" : "",
                discount: NO_DISCOUNT,
              })
            }
            items={items}
            placeholder="Select a product…"
            searchPlaceholder="Search products…"
            emptyText="No in-stock products found."
            loading={form.isLoading}
            className="h-9 w-full min-w-0"
          />
        </div>
        <QuantityStepper
          name={name}
          value={row.qty}
          max={stock?.quantity ?? 0}
          onChange={(qty) => form.updateRow(row.key, { qty })}
          disabled={!stock}
          invalid={over || (Boolean(stock) && quantity < 1)}
        />
        <p className="num text-right text-sm font-semibold text-foreground">
          {fmt(quoted?.price.total ?? 0)}
        </p>
        {form.rows.length > 1 ? (
          <button
            type="button"
            aria-label={`Remove ${name}`}
            className={iconButtonClassName}
            onClick={() =>
              form.setRows((rows) => rows.filter((r) => r.key !== row.key))
            }
          >
            <Trash2 className="size-4" />
          </button>
        ) : (
          <span />
        )}
      </div>

      {stock ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
          <span className="num">{fmt(unitPriceOf(stock))} each</span>
          {showDiscount ? (
            <span className="flex items-center gap-1">
              <span className="mr-1 text-sm font-medium text-foreground">
                Discount
              </span>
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
                className={iconButtonClassName}
                onClick={() => {
                  form.updateRow(row.key, { discount: NO_DISCOUNT });
                  setDiscountOpen(false);
                }}
              >
                <X className="size-4" />
              </button>
            </span>
          ) : form.canDiscount ? (
            <button
              type="button"
              className={cn(
                "font-medium text-primary hover:underline",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              )}
              onClick={() => setDiscountOpen(true)}
            >
              Add discount
            </button>
          ) : null}
        </div>
      ) : null}

      {over ? (
        <p role="alert" className="text-xs text-destructive">
          Only {stock?.quantity} available
        </p>
      ) : quoted?.problem ? (
        <p role="alert" className="text-xs text-destructive">
          {quoted.problem}
        </p>
      ) : null}
    </li>
  );
}
