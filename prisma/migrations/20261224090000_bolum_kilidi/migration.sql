-- AlterTable
ALTER TABLE "Chapter" ADD COLUMN     "unlockPrice" INTEGER;

-- CreateTable
CREATE TABLE "ChapterUnlock" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "chapterId" UUID NOT NULL,
    "price" INTEGER NOT NULL,
    "walletTxId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ChapterUnlock_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ChapterUnlock_walletTxId_key" ON "ChapterUnlock"("walletTxId");

-- CreateIndex
CREATE INDEX "ChapterUnlock_chapterId_idx" ON "ChapterUnlock"("chapterId");

-- CreateIndex
CREATE UNIQUE INDEX "ChapterUnlock_userId_chapterId_key" ON "ChapterUnlock"("userId", "chapterId");

-- AddForeignKey
ALTER TABLE "ChapterUnlock" ADD CONSTRAINT "ChapterUnlock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterUnlock" ADD CONSTRAINT "ChapterUnlock_chapterId_fkey" FOREIGN KEY ("chapterId") REFERENCES "Chapter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChapterUnlock" ADD CONSTRAINT "ChapterUnlock_walletTxId_fkey" FOREIGN KEY ("walletTxId") REFERENCES "WalletTx"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Fiyat 1 ile 500 jeton arası (CHAPTER_PRICE_MAX, src/lib/chapter-lock.ts).
ALTER TABLE "Chapter" ADD CONSTRAINT "Chapter_unlock_price_range"
  CHECK ("unlockPrice" IS NULL OR ("unlockPrice" BETWEEN 1 AND 500));
ALTER TABLE "ChapterUnlock" ADD CONSTRAINT "ChapterUnlock_price_positive"
  CHECK ("price" > 0);
