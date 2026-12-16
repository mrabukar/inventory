import {
  priceSale,
  rescaleLine,
  type DiscountLine,
} from "./sale-discount.util";

const stand: DiscountLine = {
  name: "Display stand",
  quantity: 6,
  unitPrice: 33,
  unitCost: 28,
};
const charger: DiscountLine = {
  name: "Charger",
  quantity: 2,
  unitPrice: 10,
  unitCost: 6,
};

describe("priceSale", () => {
  it("leaves a sale without discounts at list price", () => {
    expect(priceSale([stand, charger]).total).toBe(218);
  });

  it.each([
    [{ type: "amount", value: 18 } as const, 18],
    [{ type: "each", value: 3 } as const, 18],
    [{ type: "percent", value: 10 } as const, 19.8],
  ])("takes %o off one item", (discount, off) => {
    const { lines, total } = priceSale([{ ...stand, discount }]);
    expect(lines[0].itemDiscount).toBe(off);
    expect(total).toBe(198 - off);
  });

  it("shares a sale discount over the items by value", () => {
    const result = priceSale(
      [{ ...stand, discount: { type: "percent", value: 10 } }, charger],
      { type: "amount", value: 8.2 },
    );
    expect(result.lines.map((l) => l.saleDiscountShare)).toEqual([7.37, 0.83]);
    expect(result.lines.map((l) => l.lineTotal)).toEqual([170.83, 19.17]);
    expect(result.total).toBe(190);
  });

  it("moves the rest to other items when one reaches its cost", () => {
    const thin = { ...stand, unitCost: 32.9 };
    const result = priceSale([thin, charger], { type: "amount", value: 8 });
    expect(result.lines.map((l) => l.saleDiscountShare)).toEqual([0.6, 7.4]);
    expect(result.total).toBe(210);
  });

  it("splits cents so they add up", () => {
    const one = { name: "A", quantity: 1, unitPrice: 10, unitCost: 0 };
    const result = priceSale([one, one, one], { type: "amount", value: 1 });
    expect(
      result.lines.reduce((sum, l) => sum + l.saleDiscountShare * 100, 0),
    ).toBeCloseTo(100);
    expect(result.total).toBe(29);
  });

  it("never takes an item below cost", () => {
    expect(() =>
      priceSale([{ ...stand, discount: { type: "percent", value: 20 } }]),
    ).toThrow("The most you can take off Display stand is $30 (15.1%)");
  });

  it("never takes the whole sale below cost", () => {
    expect(() =>
      priceSale([stand, charger], { type: "amount", value: 38.01 }),
    ).toThrow("The most you can take off this sale is $38");
    expect(
      priceSale([stand, charger], { type: "amount", value: 38 }).total,
    ).toBe(180);
  });

  it("refuses any discount on an item already at cost", () => {
    expect(() =>
      priceSale([
        { ...stand, unitCost: 33, discount: { type: "amount", value: 1 } },
      ]),
    ).toThrow("can't be discounted");
  });

  it("refuses more than 100% and a per-unit sale discount", () => {
    expect(() => priceSale([stand], { type: "percent", value: 101 })).toThrow(
      "100%",
    );
    expect(() => priceSale([stand], { type: "each", value: 1 })).toThrow();
  });
});

describe("rescaleLine", () => {
  it("keeps the discount in step with a corrected quantity", () => {
    expect(
      rescaleLine({
        oldQuantity: 6,
        newQuantity: 4,
        unitPrice: 33,
        unitCost: 28,
        itemDiscount: 19.8,
        saleDiscountShare: 0,
      }),
    ).toEqual({
      itemDiscount: 13.2,
      saleDiscountShare: 0,
      laterDiscountShare: 0,
      lineTotal: 118.8,
    });
  });
});
