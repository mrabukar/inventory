import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { CurrentUserPayload } from "../../common/decorators/current-user.decorator";
import { assertBillingEnabled } from "../../common/utils/require-billing-enabled.util";
import {
  assertBillingAllowedForBranch,
  billingSaleScopeOf,
  creditBranchStoreIdOf,
} from "../../common/utils/credit-branch.util";
import { requireOrganizationId } from "../../common/utils/require-organization-id.util";
import { PrismaService } from "../../prisma/prisma.service";
import { PaginatedResult } from "../stores/stores.service";
import { InvoiceQueryDto } from "./dto/invoice-query.dto";

const invoiceInclude = {
  customer: true,
  discounts: {
    orderBy: { createdAt: "asc" as const },
    include: {
      requestedBy: { select: { id: true, name: true } },
      reviewedBy: { select: { id: true, name: true } },
      removedBy: { select: { id: true, name: true } },
    },
  },
  sale: {
    include: {
      items: {
        include: { product: { include: { category: true } } },
        orderBy: { createdAt: "asc" as const },
      },
      soldBy: { select: { id: true, name: true, email: true } },
      location: true,
      // A credit branch's invoice shows the branch's own details.
      store: {
        select: {
          id: true,
          name: true,
          type: true,
          address: true,
          phone: true,
          evcNumber: true,
          edahabNumber: true,
          accountNumber: true,
          logoKey: true,
        },
      },
    },
  },
  organization: {
    select: {
      id: true,
      name: true,
      phone: true,
      evcNumber: true,
      edahabNumber: true,
      accountNumber: true,
      address: true,
      logoKey: true,
      stampKey: true,
      signatureKey: true,
    },
  },
} satisfies Prisma.InvoiceInclude;

export type InvoiceWithDetails = Prisma.InvoiceGetPayload<{
  include: typeof invoiceInclude;
}>;

@Injectable()
export class InvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(
    query: InvoiceQueryDto,
    user: CurrentUserPayload,
  ): Promise<PaginatedResult<InvoiceWithDetails>> {
    const organizationId = requireOrganizationId(user);
    await assertBillingEnabled(this.prisma, organizationId);
    await assertBillingAllowedForBranch(this.prisma, user);
    // A credit branch manager only sees their own branch's invoices; an admin
    // sees the organization's own, or one credit branch's when they pick it.
    const saleScope = await billingSaleScopeOf(
      this.prisma,
      user,
      query.storeId,
    );

    const { page, limit } = query;
    const skip = (page - 1) * limit;
    const search = typeof query.search === "string" ? query.search.trim() : "";

    const where: Prisma.InvoiceWhereInput = {
      sale: saleScope,
      ...(query.status ? { status: query.status } : undefined),
      ...(query.customerId ? { customerId: query.customerId } : undefined),
      ...(search
        ? {
            OR: [
              { numberLabel: { contains: search, mode: "insensitive" } },
              { customer: { name: { contains: search, mode: "insensitive" } } },
            ],
          }
        : undefined),
    };

    const [data, total] = await Promise.all([
      this.prisma.invoice.findMany({
        where,
        skip,
        take: limit,
        orderBy: { issuedAt: "desc" },
        include: invoiceInclude,
      }),
      this.prisma.invoice.count({ where }),
    ]);

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(
    id: string,
    user: CurrentUserPayload,
  ): Promise<InvoiceWithDetails> {
    const organizationId = requireOrganizationId(user);
    await assertBillingEnabled(this.prisma, organizationId);
    await assertBillingAllowedForBranch(this.prisma, user);
    const branchStoreId = await creditBranchStoreIdOf(this.prisma, user);

    const invoice = await this.prisma.invoice.findUnique({
      where: { id },
      include: invoiceInclude,
    });

    // Someone else's invoice looks the same as one that doesn't exist.
    if (!invoice || (branchStoreId && invoice.sale.storeId !== branchStoreId)) {
      throw new NotFoundException(`Invoice with id "${id}" not found`);
    }

    return invoice;
  }
}
