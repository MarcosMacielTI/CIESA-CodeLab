-- CreateEnum
CREATE TYPE "ExecutionDispatchStatus" AS ENUM ('PENDING', 'PUBLISHED', 'FAILED');

-- CreateTable
CREATE TABLE "ExecutionDispatch" (
    "id" TEXT NOT NULL,
    "attemptId" TEXT NOT NULL,
    "status" "ExecutionDispatchStatus" NOT NULL DEFAULT 'PENDING',
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExecutionDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExecutionDispatch_attemptId_key" ON "ExecutionDispatch"("attemptId");

-- CreateIndex
CREATE INDEX "ExecutionDispatch_status_idx" ON "ExecutionDispatch"("status");

-- CreateIndex
CREATE INDEX "ExecutionDispatch_createdAt_idx" ON "ExecutionDispatch"("createdAt");

-- AddForeignKey
ALTER TABLE "ExecutionDispatch" ADD CONSTRAINT "ExecutionDispatch_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "Attempt"("id") ON DELETE CASCADE ON UPDATE CASCADE;
