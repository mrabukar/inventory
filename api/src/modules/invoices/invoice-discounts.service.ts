import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  AuditAction,
  InvoiceDiscount,
  InvoiceStatus,
  Prisma,
  StoreType,
  UserRole,
} from "@prisma/client";
import { MUTATION_TRANSACTION_OPTIONS } from "../../common/constants/prisma-transaction.constants";
import { CurrentUserPayload } from "../../common/decorators/current-user.decorator";
import {
  ALL_BRANCHES,
  assertBillingAllowedForBranch,
  creditBranchStoreIdOf,
} from "../../common/utils/credit-branch.util";
import { toMoneyNumber } from "../../common/utils/money.util";
import { assertBillingEnabled } from "../../common/utils/require-billing-enabled.util";
import { requireOrganizationId } from "../../common/utils/require-organization-id.util";
import { withOrganizationId } from "../../common/utils/with-organization-id.util";
import { PrismaService } from "../../prisma/prisma.service";
import {
  DiscountError,
  spreadLaterDiscount,
} from "../sales/sale-discount.util";
import { CreateInvoiceDiscountDto } from "./dto/invoice-discount.dto";
import { DiscountShares } from "./rescale-invoice-discounts";

const CHANGED = "This discount has just changed. Reload and try again";

const money = (value: number) => `$${value.toFixed(2).replace(/\.00$/, "")}`;

const pendingInclude = {
  requestedBy: { select: { id: true, name: true } },
  invoice: {
    select: {
      id: true,
      numberLabel: true,
      total: true,
      paidAmount: true,
      customer: { select: { id: true, name: true } },
      sale: { select: { store: { select: { id: true, name: true } } } },
    },
  },
} satisfies Prisma.InvoiceDiscountInclude;

type Tx = Prisma.TransactionClient;

