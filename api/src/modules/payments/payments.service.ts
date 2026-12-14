import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  AuditAction,
  InvoiceStatus,
  Prisma,
  StoreType,
  UserRole,
} from "@prisma/client";
import { CurrentUserPayload } from "../../common/decorators/current-user.decorator";
import { MUTATION_TRANSACTION_OPTIONS } from "../../common/constants/prisma-transaction.constants";
import { assertBillingEnabled } from "../../common/utils/require-billing-enabled.util";
import {
  assertBillingAllowedForBranch,
  billingSaleScopeOf,
  creditBranchStoreIdOf,
} from "../../common/utils/credit-branch.util";
import { requireOrganizationId } from "../../common/utils/require-organization-id.util";
import { withOrganizationId } from "../../common/utils/with-organization-id.util";
import { toMoneyNumber } from "../../common/utils/money.util";
import { PrismaService } from "../../prisma/prisma.service";
import { PaginatedResult } from "../stores/stores.service";
import { CreatePaymentDto } from "./dto/create-payment.dto";
import { PaymentQueryDto } from "./dto/payment-query.dto";
import { ReversePaymentDto } from "./dto/reverse-payment.dto";

// The branch a payment belongs to (a credit branch's customer), for the Branch column.
const invoiceBranch = {
  sale: { select: { store: { select: { id: true, name: true } } } },
} as const;

const paymentInclude = {
  invoice: {
    select: {
      id: true,
      numberLabel: true,
      total: true,
      paidAmount: true,
      ...invoiceBranch,
    },
  },
  customer: { select: { id: true, name: true } },
  recordedBy: { select: { id: true, name: true, email: true } },
  reversedBy: { select: { id: true, name: true } },
} satisfies Prisma.PaymentInclude;

export type PaymentWithDetails = Prisma.PaymentGetPayload<{
  include: typeof paymentInclude;
}>;

/** The list's id for money taken at the sale, which has no payment row. */
const SALE_ENTRY_PREFIX = "sale_";

const PAYMENT_CHANGED = "This payment has just changed. Reload and try again";

interface ReversalMark {
  reversedAt: Date;
  reversedById: string;
  reversalReason: string;
  organizationId: string;
}

function amountToReverse(
  requested: number | undefined,
  paid: Prisma.Decimal,
): Prisma.Decimal {
  const amount = requested === undefined ? paid : new Prisma.Decimal(requested);
  if (amount.greaterThan(paid)) {
    throw new BadRequestException(
      `Only ${paid.toFixed(2)} of this payment can be reversed`,
    );
  }
  return amount;
}

function invoiceStatusFor(paid: number, total: number): InvoiceStatus {
  if (paid >= total) return InvoiceStatus.paid;
  return paid > 0 ? InvoiceStatus.partial : InvoiceStatus.unpaid;
}

/** A real standalone payment row. */
export type StandalonePaymentEntry = PaymentWithDetails & {
  source: "payment";
};

/** A virtual entry synthesised from invoice.paidAtSale — no payment row exists. */
export interface SaleCollectionEntry {
  source: "sale";
  /** Prefixed with "sale_" so it is unique alongside real payment ids. */
  id: string;
  invoiceId: string;
  customerId: string | null;
  amount: Prisma.Decimal;
  paidAt: Date;
  note: null;
  recordedById: null;
  createdAt: Date;
  invoice: {
    id: string;
    numberLabel: string;
    total: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    sale: { store: { id: string; name: string } };
  };
  customer: { id: string; name: string } | null;
  recordedBy: null;
  reversedAt: null;
  reversedBy: null;
  reversalReason: null;
}

export type CollectionEntry = StandalonePaymentEntry | SaleCollectionEntry;

/** A row in the list; `reversedPart` is what has been taken back from it. */
export type ListedCollectionEntry = CollectionEntry & { reversedPart: number };

/**
 * The same for every part of one payment: a part reversal copies the original's
 * invoice and creation time, and money taken at the sale uses the invoice's.
 */
const originalOf = (entry: CollectionEntry) =>
  `${entry.invoiceId}:${entry.createdAt.getTime()}`;

