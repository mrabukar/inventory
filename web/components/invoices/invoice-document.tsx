import { FileText, User } from "lucide-react";

import { formatDisplayDate } from "@/lib/filters/dates";
import { formatProductLabel } from "@/lib/products/format";
import { itemAmount, saleBreakdown } from "@/lib/sale-discount";
import { toNumber } from "@/lib/reports/format";
import { fmt, initials } from "@/lib/utils";
import type { Invoice } from "@/types/invoices/invoice";

interface InvoiceDocumentProps {
  invoice: Invoice;
  logoUrl: string | null;
  stampUrl: string | null;
  signatureUrl: string | null;
}

export function InvoiceDocument({
  invoice,
  logoUrl,
  stampUrl,
  signatureUrl,
}: InvoiceDocumentProps) {
  const total = toNumber(invoice.total);
  const paid = toNumber(invoice.paidAmount);
  const balance = total - paid;
  const org = invoice.organization;
  const customer = invoice.customer;
  const sale = invoice.sale;
  const breakdown = saleBreakdown(sale);
  const hasItemDiscount = breakdown.itemDiscounts > 0;
  // Everything taken off while selling: on the items and on the whole sale.
  const discountAtSale = breakdown.itemDiscounts + breakdown.saleDiscount;
  const discounted = discountAtSale > 0 || breakdown.laterDiscount > 0;
  const listTotal = breakdown.subtotal + breakdown.itemDiscounts;

  // A credit branch is its own business: its invoice shows its own name,
  // contact and payment numbers, and none of the organization's branding.
  const store = sale.store;
  const isBranch = store?.type === "credit";
  const seller = isBranch && store ? store : org;
  // The page loads the right logo: the branch's own for a branch, else the organization's.
  const showLogo = logoUrl;
  const showStamp = isBranch ? null : stampUrl;
  const showSignature = isBranch ? null : signatureUrl;
  const payToEntries: { label: string; value: string }[] = [
    { label: "EVC", value: seller.evcNumber },
    { label: "E-Dahab", value: seller.edahabNumber },
    { label: "Account", value: seller.accountNumber },
  ].filter((entry): entry is { label: string; value: string } =>
    Boolean(entry.value),
  );

  return (
    <div className="invoice-print mx-auto max-w-2xl rounded-xl border border-neutral-200 bg-white p-8 text-sm text-neutral-900 shadow-sm print:max-w-none print:rounded-none print:border-0 print:shadow-none">
      <div className="flex items-start justify-between gap-6 print:gap-4">
        {/* Logo — left */}
        <div className="flex flex-col items-start">
          {showLogo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={showLogo}
              alt=""
              className="mb-2 size-14 rounded-lg object-cover"
            />
          ) : (
            <div className="mb-2 flex size-14 items-center justify-center rounded-lg bg-[#0B1F4B] text-sm font-semibold text-white">
              {initials(seller.name)}
            </div>
          )}
          <div className="text-sm font-bold text-neutral-900">
            {seller.name}
          </div>
          {isBranch && (store?.address || store?.phone) ? (
            <div className="mt-0.5 text-xs text-neutral-500">
              {store.address}
              {store.address && store.phone ? " · " : ""}
              {store.phone}
            </div>
          ) : null}
        </div>

        {/* Invoice title — right */}
        <div className="text-right">
          <div className="border-l-4 border-[#2563EB] pl-3 text-2xl font-bold tracking-wide text-[#0B1F4B] uppercase">
            Invoice
          </div>
          <div className="mt-2 text-base font-bold text-neutral-900">
            {invoice.numberLabel}
          </div>
          <div className="mt-1 text-neutral-500">
            {formatDisplayDate(invoice.issuedAt)}
          </div>
        </div>
      </div>

      <div className="mt-8 flex items-start gap-3 rounded-lg border border-neutral-200 bg-[#F4F7FB] px-4 py-3.5 print:mt-4 print:py-2.5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[#DBEAFE] text-[#2563EB]">
          <User className="size-4" />
        </div>
        <div className="min-w-0">
          <div className="text-[11px] font-semibold tracking-wide text-[#2563EB] uppercase">
            Bill to
          </div>
          {customer ? (
            <>
              <div className="mt-0.5 font-bold text-neutral-900">
                {customer.name}
              </div>
              {customer.phone ? (
                <div className="text-neutral-600">{customer.phone}</div>
              ) : null}
            </>
          ) : (
            <div className="mt-0.5 font-bold text-neutral-500">Walk-in</div>
          )}
          {sale.location ? (
            <div className="text-neutral-500">
              Location: {sale.location.name}
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-lg border border-neutral-200 print:mt-4">
        <table className="w-full text-left">
          <thead>
            <tr className="bg-[#0B1F4B] text-[11px] font-semibold tracking-wide text-white uppercase">
              <th className="px-4 py-2.5 font-semibold print:py-1.5">Item</th>
              <th className="px-3 py-2.5 text-center font-semibold print:py-1.5">
                Qty
              </th>
              <th className="px-3 py-2.5 text-right font-semibold print:py-1.5">
                Unit price
              </th>
              {hasItemDiscount ? (
                <th className="px-3 py-2.5 text-right font-semibold print:py-1.5">
                  Discount
                </th>
              ) : null}
              <th className="px-4 py-2.5 text-right font-semibold print:py-1.5">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {sale.items.map((item) => (
              <tr
                key={item.id}
                className="border-t border-neutral-200 first:border-t-0"
              >
                <td className="px-4 py-3 print:py-1.5">
                  {formatProductLabel(item.product.name, item.product.model)}
                </td>
                <td className="px-3 py-3 text-center print:py-1.5">
                  {item.quantitySold}
                </td>
                <td className="px-3 py-3 text-right print:py-1.5">
                  {fmt(toNumber(item.unitPrice))}
                </td>
                {hasItemDiscount ? (
                  <td className="px-3 py-3 text-right print:py-1.5">
                    {toNumber(item.itemDiscount ?? 0) > 0
                      ? `-${fmt(toNumber(item.itemDiscount ?? 0))}`
                      : ""}
                  </td>
                ) : null}
                <td className="px-4 py-3 text-right font-bold print:py-1.5">
                  {fmt(itemAmount(item))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex items-start justify-between gap-8 print:mt-4">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          <div className="flex size-8 shrink-0 items-center justify-center rounded-md bg-[#DBEAFE] text-[#2563EB]">
            <FileText className="size-4" />
          </div>
          <div>
            <div className="font-bold text-[#2563EB]">Thank you!</div>
            <p className="mt-0.5 text-neutral-500">
              We appreciate your business and look forward to working with you
              again.
            </p>
            {sale.note ? (
              <p className="mt-2 text-neutral-600">
                <span className="font-semibold">Note: </span>
                {sale.note}
              </p>
            ) : null}
          </div>
        </div>

        <div className="w-full max-w-50 shrink-0 space-y-1.5">
          <div className="flex justify-between">
            <span className="text-neutral-500">Subtotal</span>
            <span className="font-bold">
              {fmt(discounted ? listTotal : total)}
            </span>
          </div>
          {discounted ? (
            <>
              {discountAtSale > 0 ? (
                <div className="flex justify-between">
                  <span className="text-neutral-500">Discount</span>
                  <span className="font-bold">
                    -{fmt(discountAtSale)}
                  </span>
                </div>
              ) : null}
              {breakdown.laterDiscount > 0 ? (
                <div className="flex justify-between gap-2">
                  <span className="text-neutral-500">Later discount</span>
                  <span className="font-bold">
                    -{fmt(breakdown.laterDiscount)}
                  </span>
                </div>
              ) : null}
              {/* With nothing paid, the balance due already says this. */}
              {paid > 0 ? (
                <div className="flex justify-between">
                  <span className="text-neutral-500">Total</span>
                  <span className="font-bold">{fmt(total)}</span>
                </div>
              ) : null}
            </>
          ) : null}
          <div className="flex justify-between">
            <span className="text-neutral-500">Paid</span>
            <span className="font-bold">{fmt(paid)}</span>
          </div>
          <div className="flex justify-between border-t border-dashed border-neutral-300 pt-2 text-base">
            <span className="font-bold text-[#2563EB]">Balance due</span>
            <span className="text-lg font-bold text-[#0B1F4B]">
              {fmt(balance)}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-8 flex items-end justify-between gap-8 print:mt-5">
        <div className="flex flex-col gap-1">
          <span className="text-xs text-neutral-500">Signature</span>
          {showSignature ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={showSignature}
              alt="Signature"
              className="h-10 w-48 object-contain object-bottom"
            />
          ) : (
            <div className="h-10 w-48" />
          )}
          <div className="w-48 border-b border-neutral-400" />
        </div>

        {/* Aligned under the totals block above (same w-full max-w-50 column) */}
        <div className="flex w-full max-w-50 shrink-0 justify-start">
          {showStamp ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={showStamp}
              alt="Business stamp"
              className="size-20 object-contain"
            />
          ) : null}
        </div>
      </div>

      <div className="mt-6 border-t border-neutral-200 pt-5 text-center print:mt-4 print:pt-3 print:break-inside-avoid">
        {/* org details (phone and adress) */}
        {/* <div className="font-bold text-[#0B1F4B]">{org.name}</div>
        {org.address ? (
          <div className="mt-0.5 text-neutral-500">{org.address}</div>
        ) : null}
        {org.phone ? (
          <div className="mt-1.5 flex items-center justify-center gap-1.5 text-neutral-600">
            <span className="flex size-5 items-center justify-center rounded-full bg-[#2563EB] text-white">
              <Phone className="size-2.5" />
            </span>
            Phone: {org.phone}
          </div>
        ) : null} */}
        {payToEntries.length > 0 ? (
          <>
            <div className="mx-auto mt-3 h-px w-16 bg-[#2563EB] print:mt-2" />
            <div className="mt-3 text-[11px] font-semibold tracking-wide text-[#2563EB] uppercase print:mt-2">
              Pay to
            </div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-x-4 gap-y-0.5 text-neutral-600">
              {payToEntries.map((entry) => (
                <div key={entry.label}>
                  {entry.label}:{" "}
                  <span className="font-bold text-[#0B1F4B]">
                    {entry.value}
                  </span>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}
