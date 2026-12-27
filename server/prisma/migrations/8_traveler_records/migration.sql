-- 入境旅客歸檔 (admin-only traveler archive).
CREATE TABLE "TravelerRecord" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "discordHandle" TEXT,
    "discordId" TEXT,
    "nationality" TEXT,
    "entryDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "exitDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT '已入境',
    "note" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "sourceSubmissionId" TEXT,
    "createdByDiscordId" TEXT NOT NULL,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TravelerRecord_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TravelerRecord_status_entryDate_idx" ON "TravelerRecord"("status", "entryDate");
CREATE INDEX "TravelerRecord_sourceSubmissionId_idx" ON "TravelerRecord"("sourceSubmissionId");
