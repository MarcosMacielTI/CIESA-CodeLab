import { describe, expect, it } from 'vitest';
import type { ExecutionResult } from '@ciesa/contracts';

import { mapExecutionResultToAttemptUpdate } from './result-mapper.js';

const timestamps = {
  startedAt: new Date('2026-09-15T10:00:00.000Z'),
  finishedAt: new Date('2026-09-15T10:00:01.000Z')
};

function result(overrides: Partial<ExecutionResult> = {}): ExecutionResult {
  return {
    contractVersion: '1.0',
    submissionId: 'submission-1',
    attemptId: 'attempt-1',
    status: 'COMPLETED',
    verdict: 'ACCEPTED',
    stdout: 'ok',
    stderr: '',
    compilationOutput: null,
    exitCode: 0,
    executionTimeMs: 100,
    memoryUsedBytes: 4096,
    errorCode: null,
    failureReason: null,
    ...overrides
  };
}

describe('ExecutionResult mapper', () => {
  it('maps a successful result without side effects', () => {
    expect(mapExecutionResultToAttemptUpdate(result(), timestamps)).toEqual({
      status: 'COMPLETED',
      verdict: 'ACCEPTED',
      stdout: 'ok',
      stderr: '',
      compilationOutput: null,
      exitCode: 0,
      executionTimeMs: 100,
      memoryUsedBytes: 4096,
      errorCode: null,
      failureReason: null,
      startedAt: timestamps.startedAt,
      finishedAt: timestamps.finishedAt
    });
  });

  it.each([
    ['FAILED', 'RUNTIME_ERROR', 'runtime failed'],
    ['TIMEOUT', 'TIME_LIMIT', 'timed out'],
    ['CANCELLED', null, 'cancelled']
  ] as const)('maps terminal status %s', (status, verdict, failureReason) => {
    const mapped = mapExecutionResultToAttemptUpdate(result({
      status,
      verdict,
      exitCode: null,
      executionTimeMs: null,
      memoryUsedBytes: null,
      errorCode: status === 'TIMEOUT' ? 'TIMEOUT' : 'EXECUTION_FAILED',
      failureReason
    }), timestamps);

    expect(mapped.status).toBe(status);
    expect(mapped.verdict).toBe(verdict);
    expect(mapped.failureReason).toBe(failureReason);
    expect(mapped.memoryUsedBytes).toBeNull();
  });

  it('preserves compilation output and byte-based memory', () => {
    const mapped = mapExecutionResultToAttemptUpdate(result({
      status: 'FAILED',
      verdict: 'COMPILE_ERROR',
      compilationOutput: 'javac failed',
      stderr: 'compiler stderr',
      exitCode: 1,
      memoryUsedBytes: 8192,
      errorCode: 'COMPILATION_FAILED',
      failureReason: 'Compilation failed'
    }), timestamps);

    expect(mapped.compilationOutput).toBe('javac failed');
    expect(mapped.stderr).toBe('compiler stderr');
    expect(mapped.memoryUsedBytes).toBe(8192);
    expect(mapped.errorCode).toBe('COMPILATION_FAILED');
  });

  it('rejects non-terminal results', () => {
    expect(() => mapExecutionResultToAttemptUpdate(result({
      status: 'RUNNING',
      verdict: null
    }))).toThrow('Cannot persist non-terminal execution status: RUNNING');
  });
});
