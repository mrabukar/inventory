import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { rescaleInvoiceDiscounts } from "../invoices/rescale-invoice-discounts";
import { readsLikeAdmin } from "../../common/utils/admin-like.util";
import { Prisma, StoreType, UserRole } from "@prisma/client";
import { CurrentUserPayload } from "../../common/decorators/current-user.decorator";
import {
  parseDateColumnRangeEnd,
  parseDateColumnRangeStart,
} from "../../common/utils/app-timezone.util";
import { MUTATION_TRANSACTION_OPTIONS } from "../../common/constants/prisma-transaction.constants";
import { lockInventoryForMutation } from "../../common/utils/inventory-lock.util";
import { orderByUpdatedAtDesc } from "../../common/utils/list-order.util";
import { requireOrganizationId } from "../../common/utils/require-organization-id.util";
import { withOrganizationId } from "../../common/utils/with-organization-id.util";
import { TenantStoreResolver } from "../../common/tenant/tenant-store-resolver.service";
import { assertStoreAccess } from "../../common/utils/store-scope.util";
import { PrismaService } from "../../prisma/prisma.service";
import { ProductsService } from "../products/products.service";
import { PaginatedResult } from "../stores/stores.service";
import { CorrectSaleDto } from "./dto/correct-sale.dto";
import { CreateSaleDto } from "./dto/create-sale.dto";
import { RejectSaleDto } from "./dto/reject-sale.dto";
import { SaleQueryDto } from "./dto/sale-query.dto";
import { parseAndValidateSaleDate } from "./sale-date.util";
import { DiscountError, priceSale, rescaleLine } from "./sale-discount.util";
import { toMoneyNumber } from "../../common/utils/money.util";
import { CREDIT_BRANCH_BILLING } from "../../common/constants/credit-branch.constants";
import {
  ALL_BRANCHES,
  branchScopeOf,
} from "../../common/utils/credit-branch.util";
import { branchUnitCost } from "../../common/utils/branch-cost.util";
import {
  allocateUniquePrefix,
  derivePrefixFromName,
} from "../../common/utils/branch-invoice-prefix.util";

/**
 * Sales may only be corrected within this many hours of recording (`createdAt`).
 * Branch managers get a short window; organizations without stores (where the
 * admin records and corrects sales) get 30 days.
 */
const SALE_CORRECTION_WINDOW_HOURS = 12;
const NO_STORES_CORRECTION_WINDOW_HOURS = 30 * 24;

const saleInclude = {
  items: {
    include: { product: { include: { category: true } } },
    orderBy: { createdAt: "asc" as const },
  },
  store: true,
  customer: true,
  location: true,
  invoice: true,
  soldBy: { select: { id: true, name: true, email: true } },
  reviewedBy: { select: { id: true, name: true } },
  corrections: { orderBy: { createdAt: "desc" as const } },
} satisfies Prisma.SaleInclude;

export type SaleWithDetails = Prisma.SaleGetPayload<{
  include: typeof saleInclude;
}>;

