import type { ExecutionRuntimeLimits } from '@ciesa/contracts';

import type { ExecutionSandbox } from './sandbox.js';

export type SupportedLanguage = 'java' | 'python';

export type LanguageRuntimeStatus =
  | 'NOT_IMPLEMENTED'
  | 'PREPARED'
  | 'INFRASTRUCTURE_ERROR'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'TIMEOUT';

export type LanguageRuntimeRequest = {
  language: SupportedLanguage;
  limits: ExecutionRuntimeLimits;
  submissionId?: string;
  attemptId?: string;
  sourceCode?: string;
  stdin?: string | null;
};

export type LanguageRuntimePreparation = {
  readonly language: SupportedLanguage;
  readonly limits: Readonly<ExecutionRuntimeLimits>;
  readonly logicalOnly: true;
};

export type LanguageRuntimePrepareResult = {
  status: 'PREPARED';
  errorCode: string | null;
  preparation: LanguageRuntimePreparation;
};

export type LanguageRuntimeResult = {
  status: LanguageRuntimeStatus;
  verdict?: 'ACCEPTED' | 'COMPILE_ERROR' | 'RUNTIME_ERROR' | 'TIME_LIMIT' | 'SYSTEM_ERROR' | null;
  stdout?: string;
  stderr?: string;
  compilationOutput?: string | null;
  exitCode?: number | null;
  executionTimeMs?: number | null;
  timedOut?: boolean;
  errorCode?: string | null;
  failureReason?: string | null;
  preparation?: LanguageRuntimePreparation | null;
};

export interface LanguageRuntime {
  readonly language: SupportedLanguage;
  prepare(request: LanguageRuntimeRequest): Promise<LanguageRuntimePrepareResult>;
  execute(request: LanguageRuntimeRequest): Promise<LanguageRuntimeResult>;
}

export type LanguageRuntimeDependencies = {
  sandbox: ExecutionSandbox;
};

abstract class StubLanguageRuntime implements LanguageRuntime {
  abstract readonly language: SupportedLanguage;

  protected constructor(protected readonly dependencies: LanguageRuntimeDependencies) { }

  protected validatePreparedRequest(request: LanguageRuntimeRequest): void {
    if (request.language !== this.language) {
      throw new Error(`Language runtime mismatch: expected ${this.language}`);
    }

    if (request.limits.timeoutMs <= 0 || request.limits.memoryMb <= 0 || request.limits.pidsLimit <= 0) {
      throw new Error(`Invalid runtime limits for ${this.language}`);
    }

    if (
      request.limits.networkDisabled !== true ||
      request.limits.user.trim().length === 0 ||
      request.limits.user === 'root' ||
      request.limits.user === '0' ||
      request.limits.user === '0:0'
    ) {
      throw new Error(`Runtime constraints are not valid for ${this.language}`);
    }
  }

  protected buildRuntimeScript(sourceCode: string): string {
    return sourceCode;
  }

  protected buildSandboxRequest(request: LanguageRuntimeRequest): {
    command: string;
    args: string[];
    stdin: string | null;
    timeoutMs: number;
    maxStdoutBytes: number;
    maxStderrBytes: number;
  } {
    return {
      command: 'sh',
      args: ['-lc', this.buildRuntimeScript(request.sourceCode ?? '')],
      stdin: request.stdin ?? null,
      timeoutMs: request.limits.timeoutMs,
      maxStdoutBytes: 64 * 1024,
      maxStderrBytes: 64 * 1024
    };
  }

  protected normalizeRuntimeFailure(result: {
    stdout: string;
    stderr: string;
    exitCode: number | null;
    executionTimeMs: number | null;
    timedOut: boolean;
    errorCode: string | null;
    verdict: 'ACCEPTED' | 'COMPILE_ERROR' | 'RUNTIME_ERROR' | 'TIME_LIMIT' | 'SYSTEM_ERROR';
    status: 'SUCCEEDED' | 'FAILED' | 'TIMEOUT';
    failureReason: string | null;
    compilationOutput?: string | null;
  }): LanguageRuntimeResult {
    return {
      status: result.status,
      verdict: result.verdict,
      stdout: result.stdout,
      stderr: result.stderr,
      compilationOutput: result.compilationOutput ?? null,
      exitCode: result.exitCode,
      executionTimeMs: result.executionTimeMs,
      timedOut: result.timedOut,
      errorCode: result.errorCode,
      failureReason: result.failureReason,
      preparation: null
    };
  }

  async prepare(request: LanguageRuntimeRequest): Promise<LanguageRuntimePrepareResult> {
    this.validatePreparedRequest(request);

    return {
      status: 'PREPARED',
      errorCode: null,
      preparation: Object.freeze({
        language: this.language,
        limits: Object.freeze({ ...request.limits }),
        logicalOnly: true
      })
    };
  }

