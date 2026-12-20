-- AlterTable
ALTER TABLE "ChapterPage" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "segments" JSONB;

-- CreateTable
CREATE TABLE "StorageGarbage" (
    "id" UUID NOT NULL,
    "key" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StorageGarbage_pkey" PRIMARY KEY ("id")
);

-- Sayfa satırı nasıl silinirse silinsin (bölüm, eser ya da hesap silmenin
-- zincirlemesi dahil) dosyaları silinecekler tablosuna yazılır.
CREATE FUNCTION "collect_page_files"() RETURNS trigger AS $$
BEGIN
  INSERT INTO "StorageGarbage" ("id", "key")
  SELECT gen_random_uuid(), "key" FROM (
    SELECT OLD."sourceKey" AS "key"
    UNION ALL
    SELECT jsonb_path_query(COALESCE(OLD."segments", '[]'::jsonb), '$[*].variants[*].webp') #>> '{}'
    UNION ALL
    SELECT jsonb_path_query(COALESCE(OLD."segments", '[]'::jsonb), '$[*].variants[*].avif') #>> '{}'
  ) AS "files"
  WHERE "key" IS NOT NULL;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "ChapterPage_collect_files"
AFTER DELETE ON "ChapterPage"
FOR EACH ROW EXECUTE FUNCTION "collect_page_files"();
