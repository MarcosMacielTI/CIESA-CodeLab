import type {
  ExecutionRuntimeAdapter,
  ExecutionRuntimeRequest,
  ExecutionRuntimeResult
} from '@ciesa/contracts';
import { parseExecutionRuntimeRequest } from '@ciesa/contracts';

import {
  createLanguageRuntimeRegistry,
  type LanguageRuntimeRegistry
} from './language-runtime.js';
import type { ExecutionSandbox } from './sandbox.js';

export class ConcreteRuntimeAdapter implements ExecutionRuntimeAdapter {
  constructor(
    private readonly sandbox: ExecutionSandbox,
    private readonly runtimeRegistry: LanguageRuntimeRegistry = createLanguageRuntimeRegistry({ sandbox })
  ) { }

  async execute(request: ExecutionRuntimeRequest): Promise<ExecutionRuntimeResult> {
    const validatedRequest = parseExecutionRuntimeRequest(request);
    const runtime = this.runtimeRegistry.get(validatedRequest.language.toLowerCase());
    if (!validatedRequest.sourceCode || validatedRequest.sourceCode.trim().length === 0) {
      return {
        contractVersion: '1.0',
        submissionId: validatedRequest.submissionId,
        attemptId: validatedRequest.attemptId,
        status: 'FAILED',
        verdict: 'SYSTEM_ERROR',
        stdout: '',
        stderr: 'Source code is empty.',
        compilationOutput: null,
        exitCode: 1,
        executionTimeMs: 0,
        memoryUsedMb: null,
        errorCode: 'EMPTY_SOURCE_CODE',
        timedOut: false,
        failureReason: 'Source code is empty.'
      };
    }

    let sandboxCreated = false;

    try {
      await this.sandbox.create();
      sandboxCreated = true;
      await this.sandbox.inspect();

      const prepared = await runtime.prepare({
        language: validatedRequest.language.toLowerCase() as 'java' | 'python',
        limits: validatedRequest.limits,
        submissionId: validatedRequest.submissionId,
        attemptId: validatedRequest.attemptId,
        sourceCode: validatedRequest.sourceCode,
        stdin: validatedRequest.stdin ?? null
      });

      if (prepared.status !== 'PREPARED') {
        throw new Error(`Runtime preparation was not completed for ${validatedRequest.language.toLowerCase()}`);
      }

      const execution = await runtime.execute({
        language: validatedRequest.language.toLowerCase() as 'java' | 'python',
        limits: validatedRequest.limits,
        submissionId: validatedRequest.submissionId,
        attemptId: validatedRequest.attemptId,
        sourceCode: validatedRequest.sourceCode,
        stdin: validatedRequest.stdin ?? null
      });

      sandboxCreated = false;
      await this.sandbox.destroy();

      const verdict = execution.verdict ?? 'SYSTEM_ERROR';
      const stdout = execution.stdout ?? '';
      const stderr = execution.stderr ?? '';
      const compilationOutput = execution.compilationOutput ?? null;
      const exitCode = execution.exitCode ?? null;
      const executionTimeMs = execution.executionTimeMs ?? null;
      const errorCode = execution.errorCode ?? null;
      const timedOut = execution.timedOut ?? false;
      const failureReason = execution.failureReason ?? null;

      return {
        contractVersion: '1.0',
        submissionId: validatedRequest.submissionId,
        attemptId: validatedRequest.attemptId,
        status: execution.status === 'SUCCEEDED' ? 'SUCCEEDED' : execution.status === 'TIMEOUT' ? 'TIMEOUT' : 'FAILED',
        verdict,
        stdout,
        stderr,
        compilationOutput,
        exitCode,
        executionTimeMs,
        memoryUsedMb: null,
        errorCode,
        timedOut,
        failureReason
      };
    } catch (error) {
      if (!sandboxCreated) throw error;

      try {
        await this.sandbox.destroy();
      } catch (cleanupError) {
        throw cleanupError instanceof Error ? cleanupError : new Error(String(cleanupError));
      }

      throw error;
    }
  }
}