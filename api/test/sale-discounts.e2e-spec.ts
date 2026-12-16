/**
 * Discounts on direct and credit-branch sales, against a real PostgreSQL.
 * Runs only when TEST_DATABASE_URL points at a database ending in `_test`.
 */
import { BadRequestException } from "@nestjs/common";
import { StoreType, UserRole } from "@prisma/client";
import { randomUUID } from "node:crypto";
import type { CurrentUserPayload } from "../src/common/decorators/current-user.decorator";
import { TenantContextService } from "../src/common/tenant/tenant-context.service";
import { TenantStoreResolver } from "../src/common/tenant/tenant-store-resolver.service";
import { todayCalendarDate } from "../src/common/utils/app-timezone.util";
import { CustomersService } from "../src/modules/customers/customers.service";
import { InvoiceDiscountsService } from "../src/modules/invoices/invoice-discounts.service";
import { PaymentsService } from "../src/modules/payments/payments.service";
import { ProductsService } from "../src/modules/products/products.service";
import type { CreateSaleDto } from "../src/modules/sales/dto/create-sale.dto";
import { SalesService } from "../src/modules/sales/sales.service";
import { StoresService } from "../src/modules/stores/stores.service";
import { PrismaService } from "../src/prisma/prisma.service";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const databaseName = testDatabaseUrl
  ? new URL(testDatabaseUrl).pathname.replace(/^\//, "")
  : "";
const describeDb = databaseName.endsWith("_test") ? describe : describe.skip;

describeDb("Sale discounts (PostgreSQL)", () => {
  let prisma: PrismaService;
  let tenant: TenantContextService;
  let sales: SalesService;
  let stores: StoresService;
  let discounts: InvoiceDiscountsService;
  let customers: CustomersService;
  const today = todayCalendarDate();

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    tenant = new TenantContextService();
    prisma = new PrismaService(tenant);
    await prisma.$connect();
    stores = new StoresService(prisma);
    discounts = new InvoiceDiscountsService(prisma);
    customers = new CustomersService(prisma, new PaymentsService(prisma));
    sales = new SalesService(
      prisma,
      new ProductsService(prisma),
      new TenantStoreResolver(prisma, stores),
    );
  });

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function makeUser(
    organizationId: string,
    role: UserRole,
    storeId: string | null,
  ): Promise<CurrentUserPayload> {
    const id = randomUUID();
    const email = `${id}@example.test`;
    await prisma.user.create({
      data: { id, email, role, organizationId, storeId },
    });
    return { id, email, role, organizationId, storeId, isActive: true };
  }

  /** An organization with a $33 stand (cost 28) and a $10 charger (cost 6). */
  async function shop(kind: "direct" | "branch" | "stores") {
    const org = await prisma.organization.create({
      data: {
        name: `Discounts ${randomUUID().slice(0, 8)}`,
        billingEnabled: true,
        hasStores: kind === "stores",
        usesCreditBranches: kind === "branch",
      },
    });
    const organizationId = org.id;
    const admin = await makeUser(organizationId, UserRole.admin, null);
    const inOrg = <T>(fn: () => Promise<T>) => tenant.run(organizationId, fn);

    const storeId =
      kind === "direct"
        ? (await inOrg(() => stores.ensureOrgWarehouse(organizationId))).id
        : (
            await prisma.store.create({
              data: {
                name: "Branch",
                address: "x",
                organizationId,
                type: kind === "branch" ? StoreType.credit : StoreType.standard,
              },
            })
          ).id;
    const seller =
      kind === "direct"
        ? admin
        : await makeUser(organizationId, UserRole.branch_manager, storeId);

    const category = await prisma.category.create({
      data: { name: "Gear", organizationId },
    });
    const product = async (name: string, price: number, cost: number) => {
      const { id } = await prisma.product.create({
        data: {
          name,
          normalizedName: `${name}-${randomUUID()}`,
          categoryId: category.id,
          sellingPrice: price,
          averageCost: cost,
          organizationId,
          createdById: admin.id,
        },
      });
      await prisma.inventory.create({
        data: { productId: id, storeId, organizationId, quantity: 50 },
      });
      return id;
    };
    const stand = await product("Stand", 33, 28);
    const charger = await product("Charger", 10, 6);

    const sell = (dto: Partial<CreateSaleDto>) =>
      inOrg(() =>
        sales.create(
          { items: [], saleDate: today, paidAmount: 0, ...dto },
          seller,
        ),
      );
    const customer = await prisma.customer.create({
      data: {
        name: "Ahmed",
        organizationId,
        storeId: kind === "branch" ? storeId : null,
        createdById: admin.id,
      },
    });
    return {
      admin,
      seller,
      storeId,
      organizationId,
      stand,
      charger,
      inOrg,
      sell: (dto: Partial<CreateSaleDto>) =>
        sell({ customerId: customer.id, ...dto }),
    };
  }

  /** Ten stands credited to the branch at $30 each. */
  async function creditStands(
    s: Awaited<ReturnType<typeof shop>>,
    unitCost: number,
  ) {
    await prisma.branchCredit.create({
      data: {
        storeId: s.storeId,
        organizationId: s.organizationId,
        total: 300,
        createdById: s.admin.id,
        items: {
          create: {
            storeId: s.storeId,
            organizationId: s.organizationId,
            productId: s.stand,
            quantity: 10,
            unitPrice: 30,
            unitCost,
            lineTotal: 300,
          },
        },
      },
    });
  }

  it("stores both discounts and bills the discounted total", async () => {
    const s = await shop("direct");

    const sale = await s.sell({
      items: [
        {
          productId: s.stand,
          quantitySold: 6,
          discount: { type: "percent", value: 10 },
        },
        { productId: s.charger, quantitySold: 2 },
      ],
      saleDiscount: { type: "amount", value: 8.2 },
    });

    expect(Number(sale.totalAmount)).toBe(190);
    expect(Number(sale.saleDiscount)).toBe(8.2);
    expect(Number(sale.invoice?.total)).toBe(190);
    const lines = sale.items
      .map((i) => [
        Number(i.itemDiscount),
        Number(i.saleDiscountShare),
        Number(i.lineTotal),
      ])
      .sort((a, b) => b[2] - a[2]);
    expect(lines).toEqual([
      [19.8, 7.37, 170.83],
      [0, 0.83, 19.17],
    ]);
  });

  it("keeps the discount in step when the quantity is corrected", async () => {
    const s = await shop("direct");
    const sale = await s.sell({
      items: [
        {
          productId: s.stand,
          quantitySold: 6,
          discount: { type: "each", value: 3 },
        },
      ],
    });

    const corrected = await s.inOrg(() =>
      sales.correct(
        sale.id,
        {
          items: [{ saleItemId: sale.items[0].id, correctedQuantity: 4 }],
          reason: "Counted wrong",
        },
        s.admin,
      ),
    );

    expect(Number(corrected.items[0].itemDiscount)).toBe(12);
    expect(Number(corrected.totalAmount)).toBe(120);
    expect(Number(corrected.invoice?.total)).toBe(120);
  });

  it("refuses to sell below cost and takes no stock", async () => {
    const s = await shop("direct");

    await expect(
      s.sell({
        items: [
          {
            productId: s.stand,
            quantitySold: 6,
            discount: { type: "percent", value: 20 },
          },
        ],
      }),
    ).rejects.toThrow("The most you can take off Stand is $30");
    const row = await prisma.inventory.findFirst({
      where: { storeId: s.storeId, productId: s.stand },
    });
    expect(row?.quantity).toBe(50);
  });

  it("floors a credit branch at what it paid, and bills on approval", async () => {
    const s = await shop("branch");
    await creditStands(s, 28);
    const items = (value: number) => [
      {
        productId: s.stand,
        quantitySold: 2,
        discount: { type: "each" as const, value },
      },
    ];

    // $33 less $4 would be under the $30 the branch paid.
    await expect(s.sell({ items: items(4) })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    // The charger was never credited to this branch, so it has no floor.
    expect(await s.inOrg(() => sales.priceFloors(s.seller))).toEqual([
      { productId: s.stand, unitCost: 30 },
    ]);

    const pending = await s.sell({ items: items(3) });
    expect(pending.status).toBe("pending");
    expect(Number(pending.totalAmount)).toBe(60);
    expect("unitPurchasePrice" in pending.items[0]).toBe(false);

    const approved = await s.inOrg(() => sales.approve(pending.id, s.admin));
    expect(Number(approved.invoice?.total)).toBe(60);
  });

  it("gives store organizations no discounts", async () => {
    const s = await shop("stores");

    await expect(
      s.sell({
        items: [{ productId: s.stand, quantitySold: 1 }],
        saleDiscount: { type: "percent", value: 5 },
      }),
    ).rejects.toThrow("only for direct sales and credit branches");
  });

  /** Ahmed buys 6 stands for $198 (cost $168) and pays $100. */
  async function unpaidInvoice(kind: "direct" | "branch") {
    const s = await shop(kind);
    if (kind === "branch") {
      await creditStands(s, 28);
    }
    let sale = await s.sell({
      items: [{ productId: s.stand, quantitySold: 6 }],
      paidAmount: 100,
    });
    if (kind === "branch") {
      sale = await s.inOrg(() => sales.approve(sale.id, s.admin));
    }
    const invoiceId = sale.invoice!.id;
    const invoice = () =>
      prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
    const line = () =>
      prisma.saleItem.findFirstOrThrow({ where: { saleId: sale.id } });
    const give = (
      value: number,
      type: "amount" | "percent" = "amount",
      user = s.seller,
    ) =>
      s.inOrg(() =>
        discounts.create(
          invoiceId,
          { type, value, reason: "Asked for less" },
          user,
        ),
      );
    return { ...s, sale, invoiceId, invoice, line, give };
  }

  it("takes a later discount off the balance and revenue, and hands it back", async () => {
    const s = await unpaidInvoice("direct");

    // 10% of the $98 still owed.
    const discount = await s.give(10, "percent");

    expect(Number(discount.amount)).toBe(9.8);
    expect(Number((await s.invoice()).total)).toBe(188.2);
    expect(Number((await s.line()).lineTotal)).toBe(188.2);

    const statement = await s.inOrg(() =>
      customers.getStatement(s.sale.customerId!, s.admin),
    );
    expect(statement.rows.map((r) => [r.kind, r.charge, r.balance])).toEqual([
      ["invoice", 198, 198],
      ["payment", null, 98],
      ["discount", -9.8, 88.2],
    ]);
    expect(statement.summary.balance).toBe(88.2);

    await s.inOrg(() => discounts.remove(discount.id, "Mistake", s.admin));

    expect(Number((await s.invoice()).total)).toBe(198);
    expect(Number((await s.line()).lineTotal)).toBe(198);
    expect(Number((await s.line()).laterDiscountShare)).toBe(0);
  });

  it("limits a later discount to the balance and to what is above cost", async () => {
    const s = await unpaidInvoice("direct");

    await expect(s.give(99)).rejects.toThrow("$98 still owed");
    await expect(s.give(31)).rejects.toThrow(
      "The most you can take off this invoice is $30",
    );
    await s.give(30);
    expect((await s.invoice()).status).toBe("partial");
  });

  it("shrinks a later discount when the quantity is corrected", async () => {
    const s = await unpaidInvoice("direct");
    const discount = await s.give(18);

    await s.inOrg(() =>
      sales.correct(
        s.sale.id,
        {
          items: [{ saleItemId: s.sale.items[0].id, correctedQuantity: 4 }],
          reason: "Counted wrong",
        },
        s.admin,
      ),
    );

    expect(Number((await s.invoice()).total)).toBe(120);
    await s.inOrg(() => discounts.remove(discount.id, "Mistake", s.admin));
    expect(Number((await s.invoice()).total)).toBe(132);
  });

  it("holds a credit branch's discount until the admin approves", async () => {
    const s = await unpaidInvoice("branch");

    // The admin looks at a branch's money but doesn't give its discounts.
    await expect(s.give(5, "amount", s.admin)).rejects.toThrow(
      "given by the branch",
    );
    // $33 sold for units that cost the branch $30: $18 of room.
    await expect(s.give(19)).rejects.toThrow("is $18");

    const discount = await s.give(18);
    expect(discount.status).toBe("pending");
    expect(Number((await s.invoice()).total)).toBe(198);
    await expect(s.give(1)).rejects.toThrow("already has a discount waiting");
    expect(await s.inOrg(() => sales.countPending(s.admin))).toEqual({
      count: 1,
    });
    // The branch selector sends "all", not nothing, for every branch.
    for (const storeId of [undefined, "all", s.storeId]) {
      const waiting = await s.inOrg(() => discounts.pending(s.admin, storeId));
      expect(waiting.map((d) => d.id)).toEqual([discount.id]);
    }

    await s.inOrg(() => discounts.approve(discount.id, s.admin));

    expect(Number((await s.invoice()).total)).toBe(180);
    await expect(
      s.inOrg(() => discounts.approve(discount.id, s.admin)),
    ).rejects.toThrow("just changed");
    expect(Number((await s.invoice()).total)).toBe(180);
  });

  it("won't approve more than is still owed, and keeps a rejected one", async () => {
    const s = await unpaidInvoice("branch");
    const discount = await s.give(18);
    // The customer pays most of it while the discount waits.
    await prisma.invoice.update({
      where: { id: s.invoiceId },
      data: { paidAmount: 190, status: "partial" },
    });

    await expect(
      s.inOrg(() => discounts.approve(discount.id, s.admin)),
    ).rejects.toThrow("now owes only $8");

    const rejected = await s.inOrg(() =>
      discounts.reject(discount.id, "Too much", s.admin),
    );
    expect(rejected.status).toBe("rejected");
    expect(rejected.rejectionReason).toBe("Too much");
    expect(Number((await s.invoice()).total)).toBe(198);
  });
});
