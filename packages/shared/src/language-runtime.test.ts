import { describe, expect, it, vi } from 'vitest';

import {
  createLanguageRuntimeRegistry,
  JavaRuntime,
  LanguageRuntimeRegistry,
  PythonRuntime,
  type LanguageRuntime,
  type LanguageRuntimeDependencies,
  type LanguageRuntimeRequest
} from './language-runtime.js';
import type { ExecutionSandbox } from './sandbox.js';

const requestLimits = {
  timeoutMs: 10_000,
  memoryMb: 128,
  pidsLimit: 32,
  networkDisabled: true as const,
  user: '65532:65532'
};

function createDependencies(): LanguageRuntimeDependencies {
  const sandbox: ExecutionSandbox = {
    state: 'NEW',
    create: vi.fn(async () => undefined),
    inspect: vi.fn(async () => ({ id: 'fake', name: 'fake', state: 'created' })),
    destroy: vi.fn(async () => undefined)
  };

  return { sandbox };
}

describe('language runtime abstraction', () => {
  it('selects Java through the controlled registry', () => {
    const runtime = createLanguageRuntimeRegistry(createDependencies()).get('java');

    expect(runtime).toBeInstanceOf(JavaRuntime);
    expect(runtime.language).toBe('java');
  });

  it('selects Python through the controlled registry', () => {
    const runtime = createLanguageRuntimeRegistry(createDependencies()).get('python');

    expect(runtime).toBeInstanceOf(PythonRuntime);
    expect(runtime.language).toBe('python');
  });

  it('rejects unsupported languages and arbitrary executables', () => {
    const registry = createLanguageRuntimeRegistry(createDependencies());

    expect(() => registry.get('ruby')).toThrow('Unsupported language: ruby');
    expect(() => registry.get('python3')).toThrow('Unsupported language: python3');
    expect(() => registry.get('/bin/sh')).toThrow('Unsupported language: /bin/sh');
  });

  it('prepares Java safely without executing code', async () => {
    const dependencies = createDependencies();
    const runtime = new JavaRuntime(dependencies);
    const request: LanguageRuntimeRequest = { language: 'java', limits: requestLimits };

    await expect(runtime.prepare(request)).resolves.toEqual({
      status: 'PREPARED',
      errorCode: null,
      preparation: {
        language: 'java',
        limits: requestLimits,
        logicalOnly: true
      }
    });
    expect(dependencies.sandbox.create).not.toHaveBeenCalled();
    expect(dependencies.sandbox.inspect).not.toHaveBeenCalled();
    expect(dependencies.sandbox.destroy).not.toHaveBeenCalled();
  });

  it('prepares Python safely without executing code', async () => {
    const dependencies = createDependencies();
    const runtime = new PythonRuntime(dependencies);
    const request: LanguageRuntimeRequest = { language: 'python', limits: requestLimits };

    await expect(runtime.prepare(request)).resolves.toEqual({
      status: 'PREPARED',
      errorCode: null,
      preparation: {
        language: 'python',
        limits: requestLimits,
        logicalOnly: true
      }
    });
    expect(dependencies.sandbox.create).not.toHaveBeenCalled();
  });

  it('preserves the selected language and validated limits in logical metadata', async () => {
    const runtime = new JavaRuntime(createDependencies());
    const result = await runtime.prepare({ language: 'java', limits: requestLimits });

    expect(result.preparation).toEqual({
      language: 'java',
      limits: requestLimits,
      logicalOnly: true
    });
  });

  it('does not expose executable metadata', async () => {
    const runtime = new PythonRuntime(createDependencies());
    const result = await runtime.prepare({ language: 'python', limits: requestLimits });
    const preparation = result.preparation as Record<string, unknown>;

    expect(preparation).not.toHaveProperty('sourceCode');
    expect(preparation).not.toHaveProperty('command');
    expect(preparation).not.toHaveProperty('executable');
    expect(preparation).not.toHaveProperty('args');
    expect(preparation).not.toHaveProperty('shell');
    expect(preparation).not.toHaveProperty('path');
    expect(preparation).not.toHaveProperty('volume');
    expect(preparation).not.toHaveProperty('mount');
    expect(preparation).not.toHaveProperty('credential');
    expect(preparation).not.toHaveProperty('process');
    expect(preparation).not.toHaveProperty('container');
    expect(preparation).not.toHaveProperty('image');
    expect(preparation).not.toHaveProperty('stdout');
    expect(preparation).not.toHaveProperty('stderr');
    expect(preparation).not.toHaveProperty('filesystem');
  });

  it('rejects invalid runtime limits before any execution step', async () => {
    const runtime = new JavaRuntime(createDependencies());

    await expect(runtime.prepare({
      language: 'java',
      limits: { ...requestLimits, memoryMb: 0 }
    })).rejects.toThrow('Invalid runtime limits for java');
  });

  it('rejects network access and root users during preparation', async () => {
    const runtime = new JavaRuntime(createDependencies());

    await expect(runtime.prepare({
      language: 'java',
      limits: { ...requestLimits, networkDisabled: false } as never
    })).rejects.toThrow('Runtime constraints are not valid for java');

    await expect(runtime.prepare({
      language: 'java',
      limits: { ...requestLimits, user: 'root' }
    })).rejects.toThrow('Runtime constraints are not valid for java');
  });

  it('supports dependency injection with a custom runtime', async () => {
    const customRuntime: LanguageRuntime = {
      language: 'java',
      prepare: vi.fn(async () => ({
        status: 'PREPARED' as const,
        errorCode: null,
        preparation: {
          language: 'java' as const,
          limits: requestLimits,
          logicalOnly: true as const
        }
      }))
    };
    const registry = new LanguageRuntimeRegistry([customRuntime]);

    await expect(registry.get('java').prepare({ language: 'java', limits: requestLimits })).resolves.toEqual({
      status: 'PREPARED',
      errorCode: null,
      preparation: {
        language: 'java',
        limits: requestLimits,
        logicalOnly: true
      }
    });
    expect(customRuntime.prepare).toHaveBeenCalledOnce();
  });

  it('rejects a request routed to the wrong language stub', async () => {
    const runtime = new JavaRuntime(createDependencies());

    await expect(runtime.prepare({ language: 'python', limits: requestLimits })).rejects.toThrow(
      'Language runtime mismatch: expected java'
    );
  });

  it('executes Java source in the sandbox and reports successful runtime output', async () => {
    const sandbox: ExecutionSandbox = {
      state: 'CREATED',
      create: vi.fn(async () => undefined),
      inspect: vi.fn(async () => ({ id: 'java-sandbox', name: 'java-sandbox', state: 'running' })),
      destroy: vi.fn(async () => undefined),
      execute: vi.fn(async () => ({
        stdout: 'Hello Java\n',
        stderr: '',
        exitCode: 0,
        executionTimeMs: 42,
        timedOut: false,
        errorCode: null
      }))
    };
    const runtime = new JavaRuntime({ sandbox });

    const result = await runtime.execute({
      submissionId: 'submission-java',
      attemptId: 'attempt-java',
      language: 'java',
      sourceCode: 'public class Main { public static void main(String[] args) { System.out.println("Hello Java"); } }',
      limits: requestLimits
    });

    expect(result).toMatchObject({
      status: 'SUCCEEDED',
      verdict: 'ACCEPTED',
      stdout: 'Hello Java\n',
      stderr: '',
      exitCode: 0,
      errorCode: null,
      timedOut: false
    });
    expect(sandbox.execute).toHaveBeenCalledWith(expect.objectContaining({
      command: 'sh',
      args: expect.arrayContaining(['-lc'])
    }));
  });

  it('reports Java compilation failures without masking them as infrastructure errors', async () => {
    const sandbox: ExecutionSandbox = {
      state: 'CREATED',
      create: vi.fn(async () => undefined),
      inspect: vi.fn(async () => ({ id: 'java-sandbox', name: 'java-sandbox', state: 'running' })),
      destroy: vi.fn(async () => undefined),
      execute: vi.fn(async () => ({
        stdout: '',
        stderr: 'Main.java:3: error: reached end of file while parsing',
        exitCode: 1,
        executionTimeMs: 18,
        timedOut: false,
        errorCode: null
      }))
    };
    const runtime = new JavaRuntime({ sandbox });

    await expect(runtime.execute({
      submissionId: 'submission-java',
      attemptId: 'attempt-java',
      language: 'java',
      sourceCode: 'public class Main { public static void main(String[] args) {',
      limits: requestLimits
    })).resolves.toMatchObject({
      status: 'FAILED',
      verdict: 'COMPILE_ERROR',
      errorCode: 'COMPILATION_FAILED',
      timedOut: false
    });
  });

  it('executes Python source in the sandbox and separates stdout from stderr', async () => {
    const sandbox: ExecutionSandbox = {
      state: 'CREATED',
      create: vi.fn(async () => undefined),
      inspect: vi.fn(async () => ({ id: 'python-sandbox', name: 'python-sandbox', state: 'running' })),
      destroy: vi.fn(async () => undefined),
      execute: vi.fn(async () => ({
        stdout: 'Hello Python\n',
        stderr: 'warning\n',
        exitCode: 0,
        executionTimeMs: 30,
        timedOut: false,
        errorCode: null
      }))
    };
    const runtime = new PythonRuntime({ sandbox });

    const result = await runtime.execute({
      submissionId: 'submission-python',
      attemptId: 'attempt-python',
      language: 'python',
      sourceCode: 'print("Hello Python")\nimport sys\nsys.stderr.write("warning\\n")',
      limits: requestLimits
    });

    expect(result).toMatchObject({
      status: 'SUCCEEDED',
      verdict: 'ACCEPTED',
      stdout: 'Hello Python\n',
      stderr: 'warning\n',
      exitCode: 0,
      errorCode: null
    });
  });

  it('returns timeout metadata when the sandbox reports a timeout', async () => {
    const sandbox: ExecutionSandbox = {
      state: 'CREATED',
      create: vi.fn(async () => undefined),
      inspect: vi.fn(async () => ({ id: 'timeout-sandbox', name: 'timeout-sandbox', state: 'running' })),
      destroy: vi.fn(async () => undefined),
      execute: vi.fn(async () => ({
        stdout: '',
        stderr: '',
        exitCode: null,
        executionTimeMs: 10_000,
        timedOut: true,
        errorCode: 'TIMEOUT'
      }))
    };
    const runtime = new PythonRuntime({ sandbox });

    await expect(runtime.execute({
      submissionId: 'submission-timeout',
      attemptId: 'attempt-timeout',
      language: 'python',
      sourceCode: 'import time\ntime.sleep(60)',
      limits: { ...requestLimits, timeoutMs: 1_000 }
    })).resolves.toMatchObject({
      status: 'TIMEOUT',
      verdict: 'TIME_LIMIT',
      timedOut: true,
      errorCode: 'TIMEOUT'
    });
  });
});
