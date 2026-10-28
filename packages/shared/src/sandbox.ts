import Docker from 'dockerode';
import { Writable } from 'node:stream';

export type SandboxLimits = {
  memoryMb: 128;
  cpuCores: 0.5;
  maxPids: 32;
  temporaryStorageMb: 16;
  maxStdoutBytes: number;
  maxStderrBytes: number;
  javaCompileTimeoutMs: 5_000;
  javaExecutionTimeoutMs: 2_000;
  pythonExecutionTimeoutMs: 2_000;
  totalJobTimeoutMs: 10_000;
};

export type SandboxSecurityRequirements = {
  nonRoot: true;
  readOnlyRootFilesystem: true;
  networkDisabled: true;
  noNewPrivileges: true;
  capabilitiesDropped: true;
  hostFilesystemMounts: false;
  dockerSocket: false;
  privileged: false;
  secrets: false;
  databaseCredentials: false;
  redisCredentials: false;
  apiCredentials: false;
};

export const defaultSandboxLimits: SandboxLimits = {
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
};

export const defaultSandboxSecurityRequirements: SandboxSecurityRequirements = {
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
};

export type SandboxState = 'NEW' | 'CREATING' | 'CREATED' | 'DESTROYING' | 'DESTROYED' | 'FAILED';

export type SandboxInspection = {
  id: string;
  name: string;
  state: string;
};

export type SandboxExecutionRequest = {
  command: string;
  args: readonly string[];
  stdin: string | null;
  timeoutMs: number;
  maxStdoutBytes: number;
  maxStderrBytes: number;
};

export type SandboxExecutionResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  executionTimeMs: number;
  timedOut: boolean;
  errorCode: string | null;
};

export interface ExecutionSandbox {
  readonly state: SandboxState;
  create(): Promise<void>;
  inspect(): Promise<SandboxInspection>;
  execute(request: SandboxExecutionRequest): Promise<SandboxExecutionResult>;
  destroy(): Promise<void>;
}

export class SandboxExecutionError extends Error {
  constructor(readonly code: 'SANDBOX_NOT_CREATED' | 'EXECUTION_FAILED', message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'SandboxExecutionError';
  }
}

export type DockerExecHandle = {
  onStdout(listener: (chunk: Buffer) => void): void;
  onStderr(listener: (chunk: Buffer) => void): void;
  wait(): Promise<void>;
  write(data: string): void;
  end(data?: string): void;
  destroy(): void;
};

export type DockerSandboxClient = {
  createContainer(options: Record<string, unknown>): Promise<{ id: string }>;
  inspectContainer(id: string): Promise<{ Id?: string; Name?: string; State?: { Status?: string } }>;
  startContainer(id: string): Promise<void>;
  createExec(id: string, options: Record<string, unknown>): Promise<{ id: string }>;
  startExec(id: string, stdin: boolean): Promise<DockerExecHandle>;
  inspectExec(id: string): Promise<{ ExitCode?: number | null }>;
  killContainer(id: string): Promise<void>;
  removeContainer(id: string, options?: Record<string, unknown>): Promise<void>;
};

export type DockerSandboxOptions = {
  image?: string;
  name?: string;
  dockerClient?: DockerSandboxClient;
};

class DockerDefaultClient implements DockerSandboxClient {
  private readonly docker: Docker;

  constructor() {
    this.docker = new Docker();
  }

  async createContainer(options: Record<string, unknown>): Promise<{ id: string }> {
    const container = await this.docker.createContainer(options);
    return { id: container.id };
  }

  async inspectContainer(id: string): Promise<{ Id?: string; Name?: string; State?: { Status?: string } }> {
    return this.docker.getContainer(id).inspect();
  }

  async startContainer(id: string): Promise<void> {
    await this.docker.getContainer(id).start();
  }

  async createExec(id: string, options: Record<string, unknown>): Promise<{ id: string }> {
    const exec = await this.docker.getContainer(id).exec(options);
    return { id: exec.id };
  }

