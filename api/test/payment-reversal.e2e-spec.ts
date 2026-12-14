/**
 * Reversing a payment entered by mistake, over real HTTP. Runs only when
 * TEST_DATABASE_URL points at a database whose name ends in `_test`.
 */
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { StoreType, UserRole } from "@prisma/client";
import { randomUUID } from "node:crypto";
import request from "supertest";
import type { App } from "supertest/types";
import { TenantModule } from "../src/common/tenant/tenant.module";
import { PaymentsController } from "../src/modules/payments/payments.controller";
import { PaymentsService } from "../src/modules/payments/payments.service";
import { PrismaModule } from "../src/prisma/prisma.module";
import { PrismaService } from "../src/prisma/prisma.service";

jest.mock("better-auth/crypto", () => ({ hashPassword: jest.fn() }));

const testDatabaseUrl = process.env.TEST_DATABASE_URL;
const databaseName = testDatabaseUrl
  ? new URL(testDatabaseUrl).pathname.replace(/^\//, "")
  : "";
const describeDb = databaseName.endsWith("_test") ? describe : describe.skip;

describeDb("Reversing a payment (PostgreSQL)", () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  const orgId = `r-${randomUUID().slice(0, 8)}`;
  const otherOrgId = `x-${randomUUID().slice(0, 8)}`;
  const adminId = randomUUID();
  const managerId = randomUUID();
  const standardManagerId = randomUUID();
  let ownStoreId: string;
  let branchId: string;

  const admin = { id: adminId, role: "admin", organizationId: orgId };
  let manager: Record<string, unknown>;
  let standardManager: Record<string, unknown>;

  let number = 0;
  /** A sale of 198 with its invoice, `paidAtSale` of it taken at the counter. */
  async function invoice(storeId: string, paidAtSale: number) {
    const customer = await prisma.customer.create({
      data: {
        name: "Customer",
        organizationId: orgId,
        storeId: storeId === branchId ? branchId : null,
        createdById: adminId,
      },
    });
    const sale = await prisma.sale.create({
      data: {
        storeId,
        organizationId: orgId,
        customerId: customer.id,
        soldById: adminId,
        totalAmount: 198,
        saleDate: new Date("2026-12-14"),
      },
    });
    number += 1;
    return prisma.invoice.create({
      data: {
        saleId: sale.id,
        customerId: customer.id,
        number,
        numberLabel: `INV-${number}`,
        total: 198,
        paidAtSale,
        paidAmount: paidAtSale,
        status: paidAtSale > 0 ? "partial" : "unpaid",
        organizationId: orgId,
      },
    });
  }

  const reload = async (id: string) => {
    const row = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    return {
      paidAtSale: Number(row.paidAtSale),
      paidAmount: Number(row.paidAmount),
      status: row.status,
    };
  };

  const reverse = (
    user: Record<string, unknown>,
    paymentId: string,
    reason = "Entered by mistake",
  ) =>
    request(app.getHttpServer())
      .post(`/payments/${paymentId}/reverse`)
      .set("x-test-user", JSON.stringify(user))
      .send({ reason });

  const pay = (user: Record<string, unknown>, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post("/payments")
      .set("x-test-user", JSON.stringify(user))
      .send({ paidAt: "2026-12-14", ...body });

  beforeAll(async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, TenantModule],
      controllers: [PaymentsController],
      providers: [PaymentsService],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(
      (
        req: { headers: Record<string, unknown>; user?: unknown },
        _res: unknown,
        next: () => void,
      ) => {
        const raw = req.headers["x-test-user"];
        if (typeof raw === "string") req.user = JSON.parse(raw) as unknown;
        next();
      },
    );
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);

    for (const id of [orgId, otherOrgId]) {
      await prisma.organization.create({
        data: { id, name: `Org ${id}`, billingEnabled: true },
      });
    }
    const store = (type: StoreType, name: string) =>
      prisma.store.create({
        data: { name, address: "x", type, organizationId: orgId },
      });
    ownStoreId = (await store(StoreType.standard, "Own")).id;
    branchId = (await store(StoreType.credit, "Branch")).id;

    const user = (id: string, role: UserRole, storeId?: string) =>
      prisma.user.create({
        data: {
          id,
          email: `${id}@example.test`,
          name: role,
          role,
          organizationId: orgId,
          storeId,
        },
      });
    await user(adminId, UserRole.admin);
    await user(managerId, UserRole.branch_manager, branchId);
    await user(standardManagerId, UserRole.branch_manager, ownStoreId);
    manager = {
      id: managerId,
      role: "branch_manager",
      organizationId: orgId,
      storeId: branchId,
    };
    standardManager = {
      id: standardManagerId,
      role: "branch_manager",
      organizationId: orgId,
      storeId: ownStoreId,
    };
  });

  afterAll(async () => {
    await app?.close();
  });

  it("puts money taken at the sale back on the invoice, keeping a record", async () => {
    const inv = await invoice(ownStoreId, 6);

    const res = await reverse(admin, `sale_${inv.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      amount: "6",
      reversalReason: "Entered by mistake",
      reversedBy: { id: adminId },
    });
    expect(await reload(inv.id)).toEqual({
      paidAtSale: 0,
      paidAmount: 0,
      status: "unpaid",
    });
    const list = await request(app.getHttpServer())
      .get(`/payments?invoiceId=${inv.id}`)
      .set("x-test-user", JSON.stringify(admin));
    const { data } = list.body as { data: { reversedAt: string | null }[] };
    expect(data).toHaveLength(1);
    expect(data[0].reversedAt).not.toBeNull();
    expect((await reverse(admin, `sale_${inv.id}`)).status).toBe(409);
  });

  it("reverses one recorded payment and leaves the rest paid", async () => {
    const inv = await invoice(ownStoreId, 10);
    const paid = await pay(admin, {
      customerId: inv.customerId,
      invoiceId: inv.id,
      amount: 188,
    });
    const { id: paymentId } = paid.body as { id: string };
    expect((await reload(inv.id)).status).toBe("paid");

    const res = await reverse(admin, paymentId);

    expect(res.status).toBe(200);
    expect(await reload(inv.id)).toEqual({
      paidAtSale: 10,
      paidAmount: 10,
      status: "partial",
    });
    expect((await reverse(admin, paymentId)).status).toBe(409);
    expect((await reload(inv.id)).paidAmount).toBe(10);
  });

  it("takes the amount off once when two requests arrive together", async () => {
    const inv = await invoice(ownStoreId, 6);

    const results = await Promise.all([
      reverse(admin, `sale_${inv.id}`),
      reverse(admin, `sale_${inv.id}`),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect((await reload(inv.id)).paidAmount).toBe(0);
    expect(await prisma.payment.count({ where: { invoiceId: inv.id } })).toBe(
      1,
    );
  });

  it("keeps each side to its own money", async () => {
    const own = await invoice(ownStoreId, 6);
    const branch = await invoice(branchId, 6);

    expect((await reverse(admin, `sale_${branch.id}`)).status).toBe(404);
    expect((await reverse(manager, `sale_${own.id}`)).status).toBe(404);
    expect((await reverse(standardManager, `sale_${own.id}`)).status).toBe(403);
    expect((await reverse(manager, `sale_${branch.id}`)).status).toBe(200);
  });

  it("is invisible to another organization", async () => {
    const inv = await invoice(ownStoreId, 6);
    const stranger = {
      id: adminId,
      role: "admin",
      organizationId: otherOrgId,
    };

    expect((await reverse(stranger, `sale_${inv.id}`)).status).toBe(404);
    expect((await reload(inv.id)).paidAmount).toBe(6);
  });

  const rows = async (invoiceId: string) =>
    (
      await prisma.payment.findMany({
        where: { invoiceId },
        orderBy: { amount: "asc" },
      })
    ).map((p) => [Number(p.amount), p.reversedAt ? "reversed" : "paid"]);

  const reversePart = (paymentId: string, amount: number) =>
    request(app.getHttpServer())
      .post(`/payments/${paymentId}/reverse`)
      .set("x-test-user", JSON.stringify(admin))
      .send({ amount, reason: "Entered by mistake" });

  it("reverses part of the money taken at the sale, then the rest", async () => {
    const inv = await invoice(ownStoreId, 6);

    expect((await reversePart(`sale_${inv.id}`, 3)).status).toBe(200);
    expect(await reload(inv.id)).toEqual({
      paidAtSale: 3,
      paidAmount: 3,
      status: "partial",
    });
    expect(await rows(inv.id)).toEqual([[3, "reversed"]]);

    expect((await reversePart(`sale_${inv.id}`, 3.01)).status).toBe(400);
    expect((await reversePart(`sale_${inv.id}`, 3)).status).toBe(200);
    expect((await reload(inv.id)).paidAmount).toBe(0);
  });

  it("splits a recorded payment into what stays and what was reversed", async () => {
    const inv = await invoice(ownStoreId, 0);
    const paid = await pay(admin, {
      customerId: inv.customerId,
      invoiceId: inv.id,
      amount: 6,
    });
    const { id } = paid.body as { id: string };

    const res = await reversePart(id, 2.5);

    expect(res.status).toBe(200);
    expect((res.body as { amount: string }).amount).toBe("2.5");
    expect(await rows(inv.id)).toEqual([
      [2.5, "reversed"],
      [3.5, "paid"],
    ]);
    expect((await reload(inv.id)).paidAmount).toBe(3.5);
    expect((await reversePart(id, 4)).status).toBe(400);
    expect((await reload(inv.id)).paidAmount).toBe(3.5);
  });

  it("tells what is left of a payment how much was reversed", async () => {
    const inv = await invoice(ownStoreId, 6);
    const paid = await pay(admin, {
      customerId: inv.customerId,
      invoiceId: inv.id,
      amount: 10,
    });
    const { id } = paid.body as { id: string };
    await reversePart(id, 4);
    await reversePart(id, 1);
    await reversePart(`sale_${inv.id}`, 2);

    const res = await request(app.getHttpServer())
      .get(`/payments?invoiceId=${inv.id}`)
      .set("x-test-user", JSON.stringify(admin));
    const { data } = res.body as {
      data: {
        amount: string;
        reversedAt: string | null;
        reversedPart: number;
      }[];
    };
    const left = data
      .filter((row) => !row.reversedAt)
      .map((row) => [Number(row.amount), row.reversedPart])
      .sort((a, b) => a[0] - b[0]);

    // 4 of the 6 taken at the sale, and 5 of the 10 paid later.
    expect(left).toEqual([
      [4, 2],
      [5, 5],
    ]);
  });

  it("refuses an amount that isn't money", async () => {
    const inv = await invoice(ownStoreId, 6);

    for (const amount of [0, -1, 1.005]) {
      expect((await reversePart(`sale_${inv.id}`, amount)).status).toBe(400);
    }
    expect((await reload(inv.id)).paidAmount).toBe(6);
  });

  it("needs a reason", async () => {
    const inv = await invoice(ownStoreId, 6);

    expect((await reverse(admin, `sale_${inv.id}`, "   ")).status).toBe(400);
    expect((await reload(inv.id)).paidAmount).toBe(6);
  });
});
