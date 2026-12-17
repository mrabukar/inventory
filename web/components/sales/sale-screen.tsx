"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { CustomerLocationFields } from "@/components/sales/customer-location-fields";
import { DiscountField, NO_DISCOUNT } from "@/components/sales/discount-field";
import { FormField, inputClassName } from "@/components/sales/form-field";
import { lineGridClassName, SaleLine } from "@/components/sales/sale-line";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { newRow, useSaleForm } from "@/hooks/sales/use-sale-form";
import { cn, fmt } from "@/lib/utils";

const sectionClassName = "grid gap-3 px-4 py-5 sm:px-6";
const headingClassName = "text-sm font-bold text-foreground";

function TotalRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between text-sm text-muted-foreground">
      <span>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

/** Left empty, nothing has been paid and the whole total is owed. */
function PaymentSection({ form }: { form: ReturnType<typeof useSaleForm> }) {
  return (
    <section className={cn(sectionClassName, "border-t border-border")}>
      <FormField
        label="Amount paid now"
        className="sm:max-w-70"
        error={
          form.paidNowInvalid
            ? `Must be between 0 and ${fmt(form.total)}`
            : undefined
        }
        helper={
          form.total > 0 && form.balanceAfter > 0
            ? `${fmt(form.balanceAfter)} will be added to what the customer owes.`
            : undefined
        }
      >
        <div className="flex gap-2">
          <input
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
          <Button
            type="button"
            variant="outline"
            className="h-9 shrink-0"
            disabled={form.total <= 0}
            onClick={() => form.setPaidNow(String(form.total))}
          >
            Full
          </Button>
        </div>
      </FormField>
    </section>
  );
}

export function SaleScreen() {
  const form = useSaleForm();
  const [saleDiscountOpen, setSaleDiscountOpen] = useState(false);
  const { rows, total, listTotal, discountTotal, sale } = form;

  // Store organizations sell one product per sale.
  const manyLines = !(form.user?.hasStores ?? true);
  const showSaleDiscountField =
    form.showSaleDiscount && (saleDiscountOpen || form.saleDiscount.value !== "");
  const action = form.user?.isCreditBranch ? "Send for approval" : "Record sale";
  const waitingFor =
    total <= 0
      ? null
      : form.needsCustomer && !form.customerId
        ? "Choose a customer: this sale isn't fully paid."
        : null;

  return (
    <div className="submit-sale-page mx-auto w-full max-w-3xl">
      <PageHeader title="Submit Sale" desc={form.locationLabel} />

      <div className="card overflow-hidden">
        <section className={sectionClassName}>
          <h2 className={headingClassName}>Items</h2>
          <div
            aria-hidden
            className={cn(
              lineGridClassName,
              "hidden text-xs text-muted-foreground sm:grid",
            )}
          >
            <span>Product</span>
            <span>Quantity</span>
            <span className="text-right">Amount</span>
          </div>
          <ul className="grid gap-4">
            {rows.map((row) => (
              <SaleLine key={row.key} form={form} row={row} />
            ))}
          </ul>
          {manyLines ? (
            <Button
              variant="outline"
              size="sm"
              className="w-fit"
              onClick={() => form.setRows((state) => [...state, newRow()])}
            >
              <Plus className="size-4" />
              Add item
            </Button>
          ) : null}
        </section>

        <section className={cn(sectionClassName, "border-t border-border")}>
          <h2 className={headingClassName}>Sale details</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {form.billingEnabled ? (
              <CustomerLocationFields form={form} />
            ) : null}
            <FormField label="Sale date" required>
              <input
                className={inputClassName}
                type="date"
                value={form.saleDate}
                onChange={(e) => form.setSaleDate(e.target.value)}
              />
            </FormField>
            <FormField label="Note" className="order-2 sm:col-span-2">
              <textarea
                className={cn(inputClassName, "h-auto resize-y py-2")}
                value={form.note}
                onChange={(e) => form.setNote(e.target.value)}
                placeholder="Optional note about this sale"
                maxLength={500}
                rows={2}
              />
            </FormField>
          </div>
        </section>

        {form.billingEnabled ? <PaymentSection form={form} /> : null}

        <div className="grid gap-2 border-t border-border bg-muted/50 px-4 py-4 sm:px-6">
          {showSaleDiscountField ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm font-medium text-foreground">
                Discount on the whole sale
              </span>
              <div className="flex items-center gap-1">
                <DiscountField
                  label="Discount on the whole sale"
                  draft={form.saleDiscount}
                  onChange={form.setSaleDiscount}
                  types={["amount", "percent"]}
                  invalid={Boolean(sale.problem)}
                />
                <button
                  type="button"
                  aria-label="Remove sale discount"
                  title="Remove discount"
                  className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    form.setSaleDiscount(NO_DISCOUNT);
                    setSaleDiscountOpen(false);
                  }}
                >
                  <X className="size-4" />
                </button>
              </div>
            </div>
          ) : form.showSaleDiscount ? (
            <button
              type="button"
              className="w-fit text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => setSaleDiscountOpen(true)}
            >
              Discount the whole sale
            </button>
          ) : null}
          {form.showSaleDiscount && sale.problem ? (
            <p role="alert" className="text-xs text-destructive">
              {sale.problem}
            </p>
          ) : null}

          {discountTotal > 0 ? (
            <>
              <TotalRow label="Subtotal" value={fmt(listTotal)} />
              <TotalRow label="Discount" value={`−${fmt(discountTotal)}`} />
            </>
          ) : null}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Sale total</p>
              <p className="num text-3xl font-semibold text-foreground">
                {fmt(total)}
              </p>
            </div>
            <Button
              className="h-11 w-full text-base sm:w-auto sm:min-w-52"
              onClick={form.submit}
              disabled={!form.canSubmit || form.createSale.isPending}
            >
              {form.createSale.isPending ? "Saving…" : action}
            </Button>
          </div>
          {waitingFor ? (
            <p role="status" className="text-xs text-destructive">
              {waitingFor}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
