-- CreateEnum
CREATE TYPE "PageStatus" AS ENUM ('PENDING', 'UPLOADED', 'PROCESSING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "ChapterPage" (
    "id" UUID NOT NULL,
    "chapterId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "sourceKey" VARCHAR(200) NOT NULL,
    "contentType" VARCHAR(20) NOT NULL,
    "bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "blurhash" VARCHAR(100),
    "status" "PageStatus" NOT NULL DEFAULT 'PENDING',
    "error" VARCHAR(40),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ChapterPage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChapterPage_sourceKey_key" ON "ChapterPage"("sourceKey");

-- CreateIndex
CREATE INDEX "ChapterPage_status_createdAt_idx" ON "ChapterPage"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterPage_chapterId_position_key" ON "ChapterPage"("chapterId", "position");

-- AddForeignKey
ALTER TABLE "ChapterPage" ADD CONSTRAINT "ChapterPage_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;
