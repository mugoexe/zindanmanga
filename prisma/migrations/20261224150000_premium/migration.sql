-- CreateEnum
CREATE TYPE "PremiumPlan" AS ENUM ('MONTHLY', 'YEARLY');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'PREMIUM_ENDING';

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "premiumUntil" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "PremiumPurchase" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "plan" "PremiumPlan" NOT NULL,
    "price" INTEGER NOT NULL,
    "days" INTEGER NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "walletTxId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PremiumPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PremiumPurchase_walletTxId_key" ON "PremiumPurchase"("walletTxId");

-- CreateIndex
CREATE INDEX "PremiumPurchase_userId_id_idx" ON "PremiumPurchase"("userId", "id");

-- AddForeignKey
ALTER TABLE "PremiumPurchase" ADD CONSTRAINT "PremiumPurchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PremiumPurchase" ADD CONSTRAINT "PremiumPurchase_walletTxId_fkey" FOREIGN KEY ("walletTxId") REFERENCES "WalletTx"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Tutar ve süre sınırları; bitiş başlangıçtan tam "days" gün sonra.
ALTER TABLE "PremiumPurchase"
  ADD CONSTRAINT "PremiumPurchase_price_check" CHECK ("price" > 0),
  ADD CONSTRAINT "PremiumPurchase_days_check" CHECK ("days" BETWEEN 1 AND 366),
  ADD CONSTRAINT "PremiumPurchase_period_check"
    CHECK ("endsAt" = "startsAt" + make_interval(days => "days"));

-- Satın alma kaydı değiştirilemez ve silinemez.
CREATE FUNCTION "premium_purchase_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'PremiumPurchase kaydı değiştirilemez';
END;
$$;

CREATE TRIGGER "PremiumPurchase_append_only"
  BEFORE UPDATE OR DELETE ON "PremiumPurchase"
  FOR EACH ROW EXECUTE FUNCTION "premium_purchase_append_only"();