  async execute(request: LanguageRuntimeRequest): Promise<LanguageRuntimeResult> {
    this.validatePreparedRequest(request);

    if (!request.sourceCode || request.sourceCode.trim().length === 0) {
      return this.normalizeRuntimeFailure({
        stdout: '',
        stderr: 'Source code is empty.',
        exitCode: 1,
        executionTimeMs: 0,
        timedOut: false,
        errorCode: 'EMPTY_SOURCE_CODE',
        verdict: 'SYSTEM_ERROR',
        status: 'FAILED',
        failureReason: 'Source code is empty.'
      });
    }

    const result = await this.dependencies.sandbox.execute(this.buildSandboxRequest(request));

    if (result.timedOut || result.errorCode === 'TIMEOUT') {
      return this.normalizeRuntimeFailure({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionTimeMs: result.executionTimeMs,
        timedOut: true,
        errorCode: 'TIMEOUT',
        verdict: 'TIME_LIMIT',
        status: 'TIMEOUT',
        failureReason: 'Execution timed out.'
      });
    }

    if (result.errorCode && result.errorCode !== 'TIMEOUT') {
      return this.normalizeRuntimeFailure({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionTimeMs: result.executionTimeMs,
        timedOut: false,
        errorCode: result.errorCode,
        verdict: 'SYSTEM_ERROR',
        status: 'FAILED',
        failureReason: 'Sandbox execution failed.'
      });
    }

    return this.normalizeRuntimeFailure({
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      executionTimeMs: result.executionTimeMs,
      timedOut: false,
      errorCode: null,
      verdict: 'ACCEPTED',
      status: 'SUCCEEDED',
      failureReason: null
    });
  }
}

export class JavaRuntime extends StubLanguageRuntime {
  readonly language = 'java' as const;

  constructor(dependencies: LanguageRuntimeDependencies) {
    super(dependencies);
  }

  protected override buildRuntimeScript(sourceCode: string): string {
    const className = /public\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(sourceCode)?.[1] ?? 'Main';
    const fileName = `${className}.java`;
    const marker = '__CIESA_COMPILE_ERROR__';

    return [
      'set +e',
      `cat <<'EOF' > /tmp/${fileName}`,
      sourceCode,
      'EOF',
      'cd /tmp',
      `javac ${fileName} 2>&1`,
      'compile_exit=$?',
      `if [ $compile_exit -ne 0 ]; then`,
      `  echo "${marker}" >&2`,
      '  exit 1',
      'fi',
      `java ${className}`,
      'exit $?'
    ].join('\n');
  }

  override async execute(request: LanguageRuntimeRequest): Promise<LanguageRuntimeResult> {
    this.validatePreparedRequest(request);

    if (!request.sourceCode || request.sourceCode.trim().length === 0) {
      return this.normalizeRuntimeFailure({
        stdout: '',
        stderr: 'Source code is empty.',
        exitCode: 1,
        executionTimeMs: 0,
        timedOut: false,
        errorCode: 'EMPTY_SOURCE_CODE',
        verdict: 'SYSTEM_ERROR',
        status: 'FAILED',
        failureReason: 'Source code is empty.'
      });
    }

    const result = await this.dependencies.sandbox.execute(this.buildSandboxRequest(request));
    const marker = '__CIESA_COMPILE_ERROR__';

    if (result.timedOut || result.errorCode === 'TIMEOUT') {
      return this.normalizeRuntimeFailure({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionTimeMs: result.executionTimeMs,
        timedOut: true,
        errorCode: 'TIMEOUT',
        verdict: 'TIME_LIMIT',
        status: 'TIMEOUT',
        failureReason: 'Execution timed out.'
      });
    }

    if (result.errorCode && result.errorCode !== 'TIMEOUT') {
      return this.normalizeRuntimeFailure({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionTimeMs: result.executionTimeMs,
        timedOut: false,
        errorCode: result.errorCode,
        verdict: 'SYSTEM_ERROR',
        status: 'FAILED',
        failureReason: 'Sandbox execution failed.'
      });
    }

    if (result.exitCode !== 0 && /(?:error:|reached end of file|cannot find symbol|illegal start of expression|not a statement)/i.test(result.stderr ?? '')) {
      const cleaned = (result.stderr ?? '').replace(marker, '').replace(/\n+/g, '\n').trim();
      return this.normalizeRuntimeFailure({
        stdout: result.stdout,
        stderr: cleaned,
        exitCode: result.exitCode,
        executionTimeMs: result.executionTimeMs,
        timedOut: false,
        errorCode: 'COMPILATION_FAILED',
        verdict: 'COMPILE_ERROR',
        status: 'FAILED',
        failureReason: 'Java compilation failed.',
        compilationOutput: cleaned
      });
    }

    if (result.exitCode !== 0) {
      return this.normalizeRuntimeFailure({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionTimeMs: result.executionTimeMs,
        timedOut: false,
        errorCode: 'RUNTIME_ERROR',
        verdict: 'RUNTIME_ERROR',
        status: 'FAILED',
        failureReason: 'Java program exited with a non-zero status.'
      });
    }

    return this.normalizeRuntimeFailure({
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      executionTimeMs: result.executionTimeMs,
      timedOut: false,
      errorCode: null,
      verdict: 'ACCEPTED',
      status: 'SUCCEEDED',
      failureReason: null
    });
  }
}

