-- CreateEnum
CREATE TYPE "InvoiceDiscountStatus" AS ENUM ('pending', 'applied', 'rejected', 'removed');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'DISCOUNT_REQUESTED';
ALTER TYPE "AuditAction" ADD VALUE 'DISCOUNT_APPLIED';
ALTER TYPE "AuditAction" ADD VALUE 'DISCOUNT_REJECTED';
ALTER TYPE "AuditAction" ADD VALUE 'DISCOUNT_REMOVED';

-- AlterTable
ALTER TABLE "sale" ADD COLUMN     "laterDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sale_item" ADD COLUMN     "laterDiscountShare" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "invoice_discount" (
    "id" TEXT NOT NULL,
    "invoiceId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "status" "InvoiceDiscountStatus" NOT NULL,
    "type" "DiscountType" NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "shares" JSONB,
    "reason" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "removedById" TEXT,
    "removedAt" TIMESTAMP(3),
    "removalReason" TEXT,

    CONSTRAINT "invoice_discount_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "invoice_discount_invoiceId_idx" ON "invoice_discount"("invoiceId");

-- CreateIndex
CREATE INDEX "invoice_discount_organizationId_status_idx" ON "invoice_discount"("organizationId", "status");

-- AddForeignKey
ALTER TABLE "invoice_discount" ADD CONSTRAINT "invoice_discount_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_discount" ADD CONSTRAINT "invoice_discount_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_discount" ADD CONSTRAINT "invoice_discount_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_discount" ADD CONSTRAINT "invoice_discount_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_discount" ADD CONSTRAINT "invoice_discount_removedById_fkey" FOREIGN KEY ("removedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