@Injectable()
export class InvoiceDiscountsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * A direct-sales admin's discount applies at once; a credit branch
   * manager's waits for the admin, and changes nothing until then.
   */
  async create(
    invoiceId: string,
    dto: CreateInvoiceDiscountDto,
    user: CurrentUserPayload,
  ): Promise<InvoiceDiscount> {
    const { organizationId, branchStoreId } = await this.giverOf(user);
    const invoice = await this.ownInvoice(invoiceId, branchStoreId);
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException("Say why the discount is being given");
    }

    return this.prisma.$transaction(async (tx) => {
      const { due } = await this.lockInvoice(tx, invoice.id);
      if (due <= 0) {
        throw new BadRequestException(
          "A fully paid invoice can't be discounted",
        );
      }
      const amount =
        dto.type === "percent"
          ? toMoneyNumber((due * dto.value) / 100)
          : toMoneyNumber(dto.value);
      if (amount <= 0 || amount > due) {
        throw new BadRequestException(
          `The discount can't be more than the ${money(due)} still owed`,
        );
      }
      const waiting = await tx.invoiceDiscount.count({
        where: { invoiceId: invoice.id, status: "pending" },
      });
      if (waiting > 0) {
        throw new ConflictException(
          "This invoice already has a discount waiting for approval",
        );
      }
      // Refuses a discount below cost now, not only when it is approved.
      const shares = await this.sharesFor(tx, invoice.saleId, amount);

      const needsApproval = branchStoreId !== null;
      const discount = await tx.invoiceDiscount.create({
        data: withOrganizationId(
          {
            invoiceId: invoice.id,
            status: needsApproval ? ("pending" as const) : ("applied" as const),
            type: dto.type,
            value: dto.value,
            amount,
            reason,
            requestedById: user.id,
          },
          organizationId,
        ),
      });
      if (!needsApproval) {
        await this.apply(tx, discount.id, invoice, shares, amount);
      }
      await this.audit(
        tx,
        user,
        needsApproval
          ? AuditAction.DISCOUNT_REQUESTED
          : AuditAction.DISCOUNT_APPLIED,
        discount.id,
        { invoiceNumberLabel: invoice.numberLabel, amount, reason },
      );
      return tx.invoiceDiscount.findFirstOrThrow({
        where: { id: discount.id },
      });
    }, MUTATION_TRANSACTION_OPTIONS);
  }

  async approve(
    id: string,
    user: CurrentUserPayload,
  ): Promise<InvoiceDiscount> {
    requireOrganizationId(user);
    const discount = await this.findDiscount(id);
    const invoice = await this.prisma.invoice.findFirstOrThrow({
      where: { id: discount.invoiceId },
      select: { id: true, saleId: true, numberLabel: true },
    });

    return this.prisma.$transaction(async (tx) => {
      await this.claim(tx, id, "pending", {
        status: "applied",
        reviewedById: user.id,
        reviewedAt: new Date(),
      });
      const { due } = await this.lockInvoice(tx, invoice.id);
      const amount = toMoneyNumber(discount.amount);
      if (amount > due) {
        throw new BadRequestException(
          `The customer now owes only ${money(due)}. Ask the branch for a smaller discount`,
        );
      }
      const shares = await this.sharesFor(tx, invoice.saleId, amount);
      await this.apply(tx, id, invoice, shares, amount);
      await this.audit(tx, user, AuditAction.DISCOUNT_APPLIED, id, {
        invoiceNumberLabel: invoice.numberLabel,
        amount,
      });
      return tx.invoiceDiscount.findFirstOrThrow({ where: { id } });
    }, MUTATION_TRANSACTION_OPTIONS);
  }

  async reject(
    id: string,
    reason: string,
    user: CurrentUserPayload,
  ): Promise<InvoiceDiscount> {
    requireOrganizationId(user);
    await this.findDiscount(id);

    return this.prisma.$transaction(async (tx) => {
      await this.claim(tx, id, "pending", {
        status: "rejected",
        reviewedById: user.id,
        reviewedAt: new Date(),
        rejectionReason: reason.trim(),
      });
      await this.audit(tx, user, AuditAction.DISCOUNT_REJECTED, id, {
        reason: reason.trim(),
      });
      return tx.invoiceDiscount.findFirstOrThrow({ where: { id } });
    }, MUTATION_TRANSACTION_OPTIONS);
  }

  /** Takes back an applied discount, or withdraws one still waiting. */
  async remove(
    id: string,
    reason: string,
    user: CurrentUserPayload,
  ): Promise<InvoiceDiscount> {
    const { branchStoreId } = await this.giverOf(user);
    const discount = await this.findDiscount(id);
    const invoice = await this.ownInvoice(discount.invoiceId, branchStoreId);
    const from = discount.status;
    if (from !== "pending" && from !== "applied") {
      throw new ConflictException(CHANGED);
    }

    return this.prisma.$transaction(async (tx) => {
      await this.claim(tx, id, from, {
        status: "removed",
        removedById: user.id,
        removedAt: new Date(),
        removalReason: reason.trim(),
      });
      if (from === "applied") {
        await this.handBack(tx, discount, invoice);
      }
      await this.audit(tx, user, AuditAction.DISCOUNT_REMOVED, id, {
        invoiceNumberLabel: invoice.numberLabel,
        amount: toMoneyNumber(discount.amount),
        reason: reason.trim(),
      });
      return tx.invoiceDiscount.findFirstOrThrow({ where: { id } });
    }, MUTATION_TRANSACTION_OPTIONS);
  }

  /** Credit branches' discounts waiting for the admin, oldest first. */
  async pending(user: CurrentUserPayload, storeId?: string) {
    requireOrganizationId(user);
    const branchId = storeId === ALL_BRANCHES ? undefined : storeId;
    return this.prisma.invoiceDiscount.findMany({
      where: {
        status: "pending",
        invoice: {
          sale: branchId
            ? { storeId: branchId }
            : { store: { type: StoreType.credit } },
        },
      },
      orderBy: { createdAt: "asc" },
      include: pendingInclude,
    });
  }

  /** Who may give or take back a discount: the side whose money it is. */
  private async giverOf(user: CurrentUserPayload) {
    const organizationId = requireOrganizationId(user);
    await assertBillingEnabled(this.prisma, organizationId);
    await assertBillingAllowedForBranch(this.prisma, user);
    const branchStoreId = await creditBranchStoreIdOf(this.prisma, user);
    if (!branchStoreId) {
      const org = await this.prisma.organization.findUniqueOrThrow({
        where: { id: organizationId },
        select: { hasStores: true },
      });
      if (user.role !== UserRole.admin || org.hasStores) {
        throw new ForbiddenException(
          "Discounts are only for direct sales and credit branches",
        );
      }
    }
    return { organizationId, branchStoreId };
  }

  private async ownInvoice(id: string, branchStoreId: string | null) {
    const invoice = await this.prisma.invoice.findFirst({
      where: { id },
      select: {
        id: true,
        saleId: true,
        numberLabel: true,
        sale: { select: { storeId: true, store: { select: { type: true } } } },
      },
    });
    // Someone else's invoice looks the same as one that doesn't exist.
    if (!invoice || (branchStoreId && invoice.sale.storeId !== branchStoreId)) {
      throw new NotFoundException(`Invoice with id "${id}" not found`);
    }
    if (!branchStoreId && invoice.sale.store.type === StoreType.credit) {
      throw new ForbiddenException(
        "Discounts on a credit branch's invoices are given by the branch",
      );
    }
    return invoice;
  }

  private async findDiscount(id: string): Promise<InvoiceDiscount> {
    const discount = await this.prisma.invoiceDiscount.findFirst({
      where: { id },
    });
    if (!discount) {
      throw new NotFoundException(`Discount with id "${id}" not found`);
    }
    return discount;
  }

  /** Moves a discount on only if nobody else has since it was read. */
  private async claim(
    tx: Tx,
    id: string,
    from: "pending" | "applied",
    data: Prisma.InvoiceDiscountUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.invoiceDiscount.updateMany({
      where: { id, status: from },
      data,
    });
    if (count === 0) {
      throw new ConflictException(CHANGED);
    }
  }

  /** Holds the invoice row, so a payment can't move the balance under us. */
  private async lockInvoice(tx: Tx, id: string) {
    const invoice = await tx.invoice.update({
      where: { id },
      data: { total: { increment: 0 } },
      select: { total: true, paidAmount: true },
    });
    return {
      due: toMoneyNumber(invoice.total.minus(invoice.paidAmount)),
    };
  }

  private async sharesFor(
    tx: Tx,
    saleId: string,
    amount: number,
  ): Promise<DiscountShares> {
    const items = await tx.saleItem.findMany({
      where: { saleId },
      orderBy: { createdAt: "asc" },
    });
    try {
      const parts = spreadLaterDiscount(
        items.map((item) => ({
          lineTotal: Number(item.lineTotal),
          cost: Number(item.unitPurchasePrice) * item.quantitySold,
        })),
        amount,
      );
      return Object.fromEntries(items.map((item, i) => [item.id, parts[i]]));
    } catch (error) {
      if (error instanceof DiscountError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  /** Revenue and profit follow the lines; the balance follows the invoice. */
  private async apply(
    tx: Tx,
    id: string,
    invoice: { id: string; saleId: string },
    shares: DiscountShares,
    amount: number,
  ): Promise<void> {
    await tx.invoiceDiscount.update({ where: { id }, data: { shares } });
    await this.moveMoney(tx, invoice, shares, amount);
  }

  private async handBack(
    tx: Tx,
    discount: InvoiceDiscount,
    invoice: { id: string; saleId: string },
  ): Promise<void> {
    const shares = discount.shares as DiscountShares;
    const back = Object.fromEntries(
      Object.entries(shares).map(([itemId, value]) => [itemId, -value]),
    );
    await this.moveMoney(tx, invoice, back, -toMoneyNumber(discount.amount));
  }

  private async moveMoney(
    tx: Tx,
    invoice: { id: string; saleId: string },
    shares: DiscountShares,
    amount: number,
  ): Promise<void> {
    for (const [itemId, value] of Object.entries(shares)) {
      if (!value) continue;
      await tx.saleItem.update({
        where: { id: itemId },
        data: {
          laterDiscountShare: { increment: value },
          lineTotal: { decrement: value },
        },
      });
    }
    await tx.sale.update({
      where: { id: invoice.saleId },
      data: {
        totalAmount: { decrement: amount },
        laterDiscount: { increment: amount },
      },
    });
    const updated = await tx.invoice.update({
      where: { id: invoice.id },
      data: { total: { decrement: amount } },
      select: { total: true, paidAmount: true },
    });
    const status = updated.paidAmount.gte(updated.total)
      ? InvoiceStatus.paid
      : updated.paidAmount.gt(0)
        ? InvoiceStatus.partial
        : InvoiceStatus.unpaid;
    await tx.invoice.update({ where: { id: invoice.id }, data: { status } });
  }

  private async audit(
    tx: Tx,
    user: CurrentUserPayload,
    action: AuditAction,
    entityId: string,
    newValue: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.auditLog.create({
      data: {
        userId: user.id,
        organizationId: requireOrganizationId(user),
        action,
        entityType: "invoice_discount",
        entityId,
        oldValue: Prisma.JsonNull,
        newValue,
      },
    });
  }
}
