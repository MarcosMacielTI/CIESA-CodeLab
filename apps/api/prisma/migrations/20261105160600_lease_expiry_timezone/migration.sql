ALTER TABLE "Attempt"
ALTER COLUMN "executionLeaseExpiresAt" TYPE TIMESTAMPTZ(3)
USING "executionLeaseExpiresAt" AT TIME ZONE 'UTC';
