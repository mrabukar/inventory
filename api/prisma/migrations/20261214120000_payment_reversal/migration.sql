-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'PAYMENT_REVERSED';

-- AlterTable
ALTER TABLE "payment" ADD COLUMN "reversedAt" TIMESTAMP(3),
ADD COLUMN "reversedById" TEXT,
ADD COLUMN "reversalReason" TEXT;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