/** Lets what is left of a part-reversed payment say what it was. */
function withReversedParts(
  entries: CollectionEntry[],
): ListedCollectionEntry[] {
  const reversed = new Map<string, number>();
  for (const entry of entries) {
    if (!entry.reversedAt) continue;
    const key = originalOf(entry);
    reversed.set(
      key,
      toMoneyNumber((reversed.get(key) ?? 0) + Number(entry.amount)),
    );
  }
  return entries.map((entry) => ({
    ...entry,
    reversedPart: entry.reversedAt ? 0 : (reversed.get(originalOf(entry)) ?? 0),
  }));
}

@Injectable()
export class PaymentsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    query: PaymentQueryDto,
    user: CurrentUserPayload,
  ): Promise<PaginatedResult<ListedCollectionEntry>> {
    const organizationId = requireOrganizationId(user);
    await assertBillingEnabled(this.prisma, organizationId);
    await assertBillingAllowedForBranch(this.prisma, user);
    // A credit branch manager only sees their own branch's money; an admin
    // sees the organization's own, or one credit branch's when they pick it.
    const saleScope = await billingSaleScopeOf(
      this.prisma,
      user,
      query.storeId,
    );

    const { page, limit } = query;
    const skip = (page - 1) * limit;

    const paymentWhere: Prisma.PaymentWhereInput = {
      invoice: { sale: saleScope },
      ...(query.customerId ? { customerId: query.customerId } : undefined),
      ...(query.invoiceId ? { invoiceId: query.invoiceId } : undefined),
    };

    // Invoice filter: same customer/invoice scope, but only rows where
    // paidAtSale > 0 (sale-time collections that have no payment row).
    const invoiceWhere: Prisma.InvoiceWhereInput = {
      paidAtSale: { gt: 0 },
      sale: saleScope,
      ...(query.customerId ? { customerId: query.customerId } : undefined),
      ...(query.invoiceId ? { id: query.invoiceId } : undefined),
    };

    const [payments, saleInvoices] = await Promise.all([
      this.prisma.payment.findMany({
        where: paymentWhere,
        orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
        include: paymentInclude,
      }),
      this.prisma.invoice.findMany({
        where: invoiceWhere,
        select: {
          id: true,
          numberLabel: true,
          total: true,
          paidAmount: true,
          paidAtSale: true,
          issuedAt: true,
          customerId: true,
          customer: { select: { id: true, name: true } },
          ...invoiceBranch,
        },
        orderBy: { issuedAt: "desc" },
      }),
    ]);

    // Build unified collection list
    const paymentEntries: CollectionEntry[] = payments.map((p) => ({
      ...p,
      source: "payment" as const,
    }));

    const saleEntries: CollectionEntry[] = saleInvoices.map(
      (inv): SaleCollectionEntry => ({
        source: "sale",
        id: `sale_${inv.id}`,
        invoiceId: inv.id,
        customerId: inv.customerId,
        amount: inv.paidAtSale,
        paidAt: inv.issuedAt,
        note: null,
        recordedById: null,
        createdAt: inv.issuedAt,
        invoice: {
          id: inv.id,
          numberLabel: inv.numberLabel,
          total: inv.total,
          paidAmount: inv.paidAmount,
          sale: inv.sale,
        },
        customer: inv.customer,
        recordedBy: null,
        reversedAt: null,
        reversedBy: null,
        reversalReason: null,
      }),
    );

    // Sort by when the entry was recorded (createdAt) newest first.
    // Using createdAt rather than paidAt avoids sale entries — whose paidAt is
    // invoice.issuedAt (an intra-day timestamp) — sorting ahead of standalone
    // payments whose paidAt is midnight of the selected date.
    // Wrap with new Date() to normalise across both Prisma query result types.
    const all = [...paymentEntries, ...saleEntries].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );

    const total = all.length;
    const data = withReversedParts(all).slice(skip, skip + limit);

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async create(
    dto: CreatePaymentDto,
    user: CurrentUserPayload,
  ): Promise<PaymentWithDetails> {
    const organizationId = requireOrganizationId(user);
    await assertBillingEnabled(this.prisma, organizationId);
    await assertBillingAllowedForBranch(this.prisma, user);
    const branchStoreId = await creditBranchStoreIdOf(this.prisma, user);

    const amount = toMoneyNumber(dto.amount);
    if (amount <= 0) {
      throw new BadRequestException("Amount must be positive");
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id: dto.customerId },
    });
    // A credit branch manager can only take payments from their own customers.
    if (!customer || (branchStoreId && customer.storeId !== branchStoreId)) {
      throw new NotFoundException(
        `Customer with id "${dto.customerId}" not found`,
      );
    }
    // The organization can look at a credit branch's money but not record it:
    // the branch's own manager does that.
    if (user.role === UserRole.admin && customer.storeId) {
      throw new ForbiddenException(
        "Payments from a credit branch's customers are recorded by the branch",
      );
    }

    const paidAt = new Date(dto.paidAt);
    if (Number.isNaN(paidAt.getTime())) {
      throw new BadRequestException("paidAt must be a valid date");
    }

    const paymentId = await this.prisma.$transaction(async (tx) => {
      const invoice = await this.resolveTargetInvoice(
        tx,
        dto.customerId,
        dto.invoiceId,
        branchStoreId,
      );

      const remaining = Number(invoice.total) - Number(invoice.paidAmount);
      if (amount > remaining + 0.001) {
        throw new BadRequestException(
          `Payment exceeds invoice remainder: ${remaining.toFixed(2)} left on ${invoice.numberLabel}`,
        );
      }

      return this.recordPaymentInTransaction(tx, {
        organizationId,
        userId: user.id,
        invoiceId: invoice.id,
        customerId: dto.customerId,
        invoiceNumberLabel: invoice.numberLabel,
        amount,
        paidAt,
        note: dto.note?.trim() || null,
      });
    }, MUTATION_TRANSACTION_OPTIONS);

    return this.prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: paymentInclude,
    });
  }

  /**
   * Undo all or part of a payment entered by mistake, so the invoice owes it
   * again. Nothing is deleted: the reversed amount is kept as a marked row, and
   * a part reversal leaves the rest on the original. Money taken at the sale has
   * no row of its own, so its reversed row is created here.
   */
  async reverse(
    id: string,
    dto: ReversePaymentDto,
    user: CurrentUserPayload,
  ): Promise<PaymentWithDetails> {
    const organizationId = requireOrganizationId(user);
    await assertBillingEnabled(this.prisma, organizationId);
    await assertBillingAllowedForBranch(this.prisma, user);
    const branchStoreId = await creditBranchStoreIdOf(this.prisma, user);
    if (user.role === UserRole.branch_manager && !branchStoreId) {
      throw new ForbiddenException("Only an admin can reverse this payment");
    }
    // Same rule as recording: each side handles only its own money.
    const ownSales: Prisma.SaleWhereInput = branchStoreId
      ? { storeId: branchStoreId }
      : { store: { type: { not: StoreType.credit } } };
    const reversal = {
      reversedAt: new Date(),
      reversedById: user.id,
      reversalReason: dto.reason,
    };

    const paymentId = await this.prisma.$transaction(async (tx) => {
      const reversed = id.startsWith(SALE_ENTRY_PREFIX)
        ? await this.reverseSaleCollection(
            tx,
            id.slice(SALE_ENTRY_PREFIX.length),
            ownSales,
            dto.amount,
            { ...reversal, organizationId },
          )
        : await this.reverseRecordedPayment(tx, id, ownSales, dto.amount, {
            ...reversal,
            organizationId,
          });

      // The decrement locks the invoice row until the status is written.
      const invoice = await tx.invoice.update({
        where: { id: reversed.invoiceId },
        data: { paidAmount: { decrement: reversed.amount } },
        select: { numberLabel: true, total: true, paidAmount: true },
      });
      const paidAmount = Number(invoice.paidAmount);
      const status = invoiceStatusFor(paidAmount, Number(invoice.total));
      await tx.invoice.update({
        where: { id: reversed.invoiceId },
        data: { status },
      });

      await tx.auditLog.create({
        data: {
          userId: user.id,
          organizationId,
          action: AuditAction.PAYMENT_REVERSED,
          entityType: "payment",
          entityId: reversed.id,
          oldValue: { amount: Number(reversed.amountBefore) },
          newValue: {
            id: reversed.id,
            invoiceId: reversed.invoiceId,
            invoiceNumberLabel: invoice.numberLabel,
            reason: dto.reason,
            reversedAmount: Number(reversed.amount),
            invoicePaidAmount: paidAmount,
            invoiceStatus: status,
          },
        },
      });

      return reversed.id;
    }, MUTATION_TRANSACTION_OPTIONS);

    return this.prisma.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: paymentInclude,
    });
  }

  private async reverseRecordedPayment(
    tx: Prisma.TransactionClient,
    paymentId: string,
    ownSales: Prisma.SaleWhereInput,
    requested: number | undefined,
    reversal: ReversalMark,
  ) {
    const payment = await tx.payment.findFirst({
      where: { id: paymentId, invoice: { sale: ownSales } },
    });
    if (!payment) {
      throw new NotFoundException(`Payment with id "${paymentId}" not found`);
    }
    if (payment.reversedAt) {
      throw new ConflictException("This payment has already been reversed");
    }
    const amount = amountToReverse(requested, payment.amount);
    const isWhole = amount.equals(payment.amount);
    const { organizationId, ...mark } = reversal;

    // Claim what was read, so two requests can't take the same money off twice.
    const { count } = await tx.payment.updateMany({
      where: { id: payment.id, reversedAt: null, amount: payment.amount },
      data: isWhole ? mark : { amount: { decrement: amount } },
    });
    if (count === 0) {
      throw new ConflictException(PAYMENT_CHANGED);
    }

    const reversedRow = isWhole
      ? payment
      : await tx.payment.create({
          data: withOrganizationId(
            {
              invoiceId: payment.invoiceId,
              customerId: payment.customerId,
              amount,
              paidAt: payment.paidAt,
              createdAt: payment.createdAt,
              note: payment.note,
              recordedById: payment.recordedById,
              ...mark,
            },
            organizationId,
          ),
        });
    return {
      id: reversedRow.id,
      invoiceId: payment.invoiceId,
      amount,
      amountBefore: payment.amount,
    };
  }

  private async reverseSaleCollection(
    tx: Prisma.TransactionClient,
    invoiceId: string,
    ownSales: Prisma.SaleWhereInput,
    requested: number | undefined,
    reversal: ReversalMark,
  ) {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, sale: ownSales },
      select: {
        customerId: true,
        paidAtSale: true,
        issuedAt: true,
        sale: { select: { soldById: true } },
      },
    });
    if (!invoice) {
      throw new NotFoundException("Payment not found");
    }
    if (invoice.paidAtSale.isZero()) {
      throw new ConflictException("This payment has already been reversed");
    }
    const amount = amountToReverse(requested, invoice.paidAtSale);
    const { count } = await tx.invoice.updateMany({
      where: { id: invoiceId, paidAtSale: invoice.paidAtSale },
      data: { paidAtSale: { decrement: amount } },
    });
    if (count === 0) {
      throw new ConflictException(PAYMENT_CHANGED);
    }
    const { organizationId, ...mark } = reversal;
    const { id } = await tx.payment.create({
      data: withOrganizationId(
        {
          invoiceId,
          customerId: invoice.customerId,
          amount,
          paidAt: invoice.issuedAt,
          createdAt: invoice.issuedAt,
          note: "Collected at sale",
          recordedById: invoice.sale.soldById,
          ...mark,
        },
        organizationId,
      ),
      select: { id: true },
    });
    return { id, invoiceId, amount, amountBefore: invoice.paidAtSale };
  }

  /** Sum of (total - paidAmount) across a customer's invoices. Floors at 0. */
  async getCustomerBalance(customerId: string): Promise<{
    totalBilled: number;
    totalPaid: number;
    balance: number;
    unpaidInvoiceCount: number;
  }> {
    const invoices = await this.prisma.invoice.findMany({
      where: { customerId },
      select: {
        total: true,
        paidAmount: true,
        status: true,
      },
    });

    let totalBilled = 0;
    let totalPaid = 0;
    let unpaidInvoiceCount = 0;
    for (const inv of invoices) {
      totalBilled += Number(inv.total);
      totalPaid += Number(inv.paidAmount);
      if (inv.status !== InvoiceStatus.paid) {
        unpaidInvoiceCount += 1;
      }
    }
    const balance = Math.max(0, toMoneyNumber(totalBilled - totalPaid));

    return {
      totalBilled: toMoneyNumber(totalBilled),
      totalPaid: toMoneyNumber(totalPaid),
      balance,
      unpaidInvoiceCount,
    };
  }

  /**
   * Record a payment inside an existing transaction. Used by:
   *   - standalone POST /payments (this service's create)
   *   - "amount paid now" at sale time (sales service, same tx as the sale)
   * Caller must have already validated the amount ≤ invoice remainder.
   */
  async recordPaymentInTransaction(
    tx: Prisma.TransactionClient,
    params: {
      organizationId: string;
      userId: string;
      invoiceId: string;
      customerId: string | null;
      invoiceNumberLabel: string;
      amount: number;
      paidAt: Date;
      note?: string | null;
    },
  ): Promise<string> {
    const payment = await tx.payment.create({
      data: withOrganizationId(
        {
          invoiceId: params.invoiceId,
          customerId: params.customerId ?? null,
          amount: params.amount,
          paidAt: params.paidAt,
          note: params.note ?? null,
          recordedById: params.userId,
        },
        params.organizationId,
      ),
    });

    const invoiceAfter = await tx.invoice.findUniqueOrThrow({
      where: { id: params.invoiceId },
      select: { total: true, paidAmount: true },
    });
    const newPaid = toMoneyNumber(
      Number(invoiceAfter.paidAmount) + params.amount,
    );
    const total = Number(invoiceAfter.total);
    const status = invoiceStatusFor(newPaid, total);

    await tx.invoice.update({
      where: { id: params.invoiceId },
      data: { paidAmount: newPaid, status },
    });

    await tx.auditLog.create({
      data: {
        userId: params.userId,
        organizationId: params.organizationId,
        action: AuditAction.PAYMENT_RECORDED,
        entityType: "payment",
        entityId: payment.id,
        oldValue: Prisma.JsonNull,
        newValue: {
          id: payment.id,
          invoiceId: params.invoiceId,
          invoiceNumberLabel: params.invoiceNumberLabel,
          customerId: params.customerId,
          amount: params.amount,
          invoicePaidAmount: newPaid,
          invoiceStatus: status,
        },
      },
    });

    return payment.id;
  }

  private async resolveTargetInvoice(
    tx: Prisma.TransactionClient,
    customerId: string,
    invoiceId?: string,
    branchStoreId?: string | null,
  ) {
    // Only ever consider invoices from the caller's own branch, if they have one.
    const ownBranch = branchStoreId
      ? { sale: { storeId: branchStoreId } }
      : undefined;

    if (invoiceId) {
      const invoice = await tx.invoice.findFirst({
        where: { id: invoiceId, ...ownBranch },
        select: {
          id: true,
          customerId: true,
          numberLabel: true,
          total: true,
          paidAmount: true,
          status: true,
        },
      });
      if (!invoice) {
        throw new NotFoundException(`Invoice with id "${invoiceId}" not found`);
      }
      if (invoice.customerId !== customerId) {
        throw new BadRequestException(
          "Invoice does not belong to the selected customer",
        );
      }
      if (invoice.status === InvoiceStatus.paid) {
        throw new BadRequestException(
          `Invoice ${invoice.numberLabel} is already fully paid`,
        );
      }
      return invoice;
    }

    // Default: oldest unpaid invoice for this customer.
    const oldest = await tx.invoice.findFirst({
      where: {
        customerId,
        status: { in: ["unpaid", "partial"] },
        ...ownBranch,
      },
      orderBy: [{ number: "asc" }],
      select: {
        id: true,
        customerId: true,
        numberLabel: true,
        total: true,
        paidAmount: true,
        status: true,
      },
    });
    if (!oldest) {
      throw new BadRequestException(
        "This customer has no unpaid invoice to apply the payment to",
      );
    }
    return oldest;
  }
}

export type CustomerStatementRow =
  | {
      kind: "invoice";
      date: string;
      reference: string;
      description: string;
      charge: number;
      payment: null;
      balance: number;
    }
  | {
      kind: "payment";
      date: string;
      reference: string;
      description: string;
      charge: null;
      payment: number;
      balance: number;
    };
