import type { ExecutionResult } from '@ciesa/contracts';

export type AttemptResultUpdate = {
  status: 'COMPLETED' | 'FAILED' | 'TIMEOUT' | 'CANCELLED';
  verdict: ExecutionResult['verdict'];
  stdout: string;
  stderr: string;
  compilationOutput: string | null;
  exitCode: number | null;
  executionTimeMs: number | null;
  memoryUsedBytes: number | null;
  errorCode: string | null;
  failureReason: string | null;
  startedAt: Date | null;
  finishedAt: Date;
};

export type ResultMapperTimestamps = {
  startedAt?: Date | null;
  finishedAt?: Date;
};

export function mapExecutionResultToAttemptUpdate(
  result: ExecutionResult,
  timestamps: ResultMapperTimestamps = {}
): AttemptResultUpdate {
  if (result.status !== 'COMPLETED' && result.status !== 'FAILED' && result.status !== 'TIMEOUT' && result.status !== 'CANCELLED') {
    throw new Error(`Cannot persist non-terminal execution status: ${result.status}`);
  }

  return {
    status: result.status,
    verdict: result.verdict,
    stdout: result.stdout,
    stderr: result.stderr,
    compilationOutput: result.compilationOutput,
    exitCode: result.exitCode,
    executionTimeMs: result.executionTimeMs,
    memoryUsedBytes: result.memoryUsedBytes,
    errorCode: result.errorCode,
    failureReason: result.failureReason,
    startedAt: timestamps.startedAt ?? null,
    finishedAt: timestamps.finishedAt ?? new Date()
  };
}