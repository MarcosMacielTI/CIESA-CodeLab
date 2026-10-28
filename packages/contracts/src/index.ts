export type HealthStatus = {
  ok: boolean;
  service: string;
  status?: string;
  timestamp?: string;
};

export type UserRole = 'STUDENT' | 'TEACHER' | 'ADMIN';

export const defaultHealthStatus: HealthStatus = {
  ok: true,
  service: 'ciesa-contracts',
  status: 'ready'
};

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
  updatedAt: string;
};

export type AuthResponse = {
  user: PublicUser;
  token: string;
};

export type {
  GetSourceCodeRequest,
  GetSourceCodeResponse,
  SourceCode,
  SourceCodeBoundaryError,
  SourceCodeBoundaryErrorCode,
  SourceCodeProvider
} from './source-code.js';

export type ExecutionLanguage = 'JAVA' | 'PYTHON';

export type ExecutionJobStatus = 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'TIMEOUT' | 'CANCELLED';

export type ExecutionVerdict =
  | 'ACCEPTED'
  | 'WRONG_ANSWER'
  | 'COMPILE_ERROR'
  | 'RUNTIME_ERROR'
  | 'TIME_LIMIT'
  | 'MEMORY_LIMIT'
  | 'OUTPUT_LIMIT'
  | 'SYSTEM_ERROR';

export type ExecutionJob = {
  contractVersion: '1.0';
  submissionId: string;
  attemptId: string;
  language: ExecutionLanguage;
};

export type ExecutionResult = {
  contractVersion: '1.0';
  submissionId: string;
  attemptId: string;
  status: ExecutionJobStatus;
  verdict: ExecutionVerdict | null;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  compilationOutput: string | null;
  executionTimeMs: number | null;
  memoryUsedBytes: number | null;
  errorCode: string | null;
  failureReason: string | null;
};

export type ExecutionRuntimeStatus =
  | 'QUEUED'
  | 'INITIALIZING'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'TIMEOUT'
  | 'CANCELLED';

export type ExecutionRuntimeLimits = {
  timeoutMs: number;
  memoryMb: number;
  pidsLimit: number;
  networkDisabled: true;
  user: string;
};

export type ExecutionRuntimeRequest = {
  submissionId: string;
  attemptId: string;
  language: ExecutionLanguage;
  limits: ExecutionRuntimeLimits;
  sourceCode?: string;
  stdin?: string | null;
};

export type ExecutionRuntimeResult = {
  contractVersion: '1.0';
  submissionId: string;
  attemptId: string;
  status: ExecutionRuntimeStatus;
  verdict: ExecutionVerdict | null;
  stdout: string;
  stderr: string;
  compilationOutput?: string | null;
  exitCode: number | null;
  executionTimeMs: number | null;
  memoryUsedMb: number | null;
  errorCode: string | null;
  timedOut?: boolean;
  failureReason?: string | null;
};

const executionResultStatuses: readonly ExecutionJobStatus[] = [
  'COMPLETED',
  'FAILED',
  'TIMEOUT',
  'CANCELLED'
];

export function isExecutionResult(value: unknown): value is ExecutionResult {
  if (!isRecord(value) || !hasOnlyKeys(value, [
    'contractVersion',
    'submissionId',
    'attemptId',
    'status',
    'verdict',
    'stdout',
    'stderr',
    'compilationOutput',
    'exitCode',
    'executionTimeMs',
    'memoryUsedBytes',
    'errorCode',
    'failureReason'
  ])) {
    return false;
  }

  return (
    value.contractVersion === '1.0' &&
    typeof value.submissionId === 'string' &&
    value.submissionId.length > 0 &&
    typeof value.attemptId === 'string' &&
    value.attemptId.length > 0 &&
    typeof value.status === 'string' &&
    executionResultStatuses.includes(value.status as ExecutionJobStatus) &&
    (value.verdict === null || (typeof value.verdict === 'string' && executionVerdicts.includes(value.verdict as ExecutionVerdict))) &&
    typeof value.stdout === 'string' &&
    typeof value.stderr === 'string' &&
    (value.compilationOutput === null || typeof value.compilationOutput === 'string') &&
    (value.exitCode === null || Number.isInteger(value.exitCode)) &&
    (value.executionTimeMs === null || isNonNegativeFiniteNumber(value.executionTimeMs)) &&
    (value.memoryUsedBytes === null || isNonNegativeFiniteNumber(value.memoryUsedBytes)) &&
    (value.errorCode === null || (typeof value.errorCode === 'string' && value.errorCode.length > 0)) &&
    (value.failureReason === null || typeof value.failureReason === 'string')
  );
}

export function parseExecutionResult(value: unknown): ExecutionResult {
  if (!isExecutionResult(value)) {
    throw new Error('Invalid ExecutionResult');
  }

  return value;
}

