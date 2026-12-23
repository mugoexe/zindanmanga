-- AlterEnum
ALTER TYPE "ReportTarget" ADD VALUE 'LIST';

-- AlterTable
ALTER TABLE "Profile" ADD COLUMN     "showActivity" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ReadingDay" (
    "userId" UUID NOT NULL,
    "day" DATE NOT NULL,

    CONSTRAINT "ReadingDay_pkey" PRIMARY KEY ("userId","day")
);

-- CreateTable
CREATE TABLE "ReadingList" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "title" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500),
    "isPublic" BOOLEAN NOT NULL DEFAULT false,
    "hiddenAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ReadingList_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReadingListItem" (
    "listId" UUID NOT NULL,
    "workId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReadingListItem_pkey" PRIMARY KEY ("listId","workId")
);

-- CreateIndex
CREATE INDEX "ReadingList_ownerId_updatedAt_idx" ON "ReadingList"("ownerId", "updatedAt");

-- CreateIndex
CREATE INDEX "ReadingListItem_listId_createdAt_idx" ON "ReadingListItem"("listId", "createdAt");

-- CreateIndex
CREATE INDEX "ReadingListItem_workId_idx" ON "ReadingListItem"("workId");

-- AddForeignKey
ALTER TABLE "ReadingDay" ADD CONSTRAINT "ReadingDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingList" ADD CONSTRAINT "ReadingList_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingListItem" ADD CONSTRAINT "ReadingListItem_listId_fkey" FOREIGN KEY ("listId") REFERENCES "ReadingList"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReadingListItem" ADD CONSTRAINT "ReadingListItem_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;
