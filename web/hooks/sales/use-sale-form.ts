"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  NO_DISCOUNT,
  typedDiscount,
  type DiscountDraft,
} from "@/components/sales/discount-field";
import { useInventory } from "@/hooks/inventory/use-inventory";
import { useCreateSale } from "@/hooks/sales/use-create-sale";
import { usePriceFloors } from "@/hooks/sales/use-price-floors";
import { useCustomers } from "@/hooks/customers/use-customers";
import {
  useCreateSaleLocation,
  useSaleLocations,
} from "@/hooks/sale-locations/use-sale-locations";
import { todayYmd } from "@/lib/filters/dates";
import { toNumber } from "@/lib/reports/format";
import { fmt } from "@/lib/utils";
import { billingAppliesTo } from "@/lib/credit-branch";
import { DiscountError, priceSale, type Discount } from "@/lib/sale-discount";
import { useAppStore } from "@/store/app";
import type { Inventory } from "@/types/inventory/inventory";

export interface LineRow {
  key: number;
  productId?: string;
  /** The stock row as picked, so a later search can't drop it from the sale. */
  stock?: Inventory;
  qty: string;
  discount: DiscountDraft;
}

/** "part" is a typed amount; "full" and "nothing" follow the total. */
export type Payment = "full" | "part" | "nothing";

let nextKey = 1;
export const newRow = (stock?: Inventory, qty = ""): LineRow => ({
  key: nextKey++,
  productId: stock?.productId,
  stock,
  qty,
  discount: NO_DISCOUNT,
});

export const quantityOf = (row: LineRow) =>
  row.qty === "" ? 0 : parseInt(row.qty, 10);

/** A credit branch sells at its own price; everyone else at the product's. */
export const unitPriceOf = (stock: Inventory) =>
  toNumber(stock.sellingPrice ?? stock.product.sellingPrice);

