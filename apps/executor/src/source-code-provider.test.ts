import { describe, expect, it, vi } from 'vitest';

import { HttpSourceCodeProvider, SourceCodeBoundaryError } from './source-code-provider.js';

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  });
}

describe('HttpSourceCodeProvider', () => {
  it('requests source code by attempt id with the service token', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({
      submissionId: 'submission-1',
      language: 'PYTHON',
      sourceCode: 'print(1)'
    }));
    const provider = new HttpSourceCodeProvider({
      apiUrl: 'http://api.test/',
      serviceToken: 'service-token',
      fetcher
    });

    await expect(provider.getSourceCode('attempt-1')).resolves.toEqual({
      submissionId: 'submission-1',
      language: 'PYTHON',
      sourceCode: 'print(1)'
    });
    expect(fetcher).toHaveBeenCalledWith('http://api.test/internal/execution/source-code', expect.objectContaining({
      method: 'POST',
      headers: {
        authorization: 'Bearer service-token',
        'content-type': 'application/json'
      },
      body: JSON.stringify({ attemptId: 'attempt-1' })
    }));
  });

  it('preserves boundary errors returned by the API', async () => {
    const provider = new HttpSourceCodeProvider({
      apiUrl: 'http://api.test',
      serviceToken: 'service-token',
      fetcher: vi.fn<typeof fetch>().mockResolvedValue(response({
        error: { code: 'ATTEMPT_NOT_FOUND', message: 'Attempt not found.' }
      }, 404))
    });

    await expect(provider.getSourceCode('missing')).rejects.toMatchObject({
      code: 'ATTEMPT_NOT_FOUND',
      status: 404
    });
  });

  it('translates aborts into a timeout error', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation((_input, init) => new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    const provider = new HttpSourceCodeProvider({
      apiUrl: 'http://api.test',
      serviceToken: 'service-token',
      timeoutMs: 1,
      fetcher
    });

    await expect(provider.getSourceCode('slow')).rejects.toEqual(expect.objectContaining({
      code: 'TIMEOUT',
      status: 504
    } satisfies Partial<SourceCodeBoundaryError>));
  });

  it('rejects malformed successful responses without logging source code', async () => {
    const provider = new HttpSourceCodeProvider({
      apiUrl: 'http://api.test',
      serviceToken: 'service-token',
      fetcher: vi.fn<typeof fetch>().mockResolvedValue(response({ sourceCode: 'secret' }))
    });

    await expect(provider.getSourceCode('malformed')).rejects.toMatchObject({
      code: 'COMMUNICATION_ERROR'
    });
  });
});