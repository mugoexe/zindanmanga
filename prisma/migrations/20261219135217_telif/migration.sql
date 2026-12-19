-- CreateEnum
CREATE TYPE "CopyrightStatus" AS ENUM ('OPEN', 'REMOVED', 'REJECTED', 'RESTORED');

-- AlterEnum
ALTER TYPE "ModerationKind" ADD VALUE 'COPYRIGHT_REMOVED';

-- CreateTable
CREATE TABLE "CopyrightClaim" (
    "id" UUID NOT NULL,
    "targetType" "ReportTarget" NOT NULL,
    "targetId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "claimantName" VARCHAR(100) NOT NULL,
    "claimantEmail" VARCHAR(200) NOT NULL,
    "claimantUserId" UUID,
    "original" VARCHAR(1000) NOT NULL,
    "evidence" VARCHAR(4000) NOT NULL,
    "snapshot" VARCHAR(4000) NOT NULL,
    "status" "CopyrightStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(3),
    "decidedById" UUID,
    "actionId" UUID,

    CONSTRAINT "CopyrightClaim_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CopyrightClaim_actionId_key" ON "CopyrightClaim"("actionId");

-- CreateIndex
CREATE INDEX "CopyrightClaim_status_createdAt_idx" ON "CopyrightClaim"("status", "createdAt");

-- CreateIndex
CREATE INDEX "CopyrightClaim_targetType_targetId_idx" ON "CopyrightClaim"("targetType", "targetId");

-- CreateIndex
CREATE INDEX "CopyrightClaim_ownerId_idx" ON "CopyrightClaim"("ownerId");

-- CreateIndex
CREATE INDEX "CopyrightClaim_claimantUserId_idx" ON "CopyrightClaim"("claimantUserId");

-- CreateIndex
CREATE INDEX "CopyrightClaim_decidedById_idx" ON "CopyrightClaim"("decidedById");

-- AddForeignKey
ALTER TABLE "CopyrightClaim" ADD CONSTRAINT "CopyrightClaim_claimantUserId_fkey" FOREIGN KEY ("claimantUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CopyrightClaim" ADD CONSTRAINT "CopyrightClaim_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CopyrightClaim" ADD CONSTRAINT "CopyrightClaim_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "ModerationAction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
