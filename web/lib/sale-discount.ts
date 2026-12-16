/**
 * Discounts on a sale, for the preview on screen. The API applies the same rules
 * and has the last word: keep this in step with
 * api/src/modules/sales/sale-discount.util.ts.
 */
export type DiscountType = "amount" | "each" | "percent";

export interface Discount {
  type: DiscountType;
  value: number;
}

export interface DiscountLine {
  name: string;
  quantity: number;
  unitPrice: number;
  /** No discount may take a line below this cost per unit. */
  unitCost: number;
  discount?: Discount;
}

export interface PricedLine {
  itemDiscount: number;
  saleDiscountShare: number;
  lineTotal: number;
}

/** A discount that can't be given; the message is meant for the seller. */
export class DiscountError extends Error {}

const toCents = (value: number) => Math.round(value * 100);
const fromCents = (cents: number) => cents / 100;
const money = (cents: number) =>
  `$${fromCents(cents).toFixed(2).replace(/\.00$/, "")}`;

function discountCents(
  discount: Discount,
  base: number,
  quantity: number,
): number {
  if (!(discount.value > 0)) return 0;
  if (discount.type === "percent") {
    if (discount.value > 100) {
      throw new DiscountError("A discount can't be more than 100%");
    }
    return Math.round((base * discount.value) / 100);
  }
  const cents = toCents(discount.value);
  return discount.type === "each" ? cents * quantity : cents;
}

/** "The most you can take off X is $30 (15%)." */
function tooMuch(what: string, room: number, base: number): DiscountError {
  if (room <= 0) {
    return new DiscountError(
      `${what} can't be discounted: it is already at or below cost`,
    );
  }
  const percent = Math.floor((room / base) * 1000) / 10;
  return new DiscountError(
    `The most you can take off ${what} is ${money(room)} (${percent}%)`,
  );
}

/**
 * Splits `total` cents over lines by their value, never giving a line more
 * than its room above cost. Callers make sure `total` fits in the rooms.
 */
function share(total: number, values: number[], rooms: number[]): number[] {
  const shares = values.map(() => 0);
  let left = total;
  while (left > 0) {
    const open = values
      .map((_, i) => i)
      .filter((i) => shares[i] < rooms[i] && values[i] > 0);
    if (open.length === 0) break;
    const weight = open.reduce((sum, i) => sum + values[i], 0);
    const exact = open.map((i) => ({ i, part: (left * values[i]) / weight }));
    let given = 0;
    for (const { i, part } of exact) {
      const add = Math.min(Math.floor(part), rooms[i] - shares[i]);
      shares[i] += add;
      given += add;
    }
    // Cents lost to rounding down go to the largest fractions first.
    let spare = left - given;
    const byFraction = [...exact].sort((a, b) => (b.part % 1) - (a.part % 1));
    for (const { i } of byFraction) {
      if (spare === 0) break;
      if (shares[i] >= rooms[i]) continue;
      shares[i] += 1;
      spare -= 1;
    }
    left = spare;
  }
  return shares;
}

export function priceSale(
  lines: DiscountLine[],
  saleDiscount?: Discount,
): { lines: PricedLine[]; saleDiscount: number; total: number } {
  const priced = lines.map((line) => {
    const gross = toCents(line.unitPrice) * line.quantity;
    const cost = toCents(line.unitCost) * line.quantity;
    const item = line.discount
      ? discountCents(line.discount, gross, line.quantity)
      : 0;
    if (item > 0 && item > gross - cost) {
      throw tooMuch(line.name, gross - cost, gross);
    }
    const net = gross - item;
    return { item, net, room: Math.max(0, net - cost) };
  });

  const subtotal = priced.reduce((sum, line) => sum + line.net, 0);
  if (saleDiscount?.type === "each") {
    throw new DiscountError("A sale discount is an amount or a percentage");
  }
  const onSale = saleDiscount ? discountCents(saleDiscount, subtotal, 1) : 0;
  const room = priced.reduce((sum, line) => sum + line.room, 0);
  if (onSale > room) {
    throw tooMuch("this sale", room, subtotal);
  }

  const shares = share(
    onSale,
    priced.map((line) => line.net),
    priced.map((line) => line.room),
  );

  return {
    lines: priced.map((line, i) => ({
      itemDiscount: fromCents(line.item),
      saleDiscountShare: fromCents(shares[i]),
      lineTotal: fromCents(line.net - shares[i]),
    })),
    saleDiscount: fromCents(onSale),
    total: fromCents(subtotal - onSale),
  };
}

/** The same line at a corrected quantity: its discounts follow the quantity. */
export function rescaleLine(line: {
  oldQuantity: number;
  newQuantity: number;
  unitPrice: number;
  unitCost: number;
  itemDiscount: number;
  saleDiscountShare: number;
  laterDiscountShare?: number;
}): PricedLine {
  const scale = (value: number) =>
    Math.round((toCents(value) * line.newQuantity) / line.oldQuantity);
  const gross = toCents(line.unitPrice) * line.newQuantity;
  const room = Math.max(0, gross - toCents(line.unitCost) * line.newQuantity);
  // Rounding must not push a discounted line under cost.
  const item = Math.min(scale(line.itemDiscount), room);
  const onSale = Math.min(scale(line.saleDiscountShare), room - item);
  return {
    itemDiscount: fromCents(item),
    saleDiscountShare: fromCents(onSale),
    lineTotal: fromCents(
      gross -
        item -
        onSale -
        Math.min(scale(line.laterDiscountShare ?? 0), room - item - onSale),
    ),
  };
}

/** What a sale or invoice shows: list subtotal, item discounts, sale discount. */
export function saleBreakdown(sale: {
  items: {
    quantitySold: number;
    unitPrice: number | string;
    itemDiscount?: number | string;
  }[];
  saleDiscount?: number | string;
  laterDiscount?: number | string;
}) {
  const list = sale.items.reduce(
    (sum, item) => sum + toCents(Number(item.unitPrice)) * item.quantitySold,
    0,
  );
  const items = sale.items.reduce(
    (sum, item) => sum + toCents(Number(item.itemDiscount ?? 0)),
    0,
  );
  const onSale = toCents(Number(sale.saleDiscount ?? 0));
  return {
    /** After item discounts, before the discount on the whole sale. */
    subtotal: fromCents(list - items),
    itemDiscounts: fromCents(items),
    saleDiscount: fromCents(onSale),
    laterDiscount: fromCents(toCents(Number(sale.laterDiscount ?? 0))),
  };
}

/** A line's amount after its own discount, as listed on the invoice. */
export function itemAmount(item: {
  quantitySold: number;
  unitPrice: number | string;
  itemDiscount?: number | string;
}): number {
  return fromCents(
    toCents(Number(item.unitPrice)) * item.quantitySold -
      toCents(Number(item.itemDiscount ?? 0)),
  );
}
