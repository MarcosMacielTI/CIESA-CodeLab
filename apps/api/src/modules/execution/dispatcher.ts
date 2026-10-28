import type { ExecutionJob } from '@ciesa/contracts';
import type { ExecutionQueue } from '@ciesa/shared';
import { prisma } from '../../lib/prisma.js';

export class ExecutionDispatchNotFoundError extends Error {
  constructor() {
    super('Execution dispatch not found');
    this.name = 'ExecutionDispatchNotFoundError';
  }
}

export type DispatchResult = {
  dispatchId: string;
  job: ExecutionJob;
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Execution dispatch failed';
}

const dispatchLeaseMs = 30_000;

export async function publishExecutionDispatch(dispatchId: string, queue: ExecutionQueue): Promise<DispatchResult> {
  const now = new Date();
  const staleLease = new Date(now.getTime() - dispatchLeaseMs);
  const claimed = await prisma.executionDispatch.updateMany({
    where: {
      id: dispatchId,
      OR: [
        { status: { in: ['PENDING', 'FAILED'] } },
        { status: 'PUBLISHING', publishingAt: { lt: staleLease } }
      ]
    },
    data: { status: 'PUBLISHING', publishingAt: now, lastError: null }
  });

  if (claimed.count === 0) {
    const existing = await prisma.executionDispatch.findUnique({ where: { id: dispatchId }, select: { id: true } });
    if (!existing) throw new ExecutionDispatchNotFoundError();
    throw new Error('Execution dispatch is already claimed or published');
  }

  const dispatch = await prisma.executionDispatch.findUnique({
    where: { id: dispatchId },
    select: {
      id: true,
      status: true,
      attempt: {
        select: {
          id: true,
          status: true,
          submissionId: true,
          submission: { select: { language: true } }
        }
      }
    }
  });

  if (!dispatch) throw new ExecutionDispatchNotFoundError();

  const job: ExecutionJob = {
    contractVersion: '1.0',
    submissionId: dispatch.attempt.submissionId,
    attemptId: dispatch.attempt.id,
    language: dispatch.attempt.submission.language
  };

  try {
    await queue.enqueue(job);
  } catch (error) {
    await prisma.executionDispatch.update({
      where: { id: dispatch.id },
      data: {
        status: 'FAILED',
        retryCount: { increment: 1 },
        publishingAt: null,
        lastError: errorMessage(error)
      }
    });
    throw error;
  }

  await prisma.$transaction(async (transaction) => {
    await transaction.executionDispatch.update({
      where: { id: dispatch.id },
      data: { status: 'PUBLISHED', publishingAt: null, publishedAt: new Date() }
    });

    await transaction.attempt.updateMany({
      where: { id: dispatch.attempt.id, status: 'CREATED' },
      data: { status: 'QUEUED' }
    });
  });

  return { dispatchId: dispatch.id, job };
}

export async function publishNextExecutionDispatch(queue: ExecutionQueue): Promise<DispatchResult | null> {
  const dispatch = await prisma.executionDispatch.findFirst({
    where: { status: 'PENDING' },
    orderBy: { createdAt: 'asc' },
    select: { id: true }
  });

  if (!dispatch) return null;
  return publishExecutionDispatch(dispatch.id, queue);
}
