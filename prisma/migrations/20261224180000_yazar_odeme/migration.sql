-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('PENDING', 'APPROVED', 'PAID', 'REJECTED');

-- CreateTable
CREATE TABLE "Payout" (
    "id" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'PENDING',
    "reviewedById" UUID,
    "reviewedAt" TIMESTAMPTZ(3),
    "paidAt" TIMESTAMPTZ(3),
    "reference" VARCHAR(120),
    "rejectReason" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Payout_authorId_id_idx" ON "Payout"("authorId", "id");

-- CreateIndex
CREATE INDEX "Payout_status_id_idx" ON "Payout"("status", "id");

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payout" ADD CONSTRAINT "Payout_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Tutar pozitif; karar alanları durumla tutarlı.
ALTER TABLE "Payout"
  ADD CONSTRAINT "Payout_amount_check" CHECK ("amount" > 0),
  ADD CONSTRAINT "Payout_review_check" CHECK (
    ("status" = 'PENDING') = ("reviewedAt" IS NULL)
    AND ("status" = 'PAID') = ("paidAt" IS NOT NULL)
    AND ("status" = 'REJECTED' OR "rejectReason" IS NULL)
  );

-- Yazar başına tek açık talep: eşzamanlı iki talep birden açılamaz.
CREATE UNIQUE INDEX "Payout_open_per_author"
  ON "Payout"("authorId") WHERE "status" IN ('PENDING', 'APPROVED');

-- Talep silinmez; kapanmış (ödenmiş ya da reddedilmiş) talep değişmez,
-- tutar ve yazar hiç değişmez.
CREATE FUNCTION "payout_guard"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Payout kaydı silinemez';
  END IF;
  IF OLD."status" IN ('PAID', 'REJECTED')
     OR NEW."amount" <> OLD."amount"
     OR NEW."authorId" <> OLD."authorId" THEN
    RAISE EXCEPTION 'Kapanmış Payout kaydı değiştirilemez';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Payout_guard"
  BEFORE UPDATE OR DELETE ON "Payout"
  FOR EACH ROW EXECUTE FUNCTION "payout_guard"();
