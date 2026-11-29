ALTER TABLE "Attempt"
ADD COLUMN "executionLeaseToken" TEXT,
ADD COLUMN "executionLeaseExpiresAt" TIMESTAMP(3);

CREATE INDEX "Attempt_executionLeaseExpiresAt_idx"
ON "Attempt"("executionLeaseExpiresAt");