  async startExec(id: string, stdin: boolean): Promise<DockerExecHandle> {
    const stream = await this.docker.getExec(id).start({ hijack: true, stdin });
    const bufferedStdout: Buffer[] = [];
    const bufferedStderr: Buffer[] = [];
    let stdoutListener: ((chunk: Buffer) => void) | null = null;
    let stderrListener: ((chunk: Buffer) => void) | null = null;
    const stdout = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        if (stdoutListener) stdoutListener(chunk);
        else bufferedStdout.push(Buffer.from(chunk));
        callback();
      }
    });
    const stderr = new Writable({
      write(chunk: Buffer, _encoding, callback) {
        if (stderrListener) stderrListener(chunk);
        else bufferedStderr.push(Buffer.from(chunk));
        callback();
      }
    });
    this.docker.modem.demuxStream(stream, stdout, stderr);

    let settled = false;
    let rawStreamEnded = false;
    let resolveWait!: () => void;
    let rejectWait!: (error: unknown) => void;
    const waitPromise = new Promise<void>((resolve, reject) => {
      resolveWait = resolve;
      rejectWait = reject;
    });
    const settle = (error?: unknown) => {
      if (settled) return;
      if (!error && !rawStreamEnded) return;
      settled = true;
      if (error) rejectWait(error);
      else resolveWait();
    };
    stream.on('end', () => {
      rawStreamEnded = true;
      settle();
    });
    stream.on('close', () => {
      rawStreamEnded = true;
      settle();
    });
    stream.on('error', (error: unknown) => settle(error));

    return {
      onStdout: (listener) => {
        stdoutListener = listener;
        bufferedStdout.forEach((chunk) => listener(chunk));
        bufferedStdout.length = 0;
      },
      onStderr: (listener) => {
        stderrListener = listener;
        bufferedStderr.forEach((chunk) => listener(chunk));
        bufferedStderr.length = 0;
      },
      wait: () => waitPromise,
      write: (data) => { stream.write(Buffer.from(data)); },
      end: (data) => { stream.end(data === undefined ? undefined : Buffer.from(data)); },
      destroy: () => {
        stdoutListener = null;
        stderrListener = null;
        bufferedStdout.length = 0;
        bufferedStderr.length = 0;
        stream.destroy();
      }
    };
  }

  async inspectExec(id: string): Promise<{ ExitCode?: number | null }> {
    return this.docker.getExec(id).inspect();
  }

  async killContainer(id: string): Promise<void> {
    await this.docker.getContainer(id).kill();
  }

  async removeContainer(id: string, options: Record<string, unknown> = {}): Promise<void> {
    const container = this.docker.getContainer(id);
    await container.remove(options);
  }
}

export class DockerSandbox implements ExecutionSandbox {
  private currentState: SandboxState = 'NEW';
  private readonly image: string;
  private readonly name: string;
  private readonly dockerClient: DockerSandboxClient;
  private containerId: string | null = null;
  private containerStarted = false;

  constructor(options: DockerSandboxOptions = {}) {
    this.image = options.image ?? 'ciesa-runtime:latest';
    this.name = options.name ?? `ciesa-sandbox-${Date.now()}`;
    this.dockerClient = options.dockerClient ?? new DockerDefaultClient();
  }

  get state(): SandboxState {
    return this.currentState;
  }

