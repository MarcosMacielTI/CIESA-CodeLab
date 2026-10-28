-- CreateEnum
CREATE TYPE "AttemptStatus" AS ENUM ('CREATED', 'QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'TIMEOUT', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AttemptErrorCategory" AS ENUM ('NONE', 'SOURCE_RETRIEVAL', 'REDIS', 'DOCKER', 'SANDBOX', 'RUNTIME', 'WORKER', 'PERSISTENCE', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ExecutionVerdict" AS ENUM ('ACCEPTED', 'WRONG_ANSWER', 'COMPILE_ERROR', 'RUNTIME_ERROR', 'TIME_LIMIT', 'MEMORY_LIMIT', 'OUTPUT_LIMIT', 'SYSTEM_ERROR');

-- CreateTable
CREATE TABLE "Attempt" (
    "id" TEXT NOT NULL,
    "submissionId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "status" "AttemptStatus" NOT NULL DEFAULT 'CREATED',
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "errorCategory" "AttemptErrorCategory",
    "verdict" "ExecutionVerdict",
    "stdout" TEXT,
    "stderr" TEXT,
    "compilationOutput" TEXT,
    "exitCode" INTEGER,
    "executionTimeMs" INTEGER,
    "memoryUsedBytes" BIGINT,
    "errorCode" TEXT,
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Attempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Attempt_submissionId_idx" ON "Attempt"("submissionId");

-- CreateIndex
CREATE INDEX "Attempt_status_idx" ON "Attempt"("status");

-- CreateIndex
CREATE INDEX "Attempt_createdAt_idx" ON "Attempt"("createdAt");

-- CreateIndex
CREATE INDEX "Attempt_submissionId_status_idx" ON "Attempt"("submissionId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Attempt_submissionId_attemptNumber_key" ON "Attempt"("submissionId", "attemptNumber");

-- AddForeignKey
ALTER TABLE "Attempt" ADD CONSTRAINT "Attempt_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "Submission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
