"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { CustomerLocationFields } from "@/components/sales/customer-location-fields";
import { DiscountField, NO_DISCOUNT } from "@/components/sales/discount-field";
import { inputClassName } from "@/components/sales/form-field";
import { ProductList } from "@/components/sales/pos/product-list";
import { TicketLine } from "@/components/sales/pos/ticket-line";
import {
  newRow,
  quantityOf,
  useSaleForm,
  type Payment,
} from "@/hooks/sales/use-sale-form";
import { cn, fmt } from "@/lib/utils";
import type { Inventory } from "@/types/inventory/inventory";

const PAYMENTS: [Payment, string][] = [
  ["full", "Full"],
  ["part", "Part"],
  ["nothing", "Nothing"],
];

const linkClassName =
  "text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm text-muted-foreground">
      <span>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

/** The counter screen for direct sales and credit branches. */
export function PosSale() {
  const form = useSaleForm({ initialRows: () => [], initialPayment: "full" });
  const [noteOpen, setNoteOpen] = useState(false);
  const [saleDiscountOpen, setSaleDiscountOpen] = useState(false);
  const ticketRef = useRef<HTMLElement>(null);
  const { rows, total, listTotal, discountTotal, sale } = form;

  // Picking a product already in the sale adds one more of it.
  const add = (stock: Inventory) =>
    form.setRows((current) => {
      const existing = current.find((r) => r.productId === stock.productId);
      if (!existing) return [...current, newRow(stock, "1")];
      const qty = Math.min(quantityOf(existing) + 1, stock.quantity);
      return current.map((r) =>
        r === existing ? { ...r, qty: String(qty) } : r,
      );
    });

  const units = rows.reduce((sum, row) => sum + (quantityOf(row) || 0), 0);
  const unitsLabel = `${units} unit${units === 1 ? "" : "s"}`;
  const showSaleDiscountField =
    form.showSaleDiscount && (saleDiscountOpen || form.saleDiscount.value !== "");

  const action = form.user?.isCreditBranch ? "Send for approval" : "Record sale";
  // The button says what is being collected when it isn't the whole total.
  const owing =
    form.billingEnabled && !form.paidNowInvalid && form.balanceAfter > 0;
  const buttonAmount = !owing
    ? fmt(total)
    : form.parsedPaid > 0
      ? `${fmt(form.parsedPaid)} paid, ${fmt(form.balanceAfter)} owed`
      : `${fmt(total)} owed`;
  const waitingFor =
    rows.length === 0
      ? null
      : form.needsCustomer && !form.customerId
        ? "Choose a customer: this sale isn't fully paid."
        : form.paidNowInvalid
          ? `Paid now must be between 0 and ${fmt(total)}.`
          : null;

  return (
    <div className="submit-sale-page mx-auto w-full max-w-6xl">
      <PageHeader title="New sale" desc={form.locationLabel} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(360px,440px)]">
        <ProductList form={form} onAdd={add} />

        <section
          ref={ticketRef}
          aria-label="Current sale"
          className="card flex flex-col overflow-hidden lg:min-h-[32rem]"
        >
          <div className="flex items-baseline justify-between border-b border-border px-4 py-3">
            <h2 className="text-base font-bold text-foreground">Current sale</h2>
            <span className="num text-xs text-muted-foreground">{unitsLabel}</span>
          </div>

          {rows.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              Pick a product to start the sale.
            </p>
          ) : (
            // Only the items scroll, so the rest of the sale stays in place.
            <ul className="divide-y divide-border lg:max-h-[max(14rem,calc(100dvh-34rem))] lg:overflow-y-auto">
              {rows.map((row) => (
                <TicketLine key={row.key} form={form} row={row} />
              ))}
            </ul>
          )}

          <div className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] items-center gap-2 border-t border-border px-4 py-3">
            {form.billingEnabled ? (
              <CustomerLocationFields form={form} compact />
            ) : null}
            <input
              type="date"
              aria-label="Sale date"
              className={inputClassName}
              value={form.saleDate}
              onChange={(e) => form.setSaleDate(e.target.value)}
            />
            <div className="order-2 col-span-2">
              {noteOpen || form.note ? (
                <textarea
                  autoFocus
                  aria-label="Note"
                  className={cn(inputClassName, "h-auto resize-y py-2")}
                  value={form.note}
                  onChange={(e) => form.setNote(e.target.value)}
                  placeholder="Note about this sale"
                  maxLength={500}
                  rows={2}
                />
              ) : (
                <button
                  type="button"
                  className={linkClassName}
                  onClick={() => setNoteOpen(true)}
                >
                  Add note
                </button>
              )}
            </div>
          </div>

          <div className="mt-auto grid gap-2 border-t border-border bg-muted/50 px-4 py-3">
            {discountTotal > 0 ? (
              <>
                <TotalRow label="Subtotal" value={fmt(listTotal)} />
                <TotalRow label="Discount" value={`−${fmt(discountTotal)}`} />
              </>
            ) : null}

            {form.showSaleDiscount ? (
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  className={linkClassName}
                  onClick={() => {
                    if (showSaleDiscountField) form.setSaleDiscount(NO_DISCOUNT);
                    setSaleDiscountOpen(!showSaleDiscountField);
                  }}
                >
                  {showSaleDiscountField
                    ? "Remove sale discount"
                    : "Discount the whole sale"}
                </button>
                {showSaleDiscountField ? (
                  <DiscountField
                    label="Discount on the whole sale"
                    draft={form.saleDiscount}
                    onChange={form.setSaleDiscount}
                    types={["amount", "percent"]}
                    invalid={Boolean(sale.problem)}
                  />
                ) : null}
              </div>
            ) : null}
            {form.showSaleDiscount && sale.problem ? (
              <p role="alert" className="text-xs text-destructive">
                {sale.problem}
              </p>
            ) : null}

            <div className="flex items-baseline justify-between">
              <span className="text-base font-bold text-foreground">Total</span>
              <span className="num text-3xl font-semibold text-foreground">
                {fmt(total)}
              </span>
            </div>

            {form.billingEnabled ? (
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-medium">Paid now</span>
                  <div
                    role="group"
                    aria-label="Paid now"
                    className="flex overflow-hidden rounded-md border border-input bg-background"
                  >
                    {PAYMENTS.map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={form.payment === value}
                        onClick={() => form.setPayment(value)}
                        className={cn(
                          "h-8 border-l border-input px-3 text-xs font-medium first:border-l-0 focus-visible:underline focus-visible:outline-none",
                          form.payment === value
                            ? "bg-foreground text-background"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                {form.payment === "part" ? (
                  <input
                    autoFocus
                    aria-label="Amount paid now"
                    className={cn(
                      inputClassName,
                      "num",
                      form.paidNowInvalid && "border-destructive",
                    )}
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.paidNow}
                    onChange={(e) => form.setPaidNow(e.target.value)}
                    placeholder="0.00"
                  />
                ) : null}
                {total > 0 && !form.paidNowInvalid && form.balanceAfter > 0 ? (
                  <p className="text-xs text-muted-foreground">
                    {fmt(form.balanceAfter)} will be added to what the customer owes.
                  </p>
                ) : null}
              </div>
            ) : null}

            {waitingFor ? (
              <p role="status" className="text-xs text-destructive">
                {waitingFor}
              </p>
            ) : null}
            <Button
              className="h-11 w-full text-base"
              onClick={form.submit}
              disabled={!form.canSubmit || form.createSale.isPending}
            >
              {form.createSale.isPending
                ? "Saving…"
                : total > 0
                  ? `${action} (${buttonAmount})`
                  : action}
            </Button>
          </div>
        </section>
      </div>

      {rows.length > 0 ? (
        <button
          type="button"
          className="sticky bottom-3 mt-3 flex w-full items-center justify-between rounded-md bg-foreground px-4 py-3 text-sm font-semibold text-background shadow-lg lg:hidden"
          onClick={() => ticketRef.current?.scrollIntoView({ behavior: "smooth" })}
        >
          <span>View sale, {unitsLabel}</span>
          <span className="num">{fmt(total)}</span>
        </button>
      ) : null}
    </div>
  );
}