  async create(): Promise<void> {
    if (this.currentState === 'DESTROYED') {
      throw new Error('Sandbox cannot be created after destruction');
    }

    if (this.currentState === 'CREATED') {
      return;
    }

    this.currentState = 'CREATING';

    try {
      const created = await this.dockerClient.createContainer({
        Image: this.image,
        Name: this.name,
        Cmd: ['tail', '-f', '/dev/null'],
        Labels: {
          project: 'ciesa-codebench',
          component: 'executor',
          sandbox: 'true',
          'managed-by': 'ciesa'
        },
        Hostname: this.name,
        Tty: false,
        AttachStdin: true,
        OpenStdin: true,
        StdinOnce: false,
        User: '65532:65532',
        NetworkDisabled: true,
        HostConfig: {
          NetworkMode: 'none',
          NoNewPrivileges: true,
          Privileged: false,
          ReadonlyRootfs: true,
          CapDrop: ['ALL'],
          Binds: [],
          Mounts: [],
          PidsLimit: 32,
          Memory: 128 * 1024 * 1024,
          NanoCPUs: 500_000_000,
          Tmpfs: {
            '/tmp': 'rw,nosuid,nodev,noexec,size=16m'
          }
        },
        SecurityOpt: ['no-new-privileges'],
        Volumes: {},
        NetworkingConfig: {
          EndpointsConfig: {}
        }
      });

      this.containerId = created.id;
      this.containerStarted = false;
      this.currentState = 'CREATED';
    } catch (error) {
      this.containerId = null;
      this.currentState = 'FAILED';
      throw error;
    }
  }

