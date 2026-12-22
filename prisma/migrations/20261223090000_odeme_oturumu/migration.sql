-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "expiresAt" TIMESTAMPTZ(3),
ADD COLUMN     "paymentToken" VARCHAR(100);

-- CreateIndex
CREATE UNIQUE INDEX "Order_paymentToken_key" ON "Order"("paymentToken");

-- CreateIndex
CREATE INDEX "Order_status_expiresAt_idx" ON "Order"("status", "expiresAt");

