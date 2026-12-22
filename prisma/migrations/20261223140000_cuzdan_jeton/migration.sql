-- CreateEnum
CREATE TYPE "WalletTxKind" AS ENUM ('PURCHASE', 'SPEND', 'REFUND', 'ADJUSTMENT');

-- CreateEnum
CREATE TYPE "TokenPurchaseStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED');

-- CreateTable
CREATE TABLE "Wallet" (
    "userId" UUID NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Wallet_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "WalletTx" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "kind" "WalletTxKind" NOT NULL,
    "amount" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "purchaseId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WalletTx_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TokenPurchase" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "packId" VARCHAR(20) NOT NULL,
    "tokens" INTEGER NOT NULL,
    "priceKurus" INTEGER NOT NULL,
    "status" "TokenPurchaseStatus" NOT NULL DEFAULT 'PENDING',
    "contactEmail" VARCHAR(254) NOT NULL,
    "paymentToken" VARCHAR(100),
    "paymentRef" VARCHAR(40),
    "paidAt" TIMESTAMPTZ(3),
    "expiresAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "waiverAcceptedAt" TIMESTAMPTZ(3) NOT NULL,
    "termsVersion" VARCHAR(20) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TokenPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WalletTx_key_key" ON "WalletTx"("key");

-- CreateIndex
CREATE UNIQUE INDEX "WalletTx_purchaseId_key" ON "WalletTx"("purchaseId");

-- CreateIndex
CREATE INDEX "WalletTx_userId_id_idx" ON "WalletTx"("userId", "id");

-- CreateIndex
CREATE UNIQUE INDEX "TokenPurchase_paymentToken_key" ON "TokenPurchase"("paymentToken");

-- CreateIndex
CREATE UNIQUE INDEX "TokenPurchase_paymentRef_key" ON "TokenPurchase"("paymentRef");

-- CreateIndex
CREATE INDEX "TokenPurchase_userId_createdAt_idx" ON "TokenPurchase"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "TokenPurchase_status_expiresAt_idx" ON "TokenPurchase"("status", "expiresAt");

-- AddForeignKey
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletTx" ADD CONSTRAINT "WalletTx_userId_fkey" FOREIGN KEY ("userId") REFERENCES "Wallet"("userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WalletTx" ADD CONSTRAINT "WalletTx_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "TokenPurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TokenPurchase" ADD CONSTRAINT "TokenPurchase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Bakiye eksiye düşmez; hareket sıfır olamaz, sonrası da eksi olamaz.
ALTER TABLE "Wallet" ADD CONSTRAINT "Wallet_balance_nonnegative" CHECK ("balance" >= 0);
ALTER TABLE "WalletTx"
  ADD CONSTRAINT "WalletTx_amount_nonzero" CHECK ("amount" <> 0),
  ADD CONSTRAINT "WalletTx_balance_after_nonnegative" CHECK ("balanceAfter" >= 0),
  ADD CONSTRAINT "WalletTx_purchase_is_credit" CHECK ("purchaseId" IS NULL OR ("kind" = 'PURCHASE' AND "amount" > 0));
ALTER TABLE "TokenPurchase"
  ADD CONSTRAINT "TokenPurchase_positive" CHECK ("tokens" > 0 AND "priceKurus" > 0),
  ADD CONSTRAINT "TokenPurchase_paid" CHECK (("status" = 'PAID') = ("paidAt" IS NOT NULL) AND ("status" <> 'PAID' OR "paymentRef" IS NOT NULL)),
  ADD CONSTRAINT "TokenPurchase_cancelled" CHECK (("status" = 'CANCELLED') = ("cancelledAt" IS NOT NULL));

-- Hareket kaydı değiştirilemez ve silinemez. TRUNCATE bu tetikleyiciye
-- takılmaz, yalnızca test veritabanını sıfırlarken kullanılır.
CREATE FUNCTION "wallet_tx_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'WalletTx kaydı değiştirilemez';
END;
$$;

CREATE TRIGGER "WalletTx_append_only"
  BEFORE UPDATE OR DELETE ON "WalletTx"
  FOR EACH ROW EXECUTE FUNCTION "wallet_tx_append_only"();
