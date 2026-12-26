-- Track when a submission was rejected so it can be auto-deleted after
-- a 7-day cooldown, allowing the applicant to apply again.
ALTER TABLE "FormSubmission" ADD COLUMN "rejectedAt" TIMESTAMP(3);

-- Existing rejected rows: use their last update as the rejection time.
UPDATE "FormSubmission"
SET "rejectedAt" = "updatedAt"
WHERE "status" = '已駁回' AND "rejectedAt" IS NULL;

CREATE INDEX "FormSubmission_status_rejectedAt_idx"
ON "FormSubmission"("status", "rejectedAt");
