import { describe, expect, it, vi } from 'vitest';
import type { ExecutionRuntimeRequest } from '@ciesa/contracts';

import { ConcreteRuntimeAdapter, type ExecutionSandbox } from './index.js';

const request: ExecutionRuntimeRequest = {
  submissionId: 'submission-runtime-test',
  attemptId: 'attempt-runtime-test',
  language: 'PYTHON',
  sourceCode: 'print("test")',
  limits: {
    timeoutMs: 10_000,
    memoryMb: 128,
    pidsLimit: 32,
    networkDisabled: true,
    user: '65532:65532'
  }
};

function createSandbox(overrides: Partial<ExecutionSandbox> = {}): ExecutionSandbox {
  return {
    state: 'NEW',
    create: vi.fn(async () => undefined),
    inspect: vi.fn(async () => ({ id: 'fake-sandbox', name: 'fake-sandbox', state: 'created' })),
    execute: vi.fn(async () => ({
      stdout: '',
      stderr: '',
      exitCode: 0,
      executionTimeMs: 0,
      timedOut: false,
      errorCode: null
    })),
    destroy: vi.fn(async () => undefined),
    ...overrides
  };
}

describe('concrete runtime adapter', () => {
  it('orchestrates create, inspect and destroy and returns a real runtime result', async () => {
    const sandbox = createSandbox();
    const execute = vi.fn(async () => ({
      status: 'SUCCEEDED',
      verdict: 'ACCEPTED',
      stdout: 'Hello Java\n',
      stderr: '',
      compilationOutput: null,
      exitCode: 0,
      executionTimeMs: 42,
      timedOut: false,
      errorCode: null,
      failureReason: null
    }));
    const runtimeRegistry = { get: vi.fn(() => ({ language: 'python', prepare: vi.fn(async () => ({ status: 'PREPARED', errorCode: null, preparation: { language: 'python', limits: request.limits, logicalOnly: true } })), execute })) };
    const adapter = new ConcreteRuntimeAdapter(sandbox, runtimeRegistry as never);

    const result = await adapter.execute({ ...request, sourceCode: 'print("Hello Java")' });

    expect(sandbox.create).toHaveBeenCalledOnce();
    expect(sandbox.inspect).toHaveBeenCalledOnce();
    expect(sandbox.destroy).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      contractVersion: '1.0',
      submissionId: request.submissionId,
      attemptId: request.attemptId,
      status: 'SUCCEEDED',
      verdict: 'ACCEPTED',
      stdout: 'Hello Java\n',
      stderr: '',
      exitCode: 0,
      executionTimeMs: 42,
      memoryUsedMb: null,
      errorCode: null,
      timedOut: false,
      failureReason: null
    });
    expect(result).not.toHaveProperty('sourceCode');
  });

  it('preserves lifecycle order', async () => {
    const order: string[] = [];
    const sandbox = createSandbox({
      create: vi.fn(async () => { order.push('create'); }),
      inspect: vi.fn(async () => { order.push('inspect'); return { id: 'id', name: 'name', state: 'created' }; }),
      destroy: vi.fn(async () => { order.push('destroy'); })
    });

    await new ConcreteRuntimeAdapter(sandbox).execute(request);

    expect(order).toEqual(['create', 'inspect', 'destroy']);
  });

  it('does not destroy when create fails', async () => {
    const destroy = vi.fn(async () => undefined);
    const sandbox = createSandbox({
      create: vi.fn(async () => { throw new Error('create failed'); }),
      destroy
    });

    await expect(new ConcreteRuntimeAdapter(sandbox).execute(request)).rejects.toThrow('create failed');
    expect(destroy).not.toHaveBeenCalled();
  });

  it('cleans up when inspect fails and preserves the inspect error', async () => {
    const destroy = vi.fn(async () => undefined);
    const sandbox = createSandbox({
      inspect: vi.fn(async () => { throw new Error('inspect failed'); }),
      destroy
    });

    await expect(new ConcreteRuntimeAdapter(sandbox).execute(request)).rejects.toThrow('inspect failed');
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('reports cleanup failure deterministically without hiding it', async () => {
    const destroy = vi.fn(async () => { throw new Error('destroy failed'); });
    const sandbox = createSandbox({
      destroy
    });

    await expect(new ConcreteRuntimeAdapter(sandbox).execute(request)).rejects.toThrow('destroy failed');
    expect(destroy).toHaveBeenCalledOnce();
  });

  it('uses the language runtime registry and executes the selected runtime', async () => {
    const sandbox = createSandbox();
    const execute = vi.fn(async () => ({
      status: 'SUCCEEDED',
      verdict: 'ACCEPTED',
      stdout: 'ok',
      stderr: '',
      compilationOutput: null,
      exitCode: 0,
      executionTimeMs: 12,
      timedOut: false,
      errorCode: null,
      failureReason: null
    }));
    const prepare = vi.fn(async () => ({ status: 'PREPARED', errorCode: null, preparation: { language: 'python', limits: request.limits, logicalOnly: true } }));
    const runtimeRegistry = {
      get: vi.fn(() => ({ language: 'python', prepare, execute }))
    };

    const adapter = new ConcreteRuntimeAdapter(sandbox, runtimeRegistry as never);
    const result = await adapter.execute({ ...request, sourceCode: 'print("ok")' });

    expect(runtimeRegistry.get).toHaveBeenCalledWith('python');
    expect(prepare).toHaveBeenCalledWith({ language: 'python', limits: request.limits, submissionId: request.submissionId, attemptId: request.attemptId, sourceCode: 'print("ok")', stdin: null });
    expect(execute).toHaveBeenCalledWith({ language: 'python', limits: request.limits, submissionId: request.submissionId, attemptId: request.attemptId, sourceCode: 'print("ok")', stdin: null });
    expect(result.status).toBe('SUCCEEDED');
    expect(result.errorCode).toBeNull();
    expect(sandbox.create).toHaveBeenCalledOnce();
    expect(sandbox.inspect).toHaveBeenCalledOnce();
    expect(sandbox.destroy).toHaveBeenCalledOnce();
  });

  it('does not execute commands or access source code', async () => {
    const sandbox = createSandbox();
    const adapter = new ConcreteRuntimeAdapter(sandbox);

    await adapter.execute(request);

    expect(adapter).not.toHaveProperty('sourceCode');
    expect(adapter).not.toHaveProperty('command');
    expect(adapter).not.toHaveProperty('run');
    expect(adapter).not.toHaveProperty('exec');
  });
});