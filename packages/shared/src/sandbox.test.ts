import { describe, expect, it, vi } from 'vitest';

import {
  defaultSandboxLimits,
  defaultSandboxSecurityRequirements,
  type DockerSandboxClient,
  type DockerExecHandle,
  DockerSandbox,
  FakeSandbox
} from './sandbox.js';

function createExecHandle(options: {
  stdout?: string | string[];
  stderr?: string | string[];
  exitCode?: number | null;
  wait?: Promise<void>;
  emitBeforeListeners?: boolean;
} = {}): DockerExecHandle & { writes: string[] } {
  const stdoutListeners: Array<(chunk: Buffer) => void> = [];
  const stderrListeners: Array<(chunk: Buffer) => void> = [];
  const bufferedStdout: Buffer[] = [];
  const bufferedStderr: Buffer[] = [];
  const stdoutChunks = typeof options.stdout === 'string' ? [options.stdout] : options.stdout ?? [];
  const stderrChunks = typeof options.stderr === 'string' ? [options.stderr] : options.stderr ?? [];
  const writes: string[] = [];
  let resolveWait!: () => void;
  const wait = options.wait ?? new Promise<void>((resolve) => { resolveWait = resolve; });
  const emit = (listenerList: Array<(chunk: Buffer) => void>, buffer: Buffer[], chunk: Buffer) => {
    if (listenerList.length > 0) listenerList.forEach((listener) => listener(chunk));
    else buffer.push(chunk);
  };

  const handle: DockerExecHandle & { writes: string[] } = {
    writes,
    onStdout: (listener) => {
      stdoutListeners.push(listener);
      bufferedStdout.splice(0).forEach((chunk) => listener(chunk));
    },
    onStderr: (listener) => {
      stderrListeners.push(listener);
      bufferedStderr.splice(0).forEach((chunk) => listener(chunk));
    },
    wait: () => wait,
    write: (data) => writes.push(data),
    end: () => {
      if (!options.emitBeforeListeners) {
        stdoutChunks.forEach((chunk) => emit(stdoutListeners, bufferedStdout, Buffer.from(chunk)));
        stderrChunks.forEach((chunk) => emit(stderrListeners, bufferedStderr, Buffer.from(chunk)));
      }
      resolveWait?.();
    },
    destroy: vi.fn()
  };

  if (options.emitBeforeListeners) {
    stdoutChunks.forEach((chunk) => emit(stdoutListeners, bufferedStdout, Buffer.from(chunk)));
    stderrChunks.forEach((chunk) => emit(stderrListeners, bufferedStderr, Buffer.from(chunk)));
  }

  return handle;
}

function dockerClientFor(handle: DockerExecHandle): DockerSandboxClient & {
  createExec: ReturnType<typeof vi.fn>;
  inspectExec: ReturnType<typeof vi.fn>;
  killContainer: ReturnType<typeof vi.fn>;
  startExec: ReturnType<typeof vi.fn>;
} {
  return {
    createContainer: vi.fn(async () => ({ id: 'container-123' })),
    inspectContainer: vi.fn(async () => ({ Id: 'container-123', State: { Status: 'running' } })),
    startContainer: vi.fn(async () => undefined),
    createExec: vi.fn(async () => ({ id: 'exec-123' })),
    startExec: vi.fn(async () => handle),
    inspectExec: vi.fn(async () => ({ ExitCode: 0 })),
    killContainer: vi.fn(async () => undefined),
    removeContainer: vi.fn(async () => undefined)
  };
}

