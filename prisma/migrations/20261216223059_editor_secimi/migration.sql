-- CreateTable
CREATE TABLE "EditorPick" (
    "workId" UUID NOT NULL,
    "editorId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EditorPick_pkey" PRIMARY KEY ("workId")
);

-- CreateIndex
CREATE INDEX "EditorPick_createdAt_idx" ON "EditorPick"("createdAt");

-- CreateIndex
CREATE INDEX "EditorPick_editorId_idx" ON "EditorPick"("editorId");

-- AddForeignKey
ALTER TABLE "EditorPick" ADD CONSTRAINT "EditorPick_workId_fkey" FOREIGN KEY ("workId") REFERENCES "Work"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EditorPick" ADD CONSTRAINT "EditorPick_editorId_fkey" FOREIGN KEY ("editorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
