-- CreateEnum
CREATE TYPE "DiscountType" AS ENUM ('amount', 'each', 'percent');

-- AlterTable
ALTER TABLE "sale" ADD COLUMN "saleDiscountType" "DiscountType",
ADD COLUMN "saleDiscountValue" DECIMAL(10,2),
ADD COLUMN "saleDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sale_item" ADD COLUMN "itemDiscountType" "DiscountType",
ADD COLUMN "itemDiscountValue" DECIMAL(10,2),
ADD COLUMN "itemDiscount" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN "saleDiscountShare" DECIMAL(10,2) NOT NULL DEFAULT 0;