describe('sandbox abstraction', () => {
  it('creates and destroys the fake sandbox without external infrastructure', async () => {
    const sandbox = new FakeSandbox();

    expect(sandbox.state).toBe('NEW');
    await sandbox.create();
    expect(sandbox.state).toBe('CREATED');
    await sandbox.destroy();
    expect(sandbox.state).toBe('DESTROYED');
  });

  it('makes destroy safe after a failed creation', async () => {
    const sandbox = new FakeSandbox({ failCreate: true });

    await expect(sandbox.create()).rejects.toThrow('Fake sandbox creation failed');
    await expect(sandbox.destroy()).resolves.toBeUndefined();
    expect(sandbox.state).toBe('DESTROYED');
  });

  it('exposes the contractual initial resource limits', () => {
    expect(defaultSandboxLimits).toEqual({
      memoryMb: 128,
      cpuCores: 0.5,
      maxPids: 32,
      temporaryStorageMb: 16,
      maxStdoutBytes: 64 * 1024,
      maxStderrBytes: 64 * 1024,
      javaCompileTimeoutMs: 5_000,
      javaExecutionTimeoutMs: 2_000,
      pythonExecutionTimeoutMs: 2_000,
      totalJobTimeoutMs: 10_000
    });
  });

  it('requires the future sandbox to deny privileged capabilities and secrets', () => {
    expect(defaultSandboxSecurityRequirements).toEqual({
      nonRoot: true,
      readOnlyRootFilesystem: true,
      networkDisabled: true,
      noNewPrivileges: true,
      capabilitiesDropped: true,
      hostFilesystemMounts: false,
      dockerSocket: false,
      privileged: false,
      secrets: false,
      databaseCredentials: false,
      redisCredentials: false,
      apiCredentials: false
    });
  });

  it('exposes execute without exposing Docker configuration or source code', () => {
    const sandbox = new FakeSandbox();

    expect(sandbox).not.toHaveProperty('run');
    expect(sandbox).not.toHaveProperty('sourceCode');
  });

  it('keeps sandbox execution data separate from Docker configuration', () => {
    const request = {
      command: 'python',
      args: ['program.py'],
      stdin: null,
      timeoutMs: 2_000,
      maxStdoutBytes: 64 * 1024,
      maxStderrBytes: 64 * 1024
    };
    const result = {
      stdout: '',
      stderr: '',
      exitCode: 0,
      executionTimeMs: 1,
      timedOut: false,
      errorCode: null
    };

    expect(request).not.toHaveProperty('network');
    expect(request).not.toHaveProperty('mounts');
    expect(request).not.toHaveProperty('privileged');
    expect(request).not.toHaveProperty('user');
    expect(request).not.toHaveProperty('sourceCode');
    expect(result).toMatchObject({ exitCode: 0, timedOut: false });
  });

  it('creates, inspects and destroys a docker container without executing user code', async () => {
    const createContainer = vi.fn(async (options: unknown) => {
      expect(options).toMatchObject({
        Image: 'busybox:latest',
        Labels: expect.objectContaining({
          project: 'ciesa-codebench',
          component: 'executor',
          sandbox: 'true',
          'managed-by': 'ciesa'
        }),
        HostConfig: expect.objectContaining({
          NetworkMode: 'none',
          NoNewPrivileges: true,
          Privileged: false,
          ReadonlyRootfs: true,
          CapDrop: ['ALL'],
          Binds: [],
          PidsLimit: 32,
          Memory: 128 * 1024 * 1024,
          NanoCPUs: 500_000_000,
          Tmpfs: { '/tmp': 'rw,nosuid,nodev,noexec,size=16m' }
        }),
        User: '65532:65532'
      });

      return { id: 'container-123' };
    });

    const inspectContainer = vi.fn(async (id: string) => ({
      Id: id,
      Name: '/ciesa-sandbox-container-123',
      State: { Status: 'running' }
    }));

    const removeContainer = vi.fn(async () => undefined);

    const sandbox = new DockerSandbox({
      image: 'busybox:latest',
      dockerClient: {
        createContainer,
        inspectContainer,
        removeContainer
      } as DockerSandboxClient
    });

    await sandbox.create();
    expect(sandbox.state).toBe('CREATED');

    const info = await sandbox.inspect();
    expect(info.id).toBe('container-123');
    expect(info.state).toBe('running');
    expect(sandbox).not.toHaveProperty('run');
    expect(sandbox).not.toHaveProperty('sourceCode');

    await sandbox.destroy();
    expect(sandbox.state).toBe('DESTROYED');
    expect(removeContainer).toHaveBeenCalledWith('container-123', expect.any(Object));
  });

  it('does not leave docker sandbox creation in a half-created state and handles failed creation', async () => {
    const sandbox = new DockerSandbox({
      image: 'busybox:latest',
      dockerClient: {
        createContainer: vi.fn(async () => {
          throw new Error('docker create failed');
        }),
        inspectContainer: vi.fn(),
        removeContainer: vi.fn(async () => undefined)
      } as DockerSandboxClient
    });

    await expect(sandbox.create()).rejects.toThrow('docker create failed');
    expect(sandbox.state).toBe('FAILED');
    await expect(sandbox.destroy()).resolves.toBeUndefined();
    expect(sandbox.state).toBe('DESTROYED');
  });

  it('supports idempotent destroy on a created sandbox', async () => {
    const removeContainer = vi.fn(async () => undefined);
    const sandbox = new DockerSandbox({
      image: 'busybox:latest',
      dockerClient: {
        createContainer: vi.fn(async () => ({ id: 'abc-1' })),
        inspectContainer: vi.fn(async () => ({ Id: 'abc-1', State: { Status: 'exited' } })),
        removeContainer
      } as DockerSandboxClient
    });

    await sandbox.create();
    await sandbox.destroy();
    await sandbox.destroy();

    expect(removeContainer).toHaveBeenCalledTimes(1);
    expect(sandbox.state).toBe('DESTROYED');
  });

  it('executes a command with separate output and exit code', async () => {
    const handle = createExecHandle({ stdout: 'hello\n', stderr: 'warning\n' });
    const dockerClient = dockerClientFor(handle);
    const sandbox = new DockerSandbox({ dockerClient });

    await sandbox.create();
    const result = await sandbox.execute({
      command: 'echo',
      args: ['hello'],
      stdin: null,
      timeoutMs: 2_000,
      maxStdoutBytes: 64,
      maxStderrBytes: 64
    });

    expect(result).toMatchObject({ stdout: 'hello\n', stderr: 'warning\n', exitCode: 0, timedOut: false });
    expect(dockerClient.createExec).toHaveBeenCalledWith('container-123', expect.objectContaining({ Cmd: ['echo', 'hello'], Tty: false }));
  });

  it('captures immediate stdout and stderr chunks once without mixing streams', async () => {
    const handle = createExecHandle({
      stdout: ['out-1', 'out-2'],
      stderr: ['err-1', 'err-2'],
      emitBeforeListeners: true
    });
    const dockerClient = dockerClientFor(handle);
    const sandbox = new DockerSandbox({ dockerClient });

    await sandbox.create();
    const result = await sandbox.execute({
      command: 'printf',
      args: ['out'],
      stdin: null,
      timeoutMs: 2_000,
      maxStdoutBytes: 64,
      maxStderrBytes: 64
    });

    expect(result).toMatchObject({
      stdout: 'out-1out-2',
      stderr: 'err-1err-2',
      exitCode: 0,
      timedOut: false,
      errorCode: null
    });
  });

  it('propagates exec stream errors as sandbox execution failures', async () => {
    const handle = createExecHandle({ wait: Promise.reject(new Error('stream closed unexpectedly')) });
    const dockerClient = dockerClientFor(handle);
    const sandbox = new DockerSandbox({ dockerClient });

    await sandbox.create();
    await expect(sandbox.execute({
      command: 'echo',
      args: ['failure'],
      stdin: null,
      timeoutMs: 2_000,
      maxStdoutBytes: 64,
      maxStderrBytes: 64
    })).rejects.toMatchObject({ code: 'EXECUTION_FAILED' });
  });

  it('sends stdin and preserves a non-zero exit code', async () => {
    const handle = createExecHandle({ stdout: 'hello', exitCode: 7 });
    const dockerClient = dockerClientFor(handle);
    dockerClient.inspectExec.mockResolvedValue({ ExitCode: 7 });
    const sandbox = new DockerSandbox({ dockerClient });

    await sandbox.create();
    const result = await sandbox.execute({
      command: 'cat',
      args: [],
      stdin: 'hello',
      timeoutMs: 2_000,
      maxStdoutBytes: 64,
      maxStderrBytes: 64
    });

    expect(result.exitCode).toBe(7);
    expect(handle.writes).toEqual(['hello']);
  });

  it('kills the container when execution times out', async () => {
    const handle = createExecHandle({ wait: new Promise<void>(() => undefined) });
    const dockerClient = dockerClientFor(handle);
    const sandbox = new DockerSandbox({ dockerClient });

    await sandbox.create();
    const result = await sandbox.execute({
      command: 'sleep',
      args: ['10'],
      stdin: null,
      timeoutMs: 1,
      maxStdoutBytes: 64,
      maxStderrBytes: 64
    });

    expect(result).toMatchObject({ timedOut: true, exitCode: null, errorCode: 'TIMEOUT' });
    expect(dockerClient.killContainer).toHaveBeenCalledWith('container-123');
    expect(handle.destroy).toHaveBeenCalledTimes(1);
  });

  it('truncates stdout and stderr and stops the container', async () => {
    const handle = createExecHandle({ stdout: '123456', stderr: 'abcdef' });
    const dockerClient = dockerClientFor(handle);
    const sandbox = new DockerSandbox({ dockerClient });

    await sandbox.create();
    const result = await sandbox.execute({
      command: 'printf',
      args: ['output'],
      stdin: null,
      timeoutMs: 2_000,
      maxStdoutBytes: 3,
      maxStderrBytes: 2
    });

    expect(result).toMatchObject({ stdout: '123', stderr: 'ab', exitCode: null, timedOut: false, errorCode: 'OUTPUT_LIMIT' });
    expect(dockerClient.killContainer).toHaveBeenCalledWith('container-123');
  });

  it('rejects execution before a sandbox is created', async () => {
    const sandbox = new DockerSandbox({ dockerClient: dockerClientFor(createExecHandle()) });

    await expect(sandbox.execute({
      command: 'echo',
      args: ['hello'],
      stdin: null,
      timeoutMs: 2_000,
      maxStdoutBytes: 64,
      maxStderrBytes: 64
    })).rejects.toMatchObject({ code: 'SANDBOX_NOT_CREATED' });
  });
});
