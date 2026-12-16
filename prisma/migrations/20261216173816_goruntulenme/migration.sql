-- CreateTable
CREATE TABLE "ChapterView" (
    "chapterId" UUID NOT NULL,
    "workId" UUID NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ChapterView_pkey" PRIMARY KEY ("chapterId")
);

-- CreateIndex
CREATE INDEX "ChapterView_workId_idx" ON "ChapterView"("workId");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterView_chapterId_workId_key" ON "ChapterView"("chapterId", "workId");

-- AddForeignKey
ALTER TABLE "ChapterView" ADD CONSTRAINT "ChapterView_chapterId_workId_fkey" FOREIGN KEY ("chapterId", "workId") REFERENCES "Chapter"("id", "workId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterView" ADD CONSTRAINT "ChapterView_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;
