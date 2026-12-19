-- CreateEnum
CREATE TYPE "FilterAction" AS ENUM ('BLOCK', 'REVIEW');

-- AlterEnum
ALTER TYPE "ChapterStatus" ADD VALUE 'PENDING_REVIEW';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "ModerationKind" ADD VALUE 'AUTO_HIDDEN';
ALTER TYPE "ModerationKind" ADD VALUE 'CHAPTER_APPROVED';
ALTER TYPE "ModerationKind" ADD VALUE 'CHAPTER_DECLINED';

-- AlterEnum
ALTER TYPE "ReportReason" ADD VALUE 'FILTER';

-- AlterTable
ALTER TABLE "ModerationAction" ALTER COLUMN "moderatorId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Report" ALTER COLUMN "reporterId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "BlockedTerm" (
    "id" UUID NOT NULL,
    "term" VARCHAR(100) NOT NULL,
    "action" "FilterAction" NOT NULL,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlockedTerm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SiteSetting" (
    "key" VARCHAR(50) NOT NULL,
    "value" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SiteSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "BlockedTerm_term_key" ON "BlockedTerm"("term");

-- CreateIndex
CREATE INDEX "BlockedTerm_createdById_idx" ON "BlockedTerm"("createdById");

-- AddForeignKey
ALTER TABLE "BlockedTerm" ADD CONSTRAINT "BlockedTerm_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
