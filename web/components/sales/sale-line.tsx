"use client";

import { Trash2 } from "lucide-react";
import { NO_DISCOUNT } from "@/components/sales/discount-field";
import { inputClassName } from "@/components/sales/form-field";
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

const MONEY_INPUT = /^\d*(\.\d{0,2})?$/;

const labelClassName = "text-sm font-medium leading-none text-foreground";

/** One of the equal columns under the product. */
function Column({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid content-start gap-1.5 text-center">
      <span className={labelClassName}>{label}</span>
      {children}
    </div>
  );
}

export function SaleLine({ form, row }: { form: SaleForm; row: LineRow }) {
  const stock = form.rowFor(row);
  const name = stock
    ? formatProductLabel(stock.product.name, stock.product.model)
    : "product";
  const quantity = quantityOf(row);
  const over = form.rowOver(row);
  const quoted = form.itemQuote(row);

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
    <li className="grid gap-3 py-4 first:pt-0 last:pb-0">
      <div className="grid gap-1.5">
        <div className="flex min-h-5 items-center justify-between">
          <span className={labelClassName}>Product</span>
          {form.rows.length > 1 ? (
            <button
              type="button"
              aria-label={`Remove ${name}`}
              className="flex items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() =>
                form.setRows((rows) => rows.filter((r) => r.key !== row.key))
              }
            >
              <Trash2 className="size-3.5" />
              Remove
            </button>
          ) : null}
        </div>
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

      <div
        className={cn(
          "grid grid-cols-2 gap-3",
          form.canDiscount ? "sm:grid-cols-4" : "sm:grid-cols-3",
        )}
      >
        <Column label="Quantity">
          <QuantityStepper
            name={name}
            value={row.qty}
            max={stock?.quantity ?? 0}
            onChange={(qty) => form.updateRow(row.key, { qty })}
            disabled={!stock}
            invalid={over || (Boolean(stock) && quantity < 1)}
          />
        </Column>
        <Column label="Unit price">
          {/* Set on the product or the branch, not typed by the seller. */}
          <input
            readOnly
            aria-label={`Unit price of ${name}`}
            className={cn(inputClassName, "num cursor-default")}
            value={fmt(stock ? unitPriceOf(stock) : 0)}
          />
        </Column>
        {form.canDiscount ? (
          <Column label="Discount">
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted-foreground">
                $
              </span>
              <input
                aria-label={`Discount on ${name}`}
                aria-invalid={Boolean(quoted?.problem) || undefined}
                className={cn(
                  inputClassName,
                  "num pl-6",
                  quoted?.problem && "border-destructive",
                )}
                inputMode="decimal"
                placeholder="0.00"
                disabled={!stock}
                value={row.discount.value}
                onChange={(e) => {
                  const value = e.target.value;
                  if (MONEY_INPUT.test(value)) {
                    form.updateRow(row.key, {
                      discount: { type: "amount", value },
                    });
                  }
                }}
              />
            </div>
          </Column>
        ) : null}
        <Column label="Amount">
          <p className="num flex h-9 items-center justify-center text-xl font-bold text-foreground">
            {fmt(quoted?.price.total ?? 0)}
          </p>
        </Column>
      </div>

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
