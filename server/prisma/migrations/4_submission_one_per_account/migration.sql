-- One submission per Discord account per form.
-- submitterUserId is nullable (legacy anonymous submissions); Postgres
-- unique indexes treat NULL values as distinct, so existing rows with
-- NULL submitterUserId do not collide and this migration is safe on
-- existing data.
CREATE UNIQUE INDEX "FormSubmission_templateId_submitterUserId_key" ON "FormSubmission"("templateId", "submitterUserId");