/** Everything both sale screens share: the lines, their price and submitting. */
export function useSaleForm({
  initialRows,
  initialPayment,
}: {
  initialRows: () => LineRow[];
  initialPayment: Payment;
}) {
  const router = useRouter();
  const user = useAppStore((s) => s.user);
  const addToast = useAppStore((s) => s.addToast);
  const addErrorToast = useAppStore((s) => s.addErrorToast);
  const hasStores = user?.hasStores ?? true;
  // Credit branches sell like a standard branch: no customer, location or
  // amount paid now (CREDIT_BRANCH_BILLING is off).
  const billingEnabled = billingAppliesTo(user);
  // A credit branch is its own business, not a sale location of the
  // organization's, so it has no location to pick.
  const showLocation = billingEnabled && !user?.isCreditBranch;
  const locationLabel =
    hasStores || user?.isCreditBranch
      ? (user?.store ?? "My Store")
    : (user?.organizationName ?? "Organization");

  // Direct sales and credit branches may discount; store organizations can't.
  const canDiscount =
    !hasStores && (user?.isCreditBranch || !user?.usesCreditBranches);
  const { data: floors } = usePriceFloors(canDiscount);

  const { data, isLoading } = useInventory({ limit: 100 });
  const createSale = useCreateSale();
  const { data: customersData } = useCustomers(
    { limit: 100 },
    { enabled: billingEnabled },
  );
  const customers = useMemo(
    () => customersData?.data ?? [],
    [customersData?.data],
  );
  const { data: saleLocations } = useSaleLocations(showLocation);
  const createLocation = useCreateSaleLocation();

  const [rows, setRows] = useState<LineRow[]>(initialRows);
  const [saleDate, setSaleDate] = useState(todayYmd());
  const [note, setNote] = useState("");
  const [customerId, setCustomerId] = useState<string | undefined>();
  const [locationId, setLocationId] = useState<string | undefined>();
  const [newLocation, setNewLocation] = useState("");
  const [addingLocation, setAddingLocation] = useState(false);
  const [payment, setPayment] = useState<Payment>(initialPayment);
  const [paidNow, setPaidNow] = useState("");
  const [saleDiscount, setSaleDiscount] = useState<DiscountDraft>(NO_DISCOUNT);

  const inStock = useMemo(
    () => (data?.data ?? []).filter((row) => row.quantity > 0),
    [data],
  );

  const customerItems = useMemo(
    () =>
      customers.map((c) => ({
        value: c.id,
        label: c.phone ? `${c.name} · ${c.phone}` : c.name,
        keywords: [c.name, c.phone ?? ""],
      })),
    [customers],
  );
  const locationItems = useMemo(
    () => (saleLocations ?? []).map((l) => ({ value: l.id, label: l.name })),
    [saleLocations],
  );

  const addLocation = async () => {
    const name = newLocation.trim();
    if (!name) return;
    try {
      const created = await createLocation.mutateAsync({ name });
      setLocationId(created.id);
      setNewLocation("");
      setAddingLocation(false);
    } catch (e) {
      addErrorToast({
        title: "Failed to add location",
        sub: e instanceof Error ? e.message : "Something went wrong",
      });
    }
  };

  const rowFor = (row: LineRow) =>
    inStock.find((s) => s.productId === row.productId) ?? row.stock;

  // What the calculator needs to know about a row; null until it has a product
  // and a quantity.
  const priceLine = (row: LineRow) => {
    const inv = rowFor(row);
    const quantity = quantityOf(row);
    if (!inv || quantity < 1) return null;
    return {
      name: inv.product.name,
      quantity,
      unitPrice: unitPriceOf(inv),
      // Unknown until loaded; the API checks the floor again regardless.
      unitCost:
        floors?.find((f) => f.productId === inv.productId)?.unitCost ?? 0,
      discount: canDiscount ? typedDiscount(row.discount) : undefined,
    };
  };

  /** The price of some lines, or why their discount can't be given. */
  const quote = (
    lines: NonNullable<ReturnType<typeof priceLine>>[],
    onSale?: Discount,
  ) => {
    try {
      return { price: priceSale(lines, onSale), problem: null };
    } catch (e) {
      if (!(e instanceof DiscountError)) throw e;
      const list = lines.map((line) => ({ ...line, discount: undefined }));
      return { price: priceSale(list), problem: e.message };
    }
  };

  const itemQuote = (row: LineRow) => {
    const line = priceLine(row);
    return line ? quote([line]) : null;
  };

  // With one item, a discount on the sale would repeat the item's.
  const showSaleDiscount = canDiscount && rows.length > 1;
  const pricedLines = rows.flatMap((row) => priceLine(row) ?? []);
  const itemProblem = rows.some((row) => itemQuote(row)?.problem);
  const sale = quote(
    itemProblem
      ? pricedLines.map((line) => ({ ...line, discount: undefined }))
      : pricedLines,
    showSaleDiscount && !itemProblem
      ? (typedDiscount(saleDiscount) as Discount | undefined)
      : undefined,
  );
  const total = sale.price.total;
  const listTotal = pricedLines.reduce(
    (sum, line) => sum + line.unitPrice * line.quantity,
    0,
  );
  const discountTotal = Math.round((listTotal - total) * 100) / 100;

  const rowOver = (row: LineRow) => {
    const inv = rowFor(row);
    return Boolean(inv) && quantityOf(row) > (inv?.quantity ?? 0);
  };

  const validRows = rows.filter(
    (row) => row.productId && quantityOf(row) >= 1 && !rowOver(row),
  );

  const parsedPaid =
    payment === "full"
      ? total
      : payment === "nothing" || paidNow.trim() === ""
        ? 0
        : Number(paidNow);
  const paidNowInvalid =
    billingEnabled &&
    (Number.isNaN(parsedPaid) || parsedPaid < 0 || parsedPaid > total + 0.001);
  const balanceAfter = Math.max(0, total - (parsedPaid || 0));
  // Billing orgs require a customer whenever the sale isn't fully paid.
  const needsCustomer = billingEnabled && parsedPaid < total - 0.001;
  const canSubmit =
    validRows.length === rows.length &&
    rows.length > 0 &&
    !paidNowInvalid &&
    !itemProblem &&
    !sale.problem &&
    (!needsCustomer || Boolean(customerId));

  const updateRow = (key: number, patch: Partial<LineRow>) =>
    setRows((state) =>
      state.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    );

  const submit = async () => {
    if (!canSubmit) return;
    try {
      const created = await createSale.mutateAsync({
        items: validRows.map((row) => ({
          productId: row.productId!,
          quantitySold: parseInt(row.qty, 10),
          discount: canDiscount ? typedDiscount(row.discount) : undefined,
        })),
        saleDiscount: showSaleDiscount
          ? typedDiscount(saleDiscount)
          : undefined,
        saleDate,
        customerId: billingEnabled ? customerId : undefined,
        locationId: showLocation ? locationId : undefined,
        paidAmount: billingEnabled ? parsedPaid || 0 : undefined,
        note: note.trim() || undefined,
      });
      const units = validRows.reduce(
        (sum, row) => sum + parseInt(row.qty, 10),
        0,
      );
      const summary = `${units} unit${units === 1 ? "" : "s"} — ${fmt(total)}`;
      addToast(
        created.status === "pending"
          ? {
              title: "Sent for approval",
              sub: `${summary}. An admin will review it; you'll see the result in Sales History.`,
            }
          : { title: "Sale recorded successfully", sub: summary },
      );
      router.push(created.status === "pending" ? "/sales-history" : "/dashboard");
    } catch (e) {
      addErrorToast({
        title: "Failed to record sale",
        sub: e instanceof Error ? e.message : "Something went wrong",
      });
    }
  };

  return {
    user,
    billingEnabled,
    showLocation,
    locationLabel,
    canDiscount,
    isLoading,
    inStock,
    rows,
    setRows,
    updateRow,
    rowFor,
    rowOver,
    priceLine,
    itemQuote,
    showSaleDiscount,
    saleDiscount,
    setSaleDiscount,
    sale,
    total,
    listTotal,
    discountTotal,
    saleDate,
    setSaleDate,
    note,
    setNote,
    customerId,
    setCustomerId,
    customerItems,
    locationId,
    setLocationId,
    locationItems,
    newLocation,
    setNewLocation,
    addingLocation,
    setAddingLocation,
    addLocation,
    createLocation,
    payment,
    setPayment,
    paidNow,
    setPaidNow,
    parsedPaid,
    paidNowInvalid,
    balanceAfter,
    needsCustomer,
    canSubmit,
    createSale,
    submit,
  };
}

export type SaleForm = ReturnType<typeof useSaleForm>;
