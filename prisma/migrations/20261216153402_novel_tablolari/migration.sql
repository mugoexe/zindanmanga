-- CreateEnum
CREATE TYPE "WorkType" AS ENUM ('NOVEL', 'WEBTOON', 'MANHUA', 'MANGA');

-- CreateEnum
CREATE TYPE "WorkStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "AgeRating" AS ENUM ('GENERAL', 'AGE_13', 'AGE_16', 'AGE_18');

-- CreateEnum
CREATE TYPE "ContentWarning" AS ENUM ('VIOLENCE', 'GORE', 'SEXUAL_CONTENT', 'STRONG_LANGUAGE', 'SUBSTANCE_USE', 'SELF_HARM', 'ABUSE');

-- CreateEnum
CREATE TYPE "ChapterStatus" AS ENUM ('DRAFT', 'SCHEDULED', 'PUBLISHED');

-- CreateTable
CREATE TABLE "Genre" (
    "slug" VARCHAR(40) NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "order" SMALLINT NOT NULL,

    CONSTRAINT "Genre_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "Tag" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(40) NOT NULL,
    "name" VARCHAR(30) NOT NULL,

    CONSTRAINT "Tag_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Work" (
    "id" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "type" "WorkType" NOT NULL DEFAULT 'NOVEL',
    "title" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(140) NOT NULL,
    "synopsis" VARCHAR(2000) NOT NULL,
    "genreSlug" VARCHAR(40) NOT NULL,
    "coverKey" TEXT,
    "ageRating" "AgeRating" NOT NULL,
    "warnings" "ContentWarning"[] DEFAULT ARRAY[]::"ContentWarning"[],
    "status" "WorkStatus" NOT NULL DEFAULT 'DRAFT',
    "language" VARCHAR(10) NOT NULL DEFAULT 'tr',
    "originalConfirmedAt" TIMESTAMPTZ(3),
    "publishedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Work_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WorkTag" (
    "workId" UUID NOT NULL,
    "tagId" UUID NOT NULL,
    "position" SMALLINT NOT NULL,

    CONSTRAINT "WorkTag_pkey" PRIMARY KEY ("workId","tagId")
);

-- CreateTable
CREATE TABLE "Chapter" (
    "id" UUID NOT NULL,
    "workId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "status" "ChapterStatus" NOT NULL DEFAULT 'DRAFT',
    "publishAt" TIMESTAMPTZ(3),
    "publishedAt" TIMESTAMPTZ(3),
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "authorNote" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Chapter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChapterText" (
    "chapterId" UUID NOT NULL,
    "content" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ChapterText_pkey" PRIMARY KEY ("chapterId")
);

-- CreateTable
CREATE TABLE "ChapterVersion" (
    "id" UUID NOT NULL,
    "chapterId" UUID NOT NULL,
    "content" JSONB NOT NULL,
    "wordCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChapterVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LibraryItem" (
    "userId" UUID NOT NULL,
    "workId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LibraryItem_pkey" PRIMARY KEY ("userId","workId")
);

-- CreateTable
CREATE TABLE "ReadingProgress" (
    "userId" UUID NOT NULL,
    "workId" UUID NOT NULL,
    "chapterId" UUID NOT NULL,
    "position" SMALLINT NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReadingProgress_pkey" PRIMARY KEY ("userId","workId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Genre_name_key" ON "Genre"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Tag_slug_key" ON "Tag"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Work_slug_key" ON "Work"("slug");

-- CreateIndex
CREATE INDEX "Work_authorId_updatedAt_idx" ON "Work"("authorId", "updatedAt");

-- CreateIndex
CREATE INDEX "Work_status_publishedAt_idx" ON "Work"("status", "publishedAt");

-- CreateIndex
CREATE INDEX "Work_genreSlug_status_publishedAt_idx" ON "Work"("genreSlug", "status", "publishedAt");

-- CreateIndex
CREATE INDEX "WorkTag_tagId_idx" ON "WorkTag"("tagId");

-- CreateIndex
CREATE UNIQUE INDEX "WorkTag_workId_position_key" ON "WorkTag"("workId", "position");

-- CreateIndex
CREATE INDEX "Chapter_status_publishAt_idx" ON "Chapter"("status", "publishAt");

-- CreateIndex
CREATE UNIQUE INDEX "Chapter_workId_number_key" ON "Chapter"("workId", "number") WHERE ("deletedAt" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "Chapter_id_workId_key" ON "Chapter"("id", "workId");

-- CreateIndex
CREATE INDEX "ChapterVersion_chapterId_createdAt_idx" ON "ChapterVersion"("chapterId", "createdAt");

-- CreateIndex
CREATE INDEX "LibraryItem_userId_createdAt_idx" ON "LibraryItem"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "LibraryItem_workId_idx" ON "LibraryItem"("workId");

-- CreateIndex
CREATE INDEX "ReadingProgress_userId_updatedAt_idx" ON "ReadingProgress"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "ReadingProgress_chapterId_workId_idx" ON "ReadingProgress"("chapterId", "workId");

-- CreateIndex
CREATE INDEX "ReadingProgress_workId_idx" ON "ReadingProgress"("workId");

-- AddForeignKey
ALTER TABLE "Work" ADD CONSTRAINT "Work_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Work" ADD CONSTRAINT "Work_genreSlug_fkey" FOREIGN KEY ("genreSlug") REFERENCES "Genre"("slug") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkTag" ADD CONSTRAINT "WorkTag_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkTag" ADD CONSTRAINT "WorkTag_tagId_fkey" FOREIGN KEY ("tagId") REFERENCES "Tag"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Chapter" ADD CONSTRAINT "Chapter_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterText" ADD CONSTRAINT "ChapterText_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterVersion" ADD CONSTRAINT "ChapterVersion_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryItem" ADD CONSTRAINT "LibraryItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LibraryItem" ADD CONSTRAINT "LibraryItem_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingProgress" ADD CONSTRAINT "ReadingProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingProgress" ADD CONSTRAINT "ReadingProgress_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingProgress" ADD CONSTRAINT "ReadingProgress_chapterId_workId_fkey" FOREIGN KEY ("chapterId", "workId") REFERENCES "Chapter"("id", "workId") ON DELETE CASCADE ON UPDATE CASCADE;

-- Elle eklendi: Prisma şemasında yazılamayan kurallar.
ALTER TABLE "Tag"
  ADD CONSTRAINT "Tag_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE "Work"
  ADD CONSTRAINT "Work_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "Work_title_not_blank" CHECK (btrim("title") <> ''),
  ADD CONSTRAINT "Work_published" CHECK (
    "status" <> 'PUBLISHED'
    OR ("publishedAt" IS NOT NULL AND "originalConfirmedAt" IS NOT NULL)
  );

ALTER TABLE "WorkTag"
  ADD CONSTRAINT "WorkTag_position_range" CHECK ("position" BETWEEN 0 AND 9);

ALTER TABLE "Chapter"
  ADD CONSTRAINT "Chapter_number_positive" CHECK ("number" >= 1),
  ADD CONSTRAINT "Chapter_word_count" CHECK ("wordCount" >= 0),
  ADD CONSTRAINT "Chapter_scheduled" CHECK (("status" = 'SCHEDULED') = ("publishAt" IS NOT NULL)),
  ADD CONSTRAINT "Chapter_published" CHECK ("status" <> 'PUBLISHED' OR "publishedAt" IS NOT NULL);

ALTER TABLE "ReadingProgress"
  ADD CONSTRAINT "ReadingProgress_position_range" CHECK ("position" BETWEEN 0 AND 1000);

-- Tür listesi. Her ortamda aynı olmalı.
INSERT INTO "Genre" ("slug", "name", "order") VALUES
  ('fantastik', 'Fantastik', 1),
  ('bilim-kurgu', 'Bilim kurgu', 2),
  ('romantik', 'Romantik', 3),
  ('macera', 'Macera', 4),
  ('aksiyon', 'Aksiyon', 5),
  ('dram', 'Dram', 6),
  ('gizem', 'Gizem', 7),
  ('gerilim', 'Gerilim', 8),
  ('korku', 'Korku', 9),
  ('dogaustu', 'Doğaüstü', 10),
  ('tarihi', 'Tarihi', 11),
  ('gunluk-yasam', 'Günlük yaşam', 12),
  ('komedi', 'Komedi', 13),
  ('genclik', 'Gençlik', 14);