export interface ExecutionRuntimeAdapter {
  execute(request: ExecutionRuntimeRequest): Promise<ExecutionRuntimeResult>;
}

const executionRuntimeStatuses: readonly ExecutionRuntimeStatus[] = [
  'QUEUED',
  'INITIALIZING',
  'RUNNING',
  'SUCCEEDED',
  'FAILED',
  'TIMEOUT',
  'CANCELLED'
];

const executionLanguages: readonly ExecutionLanguage[] = ['JAVA', 'PYTHON'];

const executionVerdicts: readonly ExecutionVerdict[] = [
  'ACCEPTED',
  'WRONG_ANSWER',
  'COMPILE_ERROR',
  'RUNTIME_ERROR',
  'TIME_LIMIT',
  'MEMORY_LIMIT',
  'OUTPUT_LIMIT',
  'SYSTEM_ERROR'
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isPositiveFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function isNonNegativeFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isExecutionRuntimeLimits(value: unknown): value is ExecutionRuntimeLimits {
  if (!isRecord(value) || !hasOnlyKeys(value, ['timeoutMs', 'memoryMb', 'pidsLimit', 'networkDisabled', 'user'])) {
    return false;
  }

  return (
    isPositiveFiniteNumber(value.timeoutMs) &&
    isPositiveFiniteNumber(value.memoryMb) &&
    typeof value.pidsLimit === 'number' &&
    Number.isInteger(value.pidsLimit) &&
    value.pidsLimit > 0 &&
    value.networkDisabled === true &&
    typeof value.user === 'string' &&
    value.user.trim().length > 0 &&
    value.user !== 'root' &&
    value.user !== '0' &&
    value.user !== '0:0'
  );
}

export function isExecutionRuntimeRequest(value: unknown): value is ExecutionRuntimeRequest {
  if (!isRecord(value) || !hasOnlyKeys(value, ['submissionId', 'attemptId', 'language', 'limits', 'sourceCode', 'stdin'])) {
    return false;
  }

  return (
    typeof value.submissionId === 'string' &&
    value.submissionId.length > 0 &&
    typeof value.attemptId === 'string' &&
    value.attemptId.length > 0 &&
    typeof value.language === 'string' &&
    executionLanguages.includes(value.language as ExecutionLanguage) &&
    isExecutionRuntimeLimits(value.limits) &&
    (value.sourceCode === undefined || (typeof value.sourceCode === 'string' && value.sourceCode.length >= 0)) &&
    (value.stdin === undefined || value.stdin === null || typeof value.stdin === 'string')
  );
}

export function parseExecutionRuntimeRequest(value: unknown): ExecutionRuntimeRequest {
  if (!isExecutionRuntimeRequest(value)) {
    throw new Error('Invalid ExecutionRuntimeRequest');
  }

  return value;
}

export function isExecutionRuntimeResult(value: unknown): value is ExecutionRuntimeResult {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, [
      'contractVersion',
      'submissionId',
      'attemptId',
      'status',
      'verdict',
      'stdout',
      'stderr',
      'compilationOutput',
      'exitCode',
      'executionTimeMs',
      'memoryUsedMb',
      'errorCode',
      'timedOut',
      'failureReason'
    ])
  ) {
    return false;
  }

  return (
    value.contractVersion === '1.0' &&
    typeof value.submissionId === 'string' &&
    value.submissionId.length > 0 &&
    typeof value.attemptId === 'string' &&
    value.attemptId.length > 0 &&
    typeof value.status === 'string' &&
    executionRuntimeStatuses.includes(value.status as ExecutionRuntimeStatus) &&
    (value.verdict === null || (typeof value.verdict === 'string' && executionVerdicts.includes(value.verdict as ExecutionVerdict))) &&
    typeof value.stdout === 'string' &&
    typeof value.stderr === 'string' &&
    (value.compilationOutput === null || typeof value.compilationOutput === 'string') &&
    (value.exitCode === null || Number.isInteger(value.exitCode)) &&
    (value.executionTimeMs === null || isNonNegativeFiniteNumber(value.executionTimeMs)) &&
    (value.memoryUsedMb === null || isNonNegativeFiniteNumber(value.memoryUsedMb)) &&
    (value.errorCode === null || (typeof value.errorCode === 'string' && value.errorCode.length > 0)) &&
    (value.timedOut === undefined || typeof value.timedOut === 'boolean') &&
    (value.failureReason === undefined || value.failureReason === null || typeof value.failureReason === 'string')
  );
}

export function parseExecutionRuntimeResult(value: unknown): ExecutionRuntimeResult {
  if (!isExecutionRuntimeResult(value)) {
    throw new Error('Invalid ExecutionRuntimeResult');
  }

  return value;
}
