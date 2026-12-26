-- Ally flag thumbnail (data URL) shown on the public allies page.
-- Nullable: existing rows keep NULL and render the globe icon.
ALTER TABLE "DiplomaticRelation" ADD COLUMN "flagImage" TEXT;
