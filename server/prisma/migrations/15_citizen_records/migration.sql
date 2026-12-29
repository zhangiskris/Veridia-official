-- 國民資料歸檔: citizen archive with fixed ID card number (VDR-C + 9 digits)
-- and reissuable passport numbers (random 9 digits, history retained).
CREATE TABLE "CitizenRecord" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "discordHandle" TEXT,
    "discordId" TEXT,
    "nationality" TEXT,
    "note" TEXT,
    "idCardNo" TEXT,
    "idVerifyToken" TEXT,
    "boundUserId" TEXT,
    "createdByDiscordId" TEXT NOT NULL,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CitizenRecord_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CitizenRecord_idCardNo_key" ON "CitizenRecord"("idCardNo");
CREATE UNIQUE INDEX "CitizenRecord_boundUserId_key" ON "CitizenRecord"("boundUserId");
ALTER TABLE "CitizenRecord" ADD CONSTRAINT "CitizenRecord_boundUserId_fkey"
    FOREIGN KEY ("boundUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "CitizenPassport" (
    "id" TEXT NOT NULL,
    "citizenId" TEXT NOT NULL,
    "passportNo" TEXT NOT NULL,
    "verifyToken" TEXT,
    "status" TEXT NOT NULL DEFAULT '有效',
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CitizenPassport_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CitizenPassport_passportNo_key" ON "CitizenPassport"("passportNo");
CREATE INDEX "CitizenPassport_citizenId_status_idx" ON "CitizenPassport"("citizenId", "status");
ALTER TABLE "CitizenPassport" ADD CONSTRAINT "CitizenPassport_citizenId_fkey"
    FOREIGN KEY ("citizenId") REFERENCES "CitizenRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CitizenRecord" ADD COLUMN "idCardStatus" TEXT NOT NULL DEFAULT '有效';
