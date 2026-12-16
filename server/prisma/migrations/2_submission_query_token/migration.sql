-- AlterTable
ALTER TABLE "FormSubmission" ADD COLUMN "queryTokenHash" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "FormSubmission_queryTokenHash_key" ON "FormSubmission"("queryTokenHash");