type Tx = Prisma.TransactionClient;

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly productsService: ProductsService,
    private readonly tenantStoreResolver: TenantStoreResolver,
  ) {}

  async findAll(
    query: SaleQueryDto,
    user: CurrentUserPayload,
  ): Promise<PaginatedResult<SaleWithDetails>> {
    const skip = (query.page - 1) * query.limit;
    const rawStoreId =
      typeof query.storeId === "string" ? query.storeId.trim() : undefined;
    // "all" means every credit branch together, not a store id.
    const queryStoreId = rawStoreId === ALL_BRANCHES ? undefined : rawStoreId;
    if (queryStoreId) {
      assertStoreAccess(queryStoreId, user);
    }
    const scope = await branchScopeOf(this.prisma, user, rawStoreId);
    // An organization without stores pins the admin's lists to its own stock.
    // The approval queue is the exception: pending sales can only come from
    // branch managers (the admin's own sales are never pending), so an admin
    // sees every branch's, including credit branches'.
    const storeId =
      readsLikeAdmin(user.role) && query.status === "pending"
        ? queryStoreId || undefined
        : scope.kind === "all"
          ? undefined
          : await this.tenantStoreResolver.resolveStoreFilter(
              user,
              queryStoreId,
            );
    const searchTerm =
      typeof query.search === "string" ? query.search.trim() : "";
    const fromDate =
      typeof query.fromDate === "string" ? query.fromDate.trim() : "";
    const toDate = typeof query.toDate === "string" ? query.toDate.trim() : "";

    // Product / category / search filters now match against the sale's line items.
    const itemFilter: Prisma.SaleItemWhereInput = {
      ...(query.productId ? { productId: query.productId } : undefined),
      ...(query.categoryId || searchTerm
        ? {
            product: {
              ...(query.categoryId
                ? { categoryId: query.categoryId }
                : undefined),
              ...(searchTerm
                ? { name: { contains: searchTerm, mode: "insensitive" } }
                : undefined),
            },
          }
        : undefined),
    };

    const where: Prisma.SaleWhereInput = {
      ...(storeId ? { storeId } : undefined),
      // Every credit branch together (the pending queue is already every branch's).
      ...(scope.kind === "all" && query.status !== "pending"
        ? { store: { type: StoreType.credit } }
        : undefined),
      ...(query.status ? { status: query.status } : undefined),
      ...(Object.keys(itemFilter).length > 0
        ? { items: { some: itemFilter } }
        : undefined),
      ...(fromDate || toDate
        ? {
            saleDate: {
              ...(fromDate
                ? { gte: parseDateColumnRangeStart(fromDate) }
                : undefined),
              ...(toDate
                ? { lte: parseDateColumnRangeEnd(toDate) }
                : undefined),
            },
          }
        : undefined),
    };

    const [data, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: orderByUpdatedAtDesc,
        include: saleInclude,
      }),
      this.prisma.sale.count({ where }),
    ]);

    return {
      data: data.map((sale) => this.sanitizeSaleForUser(sale, user)),
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async findOne(
    id: string,
    user: CurrentUserPayload,
  ): Promise<SaleWithDetails> {
    const sale = await this.prisma.sale.findUnique({
      where: { id },
      include: saleInclude,
    });

    if (!sale) {
      throw new NotFoundException(`Sale with id "${id}" not found`);
    }

    assertStoreAccess(sale.storeId, user);

    return this.sanitizeSaleForUser(sale, user);
  }

  /**
   * The lowest each product on the seller's shelf may be discounted to, per
   * unit: the organization's cost for its own direct sales, and what a credit
   * branch paid for the branch's.
   */
  async priceFloors(
    user: CurrentUserPayload,
  ): Promise<{ productId: string; unitCost: number }[]> {
    const storeId = await this.tenantStoreResolver.resolveSaleStoreId(
      user,
      (id: string) => this.findManagerStore(id),
    );
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { type: true },
    });
    const rows = await this.prisma.inventory.findMany({
      where: { storeId, quantity: { gt: 0 } },
      select: { productId: true, product: { select: { averageCost: true } } },
    });
    const floors = await Promise.all(
      rows.map(async ({ productId, product }) => ({
        productId,
        unitCost:
          store?.type === "credit"
            ? await branchUnitCost(this.prisma, storeId, productId)
            : toMoneyNumber(product.averageCost),
      })),
    );
    return floors.filter(
      (floor): floor is { productId: string; unitCost: number } =>
        floor.unitCost !== null,
    );
  }

  private price(...args: Parameters<typeof priceSale>) {
    try {
      return priceSale(...args);
    } catch (error) {
      if (error instanceof DiscountError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  /** Branch managers must not see cost — strip it from every line item. */
  private sanitizeSaleForUser(
    sale: SaleWithDetails,
    user: CurrentUserPayload,
  ): SaleWithDetails {
    if (user.role !== UserRole.branch_manager) {
      return sale;
    }

    return {
      ...sale,
      items: sale.items.map((item) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { unitPurchasePrice: _cost, ...rest } = item;
        return rest;
      }),
    } as SaleWithDetails;
  }

  async create(
    dto: CreateSaleDto,
    user: CurrentUserPayload,
  ): Promise<SaleWithDetails> {
    const storeId = await this.tenantStoreResolver.resolveSaleStoreId(
      user,
      (id: string) => this.findManagerStore(id),
    );
    const saleDate = parseAndValidateSaleDate(dto.saleDate);
    const organizationId = requireOrganizationId(user);

    const productIds = dto.items.map((item) => item.productId);
    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException(
        "Each product can appear only once in a sale",
      );
    }

    // Billing orgs generate an invoice per sale and require a named customer.
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { billingEnabled: true, hasStores: true },
    });
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { type: true },
    });
    const isCreditBranch = store?.type === "credit";
    // While CREDIT_BRANCH_BILLING is off, a credit branch sells like a
    // standard branch: no invoice, no customer, nothing paid at the sale.
    const billingEnabled =
      (org?.billingEnabled ?? false) &&
      !(isCreditBranch && !CREDIT_BRANCH_BILLING);
    const customerId = billingEnabled ? dto.customerId : undefined;
    const locationId = billingEnabled ? dto.locationId : undefined;

    //! optional for customer in any sale.
    // if (billingEnabled && !dto.customerId) {
    //   throw new BadRequestException(
    //     "A customer is required for sales in a billing organization",
    //   );
    // }
    if (customerId) {
      const customer = await this.prisma.customer.findUnique({
        where: { id: customerId },
      });
      if (!customer) {
        throw new NotFoundException(
          `Customer with id "${customerId}" not found`,
        );
      }
      // A credit branch sells only to its own customers. Every other store
      // may use the organization's customers, but not a credit branch's.
      const mayUseCustomer = isCreditBranch
        ? customer.storeId === storeId
        : customer.storeId === null || customer.storeId === storeId;
      if (!mayUseCustomer) {
        throw new BadRequestException(
          isCreditBranch
            ? "Choose one of your own branch's customers"
            : "That customer belongs to a credit branch",
        );
      }
    }
    if (locationId) {
      const location = await this.prisma.saleLocation.findUnique({
        where: { id: locationId },
      });
      if (!location) {
        throw new NotFoundException(
          `Location with id "${locationId}" not found`,
        );
      }
    }

    // "Amount paid now" — only meaningful for billing orgs.
    const paidNow = billingEnabled ? toMoneyNumber(dto.paidAmount ?? 0) : 0;
    if (paidNow < 0) {
      throw new BadRequestException("paidAmount cannot be negative");
    }

    const hasDiscount =
      Boolean(dto.saleDiscount) || dto.items.some((item) => item.discount);
    if (hasDiscount && org?.hasStores !== false) {
      throw new BadRequestException(
        "Discounts are only for direct sales and credit branches",
      );
    }

    // Snapshot price + cost for every line before opening the transaction.
    const lines = await Promise.all(
      dto.items.map(async (item) => {
        const product = await this.productsService.findOne(item.productId);
        // A credit branch sells at its own price for the product, and until it
        // has one, at the organization's.
        const branchPrice = isCreditBranch
          ? (
              await this.prisma.inventory.findUnique({
                where: {
                  productId_storeId: { productId: product.id, storeId },
                },
                select: { sellingPrice: true },
              })
            )?.sellingPrice
          : null;
        const unitPrice = Number(branchPrice ?? product.sellingPrice);
        // A credit branch's cost is what it paid the organization, not the
        // organization's own cost of the product.
        const branchCost = isCreditBranch
          ? await branchUnitCost(this.prisma, storeId, product.id)
          : null;
        const unitPurchasePrice = branchCost ?? Number(product.averageCost);
        return {
          product,
          quantitySold: item.quantitySold,
          unitPrice,
          unitPurchasePrice,
          discount: item.discount,
          // A branch is never told the organization's cost: with nothing of
          // its own to go by, the price itself is the floor.
          floorCost: isCreditBranch
            ? (branchCost ?? unitPrice)
            : unitPurchasePrice,
        };
      }),
    );
    const priced = this.price(
      lines.map((line) => ({
        name: line.product.name,
        quantity: line.quantitySold,
        unitPrice: line.unitPrice,
        unitCost: line.floorCost,
        discount: line.discount,
      })),
      dto.saleDiscount,
    );
    const totalAmount = priced.total;
    const saleDiscount = priced.saleDiscount > 0 ? dto.saleDiscount : undefined;
    const discounted = lines.map((line, i) => {
      const { itemDiscount, saleDiscountShare, lineTotal } = priced.lines[i];
      const typed = itemDiscount > 0 ? line.discount : undefined;
      return {
        ...line,
        itemDiscountType: typed?.type ?? null,
        itemDiscountValue: typed?.value ?? null,
        itemDiscount,
        saleDiscountShare,
        lineTotal,
      };
    });

    if (paidNow > totalAmount + 0.001) {
      throw new BadRequestException(
        `Amount paid now cannot exceed sale total (${totalAmount.toFixed(2)})`,
      );
    }

    // Billing rule: a customer is required only when the sale is NOT fully paid
    // (someone must carry the outstanding balance). Fully-paid walk-in cash sales
    // may omit the customer.
    if (billingEnabled && paidNow < totalAmount - 0.001 && !customerId) {
      throw new BadRequestException(
        "A customer is required when the sale is not fully paid",
      );
    }

    // Branch managers' sales wait for an admin, credit branches included. Stock
    // is still taken now so the shelf count stays truthful; rejection puts it
    // back. A credit branch's invoice is made when the admin approves.
    const needsApproval = user.role === UserRole.branch_manager;

    const saleId = await this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.create({
        data: withOrganizationId(
          {
            storeId,
            soldById: user.id,
            customerId: customerId ?? null,
            locationId: locationId ?? null,
            totalAmount,
            saleDiscountType: saleDiscount?.type ?? null,
            saleDiscountValue: saleDiscount?.value ?? null,
            saleDiscount: priced.saleDiscount,
            saleDate,
            note: dto.note,
            status: needsApproval ? "pending" : "active",
            paidAtSubmission: needsApproval && billingEnabled ? paidNow : null,
          },
          organizationId,
        ),
      });

      for (const line of discounted) {
        const inventory = await lockInventoryForMutation(
          tx,
          organizationId,
          line.product.id,
          storeId,
        );

        if (!inventory) {
          throw new BadRequestException(
            `Product "${line.product.name}" is not stocked at your store`,
          );
        }

        if (inventory.quantity < line.quantitySold) {
          throw new BadRequestException(
            `Insufficient stock for "${line.product.name}": ${inventory.quantity} available, ${line.quantitySold} requested`,
          );
        }

        await tx.saleItem.create({
          data: withOrganizationId(
            {
              saleId: sale.id,
              productId: line.product.id,
              storeId,
              saleDate,
              quantitySold: line.quantitySold,
              unitPrice: line.unitPrice,
              unitPurchasePrice: line.unitPurchasePrice,
              itemDiscountType: line.itemDiscountType,
              itemDiscountValue: line.itemDiscountValue,
              itemDiscount: line.itemDiscount,
              saleDiscountShare: line.saleDiscountShare,
              lineTotal: line.lineTotal,
            },
            organizationId,
          ),
        });

        const previousQty = inventory.quantity;
        const newQty = previousQty - line.quantitySold;
        const updatedInventory = await tx.inventory.update({
          where: {
            productId_storeId: { productId: line.product.id, storeId },
          },
          data: { quantity: newQty },
        });

        await tx.auditLog.create({
          data: {
            userId: user.id,
            organizationId,
            action: "INVENTORY_UPDATED",
            entityType: "inventory",
            entityId: updatedInventory.id,
            oldValue: {
              quantity: previousQty,
              productId: line.product.id,
              storeId,
            },
            newValue: {
              quantity: newQty,
              productId: line.product.id,
              storeId,
            },
          },
        });
      }

      if (billingEnabled && !needsApproval) {
        await this.createInvoiceForSale(tx, {
          saleId: sale.id,
          organizationId,
          storeId,
          customerId: customerId ?? null,
          totalAmount,
          paidNow,
          actorId: user.id,
        });
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          organizationId,
          action: "SALE_CREATED",
          entityType: "sale",
          entityId: sale.id,
          oldValue: Prisma.JsonNull,
          newValue: {
            id: sale.id,
            storeId,
            customerId: customerId ?? null,
            totalAmount,
            saleDate,
            status: needsApproval ? "pending" : "active",
            saleDiscount: priced.saleDiscount,
            items: discounted.map((line) => ({
              productId: line.product.id,
              productName: line.product.name,
              quantitySold: line.quantitySold,
              unitPrice: line.unitPrice,
              unitPurchasePrice: line.unitPurchasePrice,
              itemDiscount: line.itemDiscount,
              saleDiscountShare: line.saleDiscountShare,
              lineTotal: line.lineTotal,
            })),
          },
        },
      });

      return sale.id;
    }, MUTATION_TRANSACTION_OPTIONS);

    return this.sanitizeSaleForUser(
      await this.prisma.sale.findUniqueOrThrow({
        where: { id: saleId },
        include: saleInclude,
      }),
      user,
    );
  }

  async correct(
    saleId: string,
    dto: CorrectSaleDto,
    user: CurrentUserPayload,
  ): Promise<SaleWithDetails> {
    const storeId = await this.tenantStoreResolver.resolveSaleStoreId(
      user,
      (id: string) => this.findManagerStore(id),
      "correct",
    );

    const sale = await this.prisma.sale.findFirst({
      where: { id: saleId, storeId },
      include: { items: true },
    });

    if (!sale) {
      throw new NotFoundException(`Sale with id "${saleId}" not found`);
    }

    if (sale.status === "pending" || sale.status === "rejected") {
      throw new BadRequestException(
        sale.status === "pending"
          ? "This sale is waiting for approval and can't be corrected yet"
          : "A rejected sale can't be corrected",
      );
    }

    // resolveSaleStoreId only lets an admin through for organizations without
    // stores, so an admin here means the long window applies.
    const isNoStoresOrg = user.role === UserRole.admin;
    const windowHours = isNoStoresOrg
      ? NO_STORES_CORRECTION_WINDOW_HOURS
      : SALE_CORRECTION_WINDOW_HOURS;
    const ageMs = Date.now() - sale.createdAt.getTime();
    if (ageMs > windowHours * 60 * 60 * 1000) {
      throw new BadRequestException(
        isNoStoresOrg
          ? "Corrections are only allowed within 30 days of recording"
          : `Corrections are only allowed within ${SALE_CORRECTION_WINDOW_HOURS} hours of recording`,
      );
    }

    const seenIds = new Set<string>();
    for (const entry of dto.items) {
      if (seenIds.has(entry.saleItemId)) {
        throw new BadRequestException(
          `Duplicate sale item "${entry.saleItemId}" in correction payload`,
        );
      }
      seenIds.add(entry.saleItemId);
    }

    const changes = dto.items.map((entry) => {
      const line = sale.items.find((item) => item.id === entry.saleItemId);
      if (!line) {
        throw new NotFoundException(
          `Sale item "${entry.saleItemId}" not found on this sale`,
        );
      }
      if (entry.correctedQuantity === line.quantitySold) {
        throw new BadRequestException(
          "Each corrected quantity must differ from the current quantity",
        );
      }
      const delta = entry.correctedQuantity - line.quantitySold;
      const rescaled = rescaleLine({
        oldQuantity: line.quantitySold,
        newQuantity: entry.correctedQuantity,
        unitPrice: Number(line.unitPrice),
        unitCost: Number(line.unitPurchasePrice),
        itemDiscount: Number(line.itemDiscount),
        saleDiscountShare: Number(line.saleDiscountShare),
        laterDiscountShare: Number(line.laterDiscountShare),
      });
      return {
        line,
        correctedQuantity: entry.correctedQuantity,
        delta,
        rescaled,
      };
    });

    const organizationId = requireOrganizationId(user);

    await this.prisma.$transaction(async (tx) => {
      for (const change of changes) {
        const { line, correctedQuantity, delta, rescaled } = change;
        const newLineTotal = rescaled.lineTotal;

        const inventory = await lockInventoryForMutation(
          tx,
          organizationId,
          line.productId,
          line.storeId,
        );

        if (!inventory) {
          throw new BadRequestException(
            "Inventory record not found for this sale item",
          );
        }

        if (delta > 0 && inventory.quantity < delta) {
          throw new BadRequestException(
            `Insufficient stock to increase sale: ${inventory.quantity} available, ${delta} additional units required`,
          );
        }

        const previousQty = inventory.quantity;
        const newQty = previousQty - delta;
        if (newQty < 0) {
          throw new BadRequestException(
            "Correction would result in negative stock",
          );
        }

        await tx.saleItem.update({
          where: { id: line.id },
          data: { quantitySold: correctedQuantity, ...rescaled },
        });

        await tx.saleCorrection.create({
          data: withOrganizationId(
            {
              saleId,
              saleItemId: line.id,
              originalQuantity: line.quantitySold,
              correctedQuantity,
              reason: dto.reason,
              correctedById: user.id,
            },
            organizationId,
          ),
        });

        const updatedInventory = await tx.inventory.update({
          where: {
            productId_storeId: {
              productId: line.productId,
              storeId: line.storeId,
            },
          },
          data: { quantity: newQty },
        });

        await tx.auditLog.create({
          data: {
            userId: user.id,
            organizationId,
            action: "SALE_CORRECTED",
            entityType: "sale",
            entityId: saleId,
            oldValue: {
              saleItemId: line.id,
              productId: line.productId,
              quantitySold: line.quantitySold,
              lineTotal: Number(line.lineTotal),
            },
            newValue: {
              saleItemId: line.id,
              quantitySold: correctedQuantity,
              lineTotal: newLineTotal,
              reason: dto.reason,
            },
          },
        });

        await tx.auditLog.create({
          data: {
            userId: user.id,
            organizationId,
            action: "INVENTORY_UPDATED",
            entityType: "inventory",
            entityId: updatedInventory.id,
            oldValue: {
              quantity: previousQty,
              productId: line.productId,
              storeId: line.storeId,
            },
            newValue: {
              quantity: newQty,
              productId: line.productId,
              storeId: line.storeId,
            },
          },
        });
      }

      // Recompute the sale total from the current line totals (fresh read).
      const items = await tx.saleItem.findMany({
        where: { saleId },
        select: {
          lineTotal: true,
          saleDiscountShare: true,
          laterDiscountShare: true,
        },
      });
      const newTotal = items.reduce(
        (sum, item) => sum + Number(item.lineTotal),
        0,
      );

      await tx.sale.update({
        where: { id: saleId },
        data: {
          totalAmount: newTotal,
          saleDiscount: toMoneyNumber(
            items.reduce((sum, i) => sum + Number(i.saleDiscountShare), 0),
          ),
          laterDiscount: toMoneyNumber(
            items.reduce((sum, i) => sum + Number(i.laterDiscountShare), 0),
          ),
          status: "corrected",
        },
      });

      // Keep the invoice in sync with the corrected sale total.
      // paidAtSale was auto-generated from the (wrong) original total, so we
      // cap it to the new total. standalonePaid (from real payment rows added
      // after the sale) is preserved as-is; paidAmount = capped paidAtSale +
      // standalone paid, also capped to the new total.
      const invoiceRow = await tx.invoice.findUnique({
        where: { saleId },
        select: { id: true, paidAtSale: true, paidAmount: true },
      });
      if (invoiceRow) {
        await rescaleInvoiceDiscounts(tx, invoiceRow.id, changes);

        const prevPaidAtSale = toMoneyNumber(invoiceRow.paidAtSale);
        const prevPaidAmount = toMoneyNumber(invoiceRow.paidAmount);
        const standalonePaid = toMoneyNumber(prevPaidAmount - prevPaidAtSale);

        const newPaidAtSale = toMoneyNumber(
          Math.min(prevPaidAtSale, Math.max(0, newTotal - standalonePaid)),
        );
        const newPaidAmount = toMoneyNumber(
          Math.min(newTotal, newPaidAtSale + standalonePaid),
        );
        const nextStatus =
          newPaidAmount >= newTotal
            ? "paid"
            : newPaidAmount > 0
              ? "partial"
              : "unpaid";

        await tx.invoice.update({
          where: { id: invoiceRow.id },
          data: {
            total: newTotal,
            paidAtSale: newPaidAtSale,
            paidAmount: newPaidAmount,
            status: nextStatus,
          },
        });
      }
    }, MUTATION_TRANSACTION_OPTIONS);

    return this.sanitizeSaleForUser(
      await this.prisma.sale.findUniqueOrThrow({
        where: { id: saleId },
        include: saleInclude,
      }),
      user,
    );
  }

  async countPending(user: CurrentUserPayload): Promise<{ count: number }> {
    const organizationId = requireOrganizationId(user);
    // Everything on the approvals page: sales and discounts waiting.
    const [sales, discounts] = await Promise.all([
      this.prisma.sale.count({ where: { organizationId, status: "pending" } }),
      this.prisma.invoiceDiscount.count({
        where: { organizationId, status: "pending" },
      }),
    ]);
    return { count: sales + discounts };
  }

  async approve(
    saleId: string,
    user: CurrentUserPayload,
  ): Promise<SaleWithDetails> {
    const organizationId = requireOrganizationId(user);

    await this.prisma.$transaction(async (tx) => {
      const sale = await this.claimPendingSale(tx, saleId, organizationId, {
        status: "active",
        reviewedById: user.id,
        reviewedAt: new Date(),
      });

      const org = await tx.organization.findUnique({
        where: { id: organizationId },
        select: { billingEnabled: true },
      });

      const saleStore = await tx.store.findUnique({
        where: { id: sale.storeId },
        select: { type: true },
      });
      const billsCustomers =
        (org?.billingEnabled ?? false) &&
        !(saleStore?.type === "credit" && !CREDIT_BRANCH_BILLING);

      if (billsCustomers) {
        const totalAmount = toMoneyNumber(sale.totalAmount);
        await this.createInvoiceForSale(tx, {
          saleId,
          organizationId,
          storeId: sale.storeId,
          customerId: sale.customerId,
          totalAmount,
          paidNow: Math.min(
            toMoneyNumber(sale.paidAtSubmission ?? 0),
            totalAmount,
          ),
          actorId: user.id,
        });
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          organizationId,
          action: "SALE_APPROVED",
          entityType: "sale",
          entityId: saleId,
          oldValue: { status: "pending" },
          newValue: { status: "active", reviewedById: user.id },
        },
      });
    }, MUTATION_TRANSACTION_OPTIONS);

    return this.findOne(saleId, user);
  }

  async reject(
    saleId: string,
    dto: RejectSaleDto,
    user: CurrentUserPayload,
  ): Promise<SaleWithDetails> {
    const organizationId = requireOrganizationId(user);
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException("A reason is required to reject a sale");
    }

    await this.prisma.$transaction(async (tx) => {
      const sale = await this.claimPendingSale(tx, saleId, organizationId, {
        status: "rejected",
        rejectionReason: reason,
        reviewedById: user.id,
        reviewedAt: new Date(),
      });

      const items = await tx.saleItem.findMany({
        where: { saleId },
        select: { productId: true, storeId: true, quantitySold: true },
      });

      // Put every unit back on the shelf it came from.
      for (const item of items) {
        const inventory = await lockInventoryForMutation(
          tx,
          organizationId,
          item.productId,
          item.storeId,
        );
        if (!inventory) {
          throw new BadRequestException(
            "Inventory record not found for this sale item",
          );
        }

        const previousQty = inventory.quantity;
        const newQty = previousQty + item.quantitySold;
        const updated = await tx.inventory.update({
          where: {
            productId_storeId: {
              productId: item.productId,
              storeId: item.storeId,
            },
          },
          data: { quantity: newQty },
        });

        await tx.auditLog.create({
          data: {
            userId: user.id,
            organizationId,
            action: "INVENTORY_UPDATED",
            entityType: "inventory",
            entityId: updated.id,
            oldValue: {
              quantity: previousQty,
              productId: item.productId,
              storeId: item.storeId,
            },
            newValue: {
              quantity: newQty,
              productId: item.productId,
              storeId: item.storeId,
              reason: "sale_rejected",
              saleId,
            },
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId: user.id,
          organizationId,
          action: "SALE_REJECTED",
          entityType: "sale",
          entityId: saleId,
          oldValue: { status: "pending" },
          newValue: {
            status: "rejected",
            reason,
            reviewedById: user.id,
            paidAtSubmission: sale.paidAtSubmission
              ? toMoneyNumber(sale.paidAtSubmission)
              : null,
          },
        },
      });
    }, MUTATION_TRANSACTION_OPTIONS);

    return this.findOne(saleId, user);
  }

  /**
   * Moves a sale out of `pending` exactly once. The conditional update is the
   * lock: a second approve/reject racing this one updates zero rows.
   */
  private async claimPendingSale(
    tx: Tx,
    saleId: string,
    organizationId: string,
    data: Prisma.SaleUncheckedUpdateManyInput,
  ) {
    const existing = await tx.sale.findFirst({
      where: { id: saleId, organizationId },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException(`Sale with id "${saleId}" not found`);
    }

    const { count } = await tx.sale.updateMany({
      where: { id: saleId, organizationId, status: "pending" },
      data,
    });
    if (count !== 1) {
      throw new ConflictException(
        existing.status === "rejected"
          ? "This sale has already been rejected"
          : "This sale has already been approved",
      );
    }

    return tx.sale.findUniqueOrThrow({
      where: { id: saleId },
      select: {
        totalAmount: true,
        customerId: true,
        storeId: true,
        paidAtSubmission: true,
      },
    });
  }

  /** Allocates the next invoice number and creates the sale's invoice. */
  private async createInvoiceForSale(
    tx: Tx,
    input: {
      saleId: string;
      organizationId: string;
      storeId: string;
      customerId: string | null;
      totalAmount: number;
      paidNow: number;
      actorId: string;
    },
  ): Promise<void> {
    const { saleId, organizationId, customerId, totalAmount, paidNow } = input;

    // Atomically allocate the next invoice number (row-locked): from the
    // credit branch's own list if the sale is from one ("HARG-0001"), else
    // from the organization's ("INV-0001").
    const { number, numberLabel, series } = await this.allocateInvoiceNumber(
      tx,
      organizationId,
      input.storeId,
    );

    const invoiceStatus =
      paidNow >= totalAmount ? "paid" : paidNow > 0 ? "partial" : "unpaid";

    const invoice = await tx.invoice.create({
      data: withOrganizationId(
        {
          saleId,
          customerId,
          number,
          series,
          numberLabel,
          total: totalAmount,
          // Sale-time payment stored directly on the invoice — no payment
          // row created so corrections can adjust this cleanly.
          paidAtSale: paidNow,
          paidAmount: paidNow,
          status: invoiceStatus,
        },
        organizationId,
      ),
    });

    await tx.auditLog.create({
      data: {
        userId: input.actorId,
        organizationId,
        action: "INVOICE_CREATED",
        entityType: "invoice",
        entityId: invoice.id,
        oldValue: Prisma.JsonNull,
        newValue: {
          id: invoice.id,
          numberLabel,
          saleId,
          customerId,
          total: totalAmount,
          paidAtSale: paidNow,
          status: invoiceStatus,
        },
      },
    });
  }

  private async allocateInvoiceNumber(
    tx: Tx,
    organizationId: string,
    storeId: string,
  ): Promise<{ number: number; numberLabel: string; series: string }> {
    const store = await tx.store.findUnique({
      where: { id: storeId },
      select: { type: true, name: true, invoicePrefix: true },
    });

    if (store?.type === "credit") {
      // A branch made before prefixes existed gets one the first time it bills.
      let prefix = store.invoicePrefix;
      if (!prefix) {
        prefix = await allocateUniquePrefix(
          tx,
          organizationId,
          derivePrefixFromName(store.name),
        );
        await tx.store.update({
          where: { id: storeId },
          data: { invoicePrefix: prefix },
        });
      }
      const { nextInvoiceNumber } = await tx.store.update({
        where: { id: storeId },
        data: { nextInvoiceNumber: { increment: 1 } },
        select: { nextInvoiceNumber: true },
      });
      const number = nextInvoiceNumber - 1;
      return {
        number,
        numberLabel: `${prefix}-${String(number).padStart(4, "0")}`,
        series: storeId,
      };
    }

    const { nextInvoiceNumber } = await tx.organization.update({
      where: { id: organizationId },
      data: { nextInvoiceNumber: { increment: 1 } },
      select: { nextInvoiceNumber: true },
    });
    const number = nextInvoiceNumber - 1;
    return {
      number,
      numberLabel: `INV-${String(number).padStart(4, "0")}`,
      series: "",
    };
  }

  private findManagerStore(storeId: string) {
    return this.prisma.store.findUnique({
      where: { id: storeId },
      select: { isActive: true },
    });
  }
}
