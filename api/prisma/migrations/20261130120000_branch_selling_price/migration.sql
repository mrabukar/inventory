-- AlterTable
ALTER TABLE "inventory" ADD COLUMN "sellingPrice" DECIMAL(10,2);

-- Branches keep selling at the organization's price until they get their own:
-- copy today's product price onto the stock credit branches already hold.
UPDATE "inventory" i
SET "sellingPrice" = p."sellingPrice"
FROM "product" p, "store" s
WHERE p."id" = i."productId"
  AND s."id" = i."storeId"
  AND s."type" = 'credit';