export class PythonRuntime extends StubLanguageRuntime {
  readonly language = 'python' as const;

  constructor(dependencies: LanguageRuntimeDependencies) {
    super(dependencies);
  }

  protected override buildRuntimeScript(sourceCode: string): string {
    return [
      'set +e',
      'PY_BIN=$(command -v python3 || command -v python || true)',
      'if [ -z "$PY_BIN" ]; then',
      '  echo "Python runtime is unavailable." >&2',
      '  exit 127',
      'fi',
      'cat <<\'EOF\' > /tmp/main.py',
      sourceCode,
      'EOF',
      '"$PY_BIN" /tmp/main.py',
      'exit $?'
    ].join('\n');
  }

  override async execute(request: LanguageRuntimeRequest): Promise<LanguageRuntimeResult> {
    this.validatePreparedRequest(request);

    if (!request.sourceCode || request.sourceCode.trim().length === 0) {
      return this.normalizeRuntimeFailure({
        stdout: '',
        stderr: 'Source code is empty.',
        exitCode: 1,
        executionTimeMs: 0,
        timedOut: false,
        errorCode: 'EMPTY_SOURCE_CODE',
        verdict: 'SYSTEM_ERROR',
        status: 'FAILED',
        failureReason: 'Source code is empty.'
      });
    }

    const result = await this.dependencies.sandbox.execute(this.buildSandboxRequest(request));

    if (result.timedOut || result.errorCode === 'TIMEOUT') {
      return this.normalizeRuntimeFailure({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionTimeMs: result.executionTimeMs,
        timedOut: true,
        errorCode: 'TIMEOUT',
        verdict: 'TIME_LIMIT',
        status: 'TIMEOUT',
        failureReason: 'Execution timed out.'
      });
    }

    if (result.errorCode && result.errorCode !== 'TIMEOUT') {
      return this.normalizeRuntimeFailure({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionTimeMs: result.executionTimeMs,
        timedOut: false,
        errorCode: result.errorCode,
        verdict: 'SYSTEM_ERROR',
        status: 'FAILED',
        failureReason: 'Sandbox execution failed.'
      });
    }

    if (result.exitCode !== 0) {
      return this.normalizeRuntimeFailure({
        stdout: result.stdout,
        stderr: result.stderr,
        exitCode: result.exitCode,
        executionTimeMs: result.executionTimeMs,
        timedOut: false,
        errorCode: 'RUNTIME_ERROR',
        verdict: 'RUNTIME_ERROR',
        status: 'FAILED',
        failureReason: 'Python program exited with a non-zero status.'
      });
    }

    return this.normalizeRuntimeFailure({
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.exitCode,
      executionTimeMs: result.executionTimeMs,
      timedOut: false,
      errorCode: null,
      verdict: 'ACCEPTED',
      status: 'SUCCEEDED',
      failureReason: null
    });
  }
}

export class LanguageRuntimeRegistry {
  private readonly runtimes: ReadonlyMap<SupportedLanguage, LanguageRuntime>;

  constructor(runtimes: Iterable<LanguageRuntime>) {
    const entries = Array.from(runtimes, (runtime) => [runtime.language, runtime] as const);
    this.runtimes = new Map(entries);
  }

  get(language: string): LanguageRuntime {
    if (language !== 'java' && language !== 'python') {
      throw new Error(`Unsupported language: ${language}`);
    }

    const runtime = this.runtimes.get(language);
    if (!runtime) {
      throw new Error(`No runtime registered for language: ${language}`);
    }

    return runtime;
  }
}

export function createLanguageRuntimeRegistry(dependencies: LanguageRuntimeDependencies): LanguageRuntimeRegistry {
  return new LanguageRuntimeRegistry([
    new JavaRuntime(dependencies),
    new PythonRuntime(dependencies)
  ]);
}
