import type {
  GetSourceCodeResponse,
  SourceCodeBoundaryErrorCode,
  SourceCodeProvider
} from '@ciesa/contracts';

export class SourceCodeBoundaryError extends Error {
  constructor(
    readonly code: SourceCodeBoundaryErrorCode,
    readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'SourceCodeBoundaryError';
  }
}

type FetchLike = typeof fetch;

export type HttpSourceCodeProviderOptions = {
  apiUrl: string;
  serviceToken: string;
  timeoutMs?: number;
  fetcher?: FetchLike;
};

function errorCodeForStatus(status: number): SourceCodeBoundaryErrorCode {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'ATTEMPT_NOT_FOUND';
  if (status === 422) return 'SOURCE_CODE_UNAVAILABLE';
  if (status === 504) return 'TIMEOUT';
  if (status === 502 || status === 503) return 'COMMUNICATION_ERROR';
  return status >= 500 ? 'INTERNAL_ERROR' : 'COMMUNICATION_ERROR';
}

export class HttpSourceCodeProvider implements SourceCodeProvider {
  private readonly apiUrl: string;
  private readonly serviceToken: string;
  private readonly timeoutMs: number;
  private readonly fetcher: FetchLike;

  constructor(options: HttpSourceCodeProviderOptions) {
    this.apiUrl = options.apiUrl.replace(/\/$/, '');
    this.serviceToken = options.serviceToken;
    this.timeoutMs = options.timeoutMs ?? 2_000;
    this.fetcher = options.fetcher ?? fetch;
  }

  async getSourceCode(attemptId: string): Promise<GetSourceCodeResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await this.fetcher(`${this.apiUrl}/internal/execution/source-code`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.serviceToken}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({ attemptId }),
        signal: controller.signal
      });

      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const error = payload && typeof payload === 'object' && 'error' in payload
          ? (payload as { error?: { code?: SourceCodeBoundaryErrorCode; message?: string } }).error
          : undefined;
        throw new SourceCodeBoundaryError(
          error?.code ?? errorCodeForStatus(response.status),
          response.status,
          error?.message ?? 'Source code boundary request failed.'
        );
      }

      if (
        !payload ||
        typeof payload !== 'object' ||
        !('submissionId' in payload) ||
        !('language' in payload) ||
        !('sourceCode' in payload) ||
        typeof payload.submissionId !== 'string' ||
        (payload.language !== 'JAVA' && payload.language !== 'PYTHON') ||
        typeof payload.sourceCode !== 'string' ||
        payload.submissionId.length === 0 ||
        payload.sourceCode.length === 0
      ) {
        throw new SourceCodeBoundaryError('COMMUNICATION_ERROR', response.status, 'Invalid source code boundary response.');
      }

      return payload as GetSourceCodeResponse;
    } catch (error) {
      if (error instanceof SourceCodeBoundaryError) throw error;
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new SourceCodeBoundaryError('TIMEOUT', 504, 'Source code boundary request timed out.');
      }
      throw new SourceCodeBoundaryError('COMMUNICATION_ERROR', 502, 'Source code boundary communication failed.');
    } finally {
      clearTimeout(timeout);
    }
  }
}