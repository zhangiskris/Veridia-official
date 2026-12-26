-- National anthem shown on the home page (國家象徵 section).
-- Nullable: the front end falls back to the default anthem when blank.
ALTER TABLE "SiteConfig" ADD COLUMN "anthemTitle" TEXT;
ALTER TABLE "SiteConfig" ADD COLUMN "anthemAltTitle" TEXT;
ALTER TABLE "SiteConfig" ADD COLUMN "anthemUrl" TEXT;
