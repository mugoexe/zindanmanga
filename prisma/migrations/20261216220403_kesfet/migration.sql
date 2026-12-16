-- Harf üçlüleriyle hızlı metin araması.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "WorkStage" AS ENUM ('ONGOING', 'COMPLETED', 'HIATUS');

-- AlterTable
ALTER TABLE "Work" ADD COLUMN     "stage" "WorkStage" NOT NULL DEFAULT 'ONGOING';

-- CreateTable
CREATE TABLE "WorkViewDay" (
    "workId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WorkViewDay_pkey" PRIMARY KEY ("workId","day")
);

-- CreateTable
CREATE TABLE "WorkListing" (
    "workId" UUID NOT NULL,
    "publishedAt" TIMESTAMPTZ(3),
    "chapterCount" INTEGER NOT NULL DEFAULT 0,
    "popularity" INTEGER NOT NULL DEFAULT 0,
    "ratingAverage" DOUBLE PRECISION,
    "ratingScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "searchTitle" TEXT NOT NULL DEFAULT '',
    "searchAuthor" TEXT NOT NULL DEFAULT '',
    "searchText" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "WorkListing_pkey" PRIMARY KEY ("workId")
);

-- CreateIndex
CREATE INDEX "WorkViewDay_day_idx" ON "WorkViewDay"("day");

-- CreateIndex
CREATE INDEX "WorkListing_popularity_publishedAt_workId_idx" ON "WorkListing"("popularity", "publishedAt", "workId");

-- CreateIndex
CREATE INDEX "WorkListing_publishedAt_workId_idx" ON "WorkListing"("publishedAt", "workId");

-- CreateIndex
CREATE INDEX "WorkListing_ratingScore_popularity_workId_idx" ON "WorkListing"("ratingScore", "popularity", "workId");

-- CreateIndex
CREATE INDEX "WorkListing_searchTitle_idx" ON "WorkListing" USING GIN ("searchTitle" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "WorkListing_searchAuthor_idx" ON "WorkListing" USING GIN ("searchAuthor" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "WorkListing_searchText_idx" ON "WorkListing" USING GIN ("searchText" gin_trgm_ops);

-- AddForeignKey
ALTER TABLE "WorkViewDay" ADD CONSTRAINT "WorkViewDay_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkListing" ADD CONSTRAINT "WorkListing_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;