  async inspect(): Promise<SandboxInspection> {
    if (!this.containerId) {
      throw new Error('Sandbox container has not been created');
    }

    const inspected = await this.dockerClient.inspectContainer(this.containerId);
    return {
      id: inspected.Id ?? this.containerId,
      name: inspected.Name ? inspected.Name.replace(/^\//, '') : this.name,
      state: inspected.State?.Status ?? 'unknown'
    };
  }

  async execute(request: SandboxExecutionRequest): Promise<SandboxExecutionResult> {
    if (this.currentState !== 'CREATED' || !this.containerId) {
      throw new SandboxExecutionError('SANDBOX_NOT_CREATED', 'Sandbox container has not been created');
    }

    if (!request.command || request.timeoutMs <= 0 || request.maxStdoutBytes <= 0 || request.maxStderrBytes <= 0) {
      throw new SandboxExecutionError('EXECUTION_FAILED', 'Invalid sandbox execution request');
    }

    const startedAt = Date.now();
    let handle: DockerExecHandle | null = null;
    let timedOut = false;
    let outputLimited = false;
    let terminated = false;
    let stdout = Buffer.alloc(0);
    let stderr = Buffer.alloc(0);
    let signalOutputLimit!: () => void;
    const outputLimit = new Promise<'output-limit'>((resolve) => {
      signalOutputLimit = () => resolve('output-limit');
    });

    const terminate = async () => {
      if (terminated || !this.containerId) return;
      terminated = true;
      try {
        await this.dockerClient.killContainer(this.containerId);
      } finally {
        handle?.destroy();
      }
    };

    try {
      if (!this.containerStarted) {
        await this.dockerClient.startContainer(this.containerId);
        this.containerStarted = true;
      }
      const exec = await this.dockerClient.createExec(this.containerId, {
        Cmd: [request.command, ...request.args],
        AttachStdin: request.stdin !== null,
        AttachStdout: true,
        AttachStderr: true,
        Tty: false
      });
      handle = await this.dockerClient.startExec(exec.id, request.stdin !== null);
      handle.onStdout((chunk) => {
        const remaining = request.maxStdoutBytes - stdout.length;
        stdout = Buffer.concat([stdout, chunk.subarray(0, Math.max(remaining, 0))]);
        if (chunk.length > remaining && !outputLimited) {
          outputLimited = true;
          signalOutputLimit();
          void terminate();
        }
      });
      handle.onStderr((chunk) => {
        const remaining = request.maxStderrBytes - stderr.length;
        stderr = Buffer.concat([stderr, chunk.subarray(0, Math.max(remaining, 0))]);
        if (chunk.length > remaining && !outputLimited) {
          outputLimited = true;
          signalOutputLimit();
          void terminate();
        }
      });
      if (request.stdin !== null) {
        handle.write(request.stdin);
      }
      handle.end();

      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<'timeout'>((resolve) => {
        timeoutHandle = setTimeout(() => resolve('timeout'), request.timeoutMs);
      });
      const completion = handle.wait().then(() => 'completed' as const);
      const outcome = await Promise.race([completion, timeout, outputLimit]);
      if (timeoutHandle) clearTimeout(timeoutHandle);

      if (outcome === 'timeout') {
        timedOut = true;
        await terminate();
      } else if (outcome === 'output-limit' || outputLimited) {
        await terminate();
      }

      if (timedOut || outputLimited) {
        return {
          stdout: stdout.toString(),
          stderr: stderr.toString(),
          exitCode: null,
          executionTimeMs: Date.now() - startedAt,
          timedOut,
          errorCode: timedOut ? 'TIMEOUT' : 'OUTPUT_LIMIT'
        };
      }

      let inspected = await this.dockerClient.inspectExec(exec.id);
      while (inspected.ExitCode === null || inspected.ExitCode === undefined) {
        if (Date.now() - startedAt >= request.timeoutMs) {
          timedOut = true;
          await terminate();
          return {
            stdout: stdout.toString(),
            stderr: stderr.toString(),
            exitCode: null,
            executionTimeMs: Date.now() - startedAt,
            timedOut: true,
            errorCode: 'TIMEOUT'
          };
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
        inspected = await this.dockerClient.inspectExec(exec.id);
      }
      return {
        stdout: stdout.toString(),
        stderr: stderr.toString(),
        exitCode: inspected.ExitCode,
        executionTimeMs: Date.now() - startedAt,
        timedOut: false,
        errorCode: null
      };
    } catch (error) {
      if (error instanceof SandboxExecutionError) throw error;
      throw new SandboxExecutionError('EXECUTION_FAILED', 'Sandbox execution failed', { cause: error });
    }
  }

  async destroy(): Promise<void> {
    if (this.currentState === 'DESTROYED') {
      return;
    }

    if (!this.containerId) {
      this.currentState = 'DESTROYED';
      return;
    }

    this.currentState = 'DESTROYING';

    try {
      await this.dockerClient.removeContainer(this.containerId, {
        force: true,
        removeVolumes: false,
        v: false
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      if (!message.includes('No such container')) {
        throw error;
      }
    } finally {
      this.containerId = null;
      this.containerStarted = false;
      this.currentState = 'DESTROYED';
    }
  }
}

export type FakeSandboxOptions = {
  failCreate?: boolean;
};

export class FakeSandbox implements ExecutionSandbox {
  private currentState: SandboxState = 'NEW';
  private readonly failCreate: boolean;

  constructor(options: FakeSandboxOptions = {}) {
    this.failCreate = options.failCreate ?? false;
  }

  get state(): SandboxState {
    return this.currentState;
  }

  async create(): Promise<void> {
    if (this.currentState === 'DESTROYED') {
      throw new Error('Sandbox cannot be created after destruction');
    }

    if (this.failCreate) {
      this.currentState = 'FAILED';
      throw new Error('Fake sandbox creation failed');
    }

    this.currentState = 'CREATED';
  }

  async inspect(): Promise<SandboxInspection> {
    return {
      id: 'fake-sandbox',
      name: 'fake-sandbox',
      state: this.currentState === 'CREATED' ? 'created' : this.currentState === 'FAILED' ? 'failed' : 'new'
    };
  }

  async execute(_request: SandboxExecutionRequest): Promise<SandboxExecutionResult> {
    if (this.currentState !== 'CREATED') {
      throw new SandboxExecutionError('SANDBOX_NOT_CREATED', 'Fake sandbox has not been created');
    }
    return {
      stdout: '',
      stderr: '',
      exitCode: 0,
      executionTimeMs: 0,
      timedOut: false,
      errorCode: null
    };
  }

  async destroy(): Promise<void> {
    this.currentState = 'DESTROYED';
  }
}
