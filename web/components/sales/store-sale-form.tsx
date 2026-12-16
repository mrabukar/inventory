"use client";

import { Store, User } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Combobox } from "@/components/ui/combobox";
import { CustomerLocationFields } from "@/components/sales/customer-location-fields";
import { FormField, inputClassName } from "@/components/sales/form-field";
import { newRow, useSaleForm } from "@/hooks/sales/use-sale-form";
import { formatProductLabel } from "@/lib/products/format";
import { cn, fmt } from "@/lib/utils";

/** Store organizations: one product per sale, no discounts. */
export function StoreSaleForm() {
  const form = useSaleForm({
    initialRows: () => [newRow()],
    initialPayment: "part",
  });
  const {
    user,
    billingEnabled,
    locationLabel,
    isLoading,
    inStock,
    rows,
    updateRow,
    rowFor,
    rowOver,
    total,
    saleDate,
    setSaleDate,
    note,
    setNote,
    paidNow,
    setPaidNow,
    paidNowInvalid,
    balanceAfter,
    needsCustomer,
    customerId,
    canSubmit,
    createSale,
    submit,
  } = form;

  const productItemsFor = () =>
    inStock.map((s) => ({
      value: s.productId,
      label: `${formatProductLabel(s.product.name, s.product.model)} · ${s.product.category.name} · ${s.quantity} available`,
      keywords: [s.product.name, s.product.model ?? "", s.product.category.name],
    }));

  return (
    <div className="submit-sale-page mx-auto w-full max-w-3xl">
      <PageHeader title="Submit Sale" desc={locationLabel} />

      <Card bodyClass="px-5 py-4">
        <div className="grid gap-4">
          <div className="grid gap-3">
            {rows.map((row) => {
              const over = rowOver(row);
              return (
                <div
                  key={row.key}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_120px] sm:items-end"
                >
                  <FormField label="Product" required>
                    <Combobox
                      value={row.productId}
                      onValueChange={(value) =>
                        updateRow(row.key, {
                          productId: value,
                          stock: inStock.find((s) => s.productId === value),
                        })
                      }
                      items={productItemsFor()}
                      placeholder="Select a product…"
                      searchPlaceholder="Search products…"
                      emptyText="No in-stock products found."
                      loading={isLoading}
                      disabled={isLoading}
                      className="h-9 w-full min-w-0"
                    />
                  </FormField>
                  <FormField
                    label="Qty"
                    required
                    error={
                      over
                        ? `Only ${rowFor(row)?.quantity ?? 0} available`
                        : undefined
                    }
                  >
                    <input
                      className={cn(
                        inputClassName,
                        over && "border-destructive",
                      )}
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={row.qty}
                      onChange={(e) =>
                        updateRow(row.key, {
                          qty: e.target.value.replace(/\D/g, ""),
                        })
                      }
                      placeholder="0"
                      disabled={!row.productId}
                    />
                  </FormField>
                </div>
              );
            })}
          </div>

          <FormField label="Sale date" required className="sm:max-w-[220px]">
            <input
              className={inputClassName}
              type="date"
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
            />
          </FormField>

          {billingEnabled ? <CustomerLocationFields form={form} /> : null}

          {billingEnabled ? (
            <FormField
              label="Amount paid now"
              className="sm:max-w-[280px]"
              error={
                paidNowInvalid
                  ? `Must be between 0 and ${fmt(total)}`
                  : needsCustomer && !customerId
                    ? "Customer is required when the sale isn't fully paid"
                    : undefined
              }
              helper={
                !paidNowInvalid && total > 0
                  ? balanceAfter === 0
                    ? "Fully paid — no balance"
                    : `Balance ${fmt(balanceAfter)} will be added to the customer's outstanding.`
                  : undefined
              }
            >
              <div className="flex gap-2">
                <input
                  className={cn(
                    inputClassName,
                    paidNowInvalid && "border-destructive",
                  )}
                  type="number"
                  min={0}
                  step="0.01"
                  value={paidNow}
                  onChange={(e) => setPaidNow(e.target.value)}
                  placeholder="0.00"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={total <= 0}
                  onClick={() => setPaidNow(String(total))}
                >
                  Full
                </Button>
              </div>
            </FormField>
          ) : null}

          <FormField label="Note">
            <textarea
              className={cn(inputClassName, "h-auto min-h-24 resize-y py-2")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Optional note about this sale"
              maxLength={500}
              rows={2}
            />
          </FormField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="readout py-2">
              <Store size={15} />
              {locationLabel}
            </div>
            <div className="readout py-2">
              <User size={15} />
              {user?.name}
            </div>
          </div>

          <div
            className="flex flex-col gap-3 rounded-md px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            style={{ background: "var(--tint-indigo)" }}
          >
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">Sale total</p>
              <p
                className="num text-2xl font-bold leading-tight"
                style={{ color: "var(--brand-indigo)" }}
              >
                {fmt(total)}
              </p>
            </div>
            <Button
              variant="default"
              size="default"
              className="w-full shrink-0 sm:w-auto sm:min-w-[140px]"
              onClick={submit}
              disabled={!canSubmit || createSale.isPending}
            >
              {createSale.isPending ? "Recording…" : "Record Sale"}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
