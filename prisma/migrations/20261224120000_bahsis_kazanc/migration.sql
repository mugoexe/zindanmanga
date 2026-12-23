-- CreateEnum
CREATE TYPE "EarningSource" AS ENUM ('UNLOCK', 'TIP');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'TIP';

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN     "tipId" UUID;

-- CreateTable
CREATE TABLE "Tip" (
    "id" UUID NOT NULL,
    "senderId" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "workId" UUID,
    "amount" INTEGER NOT NULL,
    "message" VARCHAR(280),
    "walletTxId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tip_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuthorEarning" (
    "id" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "source" "EarningSource" NOT NULL,
    "gross" INTEGER NOT NULL,
    "feePercent" INTEGER NOT NULL,
    "fee" INTEGER NOT NULL,
    "net" INTEGER NOT NULL,
    "walletTxId" UUID NOT NULL,
    "unlockId" UUID,
    "tipId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthorEarning_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tip_walletTxId_key" ON "Tip"("walletTxId");

-- CreateIndex
CREATE INDEX "Tip_authorId_id_idx" ON "Tip"("authorId", "id");

-- CreateIndex
CREATE INDEX "Tip_senderId_idx" ON "Tip"("senderId");

-- CreateIndex
CREATE INDEX "Tip_workId_idx" ON "Tip"("workId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthorEarning_walletTxId_key" ON "AuthorEarning"("walletTxId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthorEarning_unlockId_key" ON "AuthorEarning"("unlockId");

-- CreateIndex
CREATE UNIQUE INDEX "AuthorEarning_tipId_key" ON "AuthorEarning"("tipId");

-- CreateIndex
CREATE INDEX "AuthorEarning_authorId_id_idx" ON "AuthorEarning"("authorId", "id");

-- CreateIndex
CREATE INDEX "Notification_tipId_idx" ON "Notification"("tipId");

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_tipId_fkey" FOREIGN KEY ("tipId") REFERENCES "Tip"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tip" ADD CONSTRAINT "Tip_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tip" ADD CONSTRAINT "Tip_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tip" ADD CONSTRAINT "Tip_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Tip" ADD CONSTRAINT "Tip_walletTxId_fkey" FOREIGN KEY ("walletTxId") REFERENCES "WalletTx"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthorEarning" ADD CONSTRAINT "AuthorEarning_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthorEarning" ADD CONSTRAINT "AuthorEarning_walletTxId_fkey" FOREIGN KEY ("walletTxId") REFERENCES "WalletTx"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthorEarning" ADD CONSTRAINT "AuthorEarning_unlockId_fkey" FOREIGN KEY ("unlockId") REFERENCES "ChapterUnlock"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuthorEarning" ADD CONSTRAINT "AuthorEarning_tipId_fkey" FOREIGN KEY ("tipId") REFERENCES "Tip"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Bahşiş 1 ile 1000 jeton (TIP_MAX, src/lib/tips.ts); kendine bahşiş yok.
ALTER TABLE "Tip"
  ADD CONSTRAINT "Tip_amount_range" CHECK ("amount" BETWEEN 1 AND 1000),
  ADD CONSTRAINT "Tip_not_self" CHECK ("senderId" <> "authorId");

-- Pay 0-50 arası; kesinti ve net brütü tam olarak böler; kaynağın kaydı var.
ALTER TABLE "AuthorEarning"
  ADD CONSTRAINT "AuthorEarning_amounts" CHECK (
    "gross" > 0 AND "fee" >= 0 AND "net" >= 0 AND "fee" + "net" = "gross"
    AND "feePercent" BETWEEN 0 AND 50),
  ADD CONSTRAINT "AuthorEarning_source" CHECK (
    ("source" = 'TIP' AND "tipId" IS NOT NULL AND "unlockId" IS NULL)
    OR ("source" = 'UNLOCK' AND "tipId" IS NULL));

-- Kazanç kaydı değiştirilemez ve silinemez. Tek istisna: yazar hesabını
-- silince bölüm ve açma kaydı gider, kazançtaki bağlantı boşalır (SetNull).
CREATE FUNCTION "author_earning_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."unlockId" IS NULL AND OLD."unlockId" IS NOT NULL
    AND (NEW."authorId", NEW."source", NEW."gross", NEW."feePercent", NEW."fee",
         NEW."net", NEW."walletTxId", NEW."tipId", NEW."createdAt")
      IS NOT DISTINCT FROM
        (OLD."authorId", OLD."source", OLD."gross", OLD."feePercent", OLD."fee",
         OLD."net", OLD."walletTxId", OLD."tipId", OLD."createdAt")
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'AuthorEarning kaydı değiştirilemez';
END;
$$;

CREATE TRIGGER "AuthorEarning_append_only"
  BEFORE UPDATE OR DELETE ON "AuthorEarning"
  FOR EACH ROW EXECUTE FUNCTION "author_earning_append_only"();
