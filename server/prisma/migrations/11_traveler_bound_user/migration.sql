-- Bind a traveler record to a registered Discord (User) account, 1-to-1.
ALTER TABLE "TravelerRecord" ADD COLUMN "boundUserId" TEXT;
CREATE UNIQUE INDEX "TravelerRecord_boundUserId_key" ON "TravelerRecord"("boundUserId");
ALTER TABLE "TravelerRecord" ADD CONSTRAINT "TravelerRecord_boundUserId_fkey"
  FOREIGN KEY ("boundUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
