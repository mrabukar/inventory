import { Prisma } from "@prisma/client";
import { toMoneyNumber } from "../../common/utils/money.util";

export type DiscountShares = Record<string, number>;

/**
 * A corrected quantity shrinks the lines' later discounts with it, so what each
 * discount took from those lines has to shrink too.
 */
export async function rescaleInvoiceDiscounts(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  changes: {
    line: { id: string; quantitySold: number };
    correctedQuantity: number;
  }[],
): Promise<void> {
  const discounts = await tx.invoiceDiscount.findMany({
    where: { invoiceId, status: "applied" },
  });
  for (const discount of discounts) {
    const shares = { ...(discount.shares as DiscountShares) };
    for (const { line, correctedQuantity } of changes) {
      if (!shares[line.id]) continue;
      shares[line.id] = toMoneyNumber(
        (shares[line.id] * correctedQuantity) / line.quantitySold,
      );
    }
    const amount = toMoneyNumber(
      Object.values(shares).reduce((sum, value) => sum + value, 0),
    );
    await tx.invoiceDiscount.update({
      where: { id: discount.id },
      data: { shares, amount },
    });
  }
}
