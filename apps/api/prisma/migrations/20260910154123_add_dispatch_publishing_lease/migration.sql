-- AlterEnum
ALTER TYPE "ExecutionDispatchStatus" ADD VALUE 'PUBLISHING';

-- AlterTable
ALTER TABLE "ExecutionDispatch" ADD COLUMN     "publishingAt" TIMESTAMP(3);
