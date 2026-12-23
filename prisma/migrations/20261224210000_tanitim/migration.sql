-- CreateEnum
CREATE TYPE "PromoPlacement" AS ENUM ('WORK_PAGE', 'CHAPTER_END');

-- CreateTable
CREATE TABLE "Promo" (
    "id" UUID NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "body" VARCHAR(200) NOT NULL,
    "href" VARCHAR(300) NOT NULL,
    "placement" "PromoPlacement" NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Promo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Promo_placement_endedAt_idx" ON "Promo"("placement", "endedAt");

-- CreateIndex
CREATE INDEX "Promo_createdById_idx" ON "Promo"("createdById");

-- AddForeignKey
ALTER TABLE "Promo" ADD CONSTRAINT "Promo_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

