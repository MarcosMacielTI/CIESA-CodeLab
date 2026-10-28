import { describe, expect, it, vi } from 'vitest';
import type { SourceCodeProvider } from '@ciesa/contracts';

import {
  PrismaSourceCodeProvider,
  SourceCodeAttemptNotFoundError,
  SourceCodeSubmissionNotFoundError,
  SourceCodeUnavailableError
} from './source-code-provider.js';

type Database = NonNullable<ConstructorParameters<typeof PrismaSourceCodeProvider>[0]>;

function databaseFor(result: { submission: { id: string; language: 'JAVA' | 'PYTHON'; sourceCode: string } | null } | null): Database {
  return {
    attempt: {
      findUnique: vi.fn().mockResolvedValue(result)
    }
  };
}

describe('PrismaSourceCodeProvider', () => {
  it('implements SourceCodeProvider and reads Attempt -> Submission', async () => {
    const database = databaseFor({
      submission: { id: 'submission-1', language: 'PYTHON', sourceCode: 'print(1)' }
    });
    const provider: SourceCodeProvider = new PrismaSourceCodeProvider(database);

    await expect(provider.getSourceCode('attempt-1')).resolves.toEqual({
      submissionId: 'submission-1',
      language: 'PYTHON',
      sourceCode: 'print(1)'
    });
    expect(database.attempt.findUnique).toHaveBeenCalledWith({
      where: { id: 'attempt-1' },
      select: {
        submission: {
          select: { id: true, language: true, sourceCode: true }
        }
      }
    });
  });

  it('throws a controlled error for an unknown Attempt', async () => {
    const provider = new PrismaSourceCodeProvider(databaseFor(null));

    await expect(provider.getSourceCode('missing-attempt')).rejects.toBeInstanceOf(SourceCodeAttemptNotFoundError);
  });

  it('throws a controlled error when the related Submission is missing', async () => {
    const provider = new PrismaSourceCodeProvider(databaseFor({ submission: null }));

    await expect(provider.getSourceCode('attempt-without-submission')).rejects.toBeInstanceOf(SourceCodeSubmissionNotFoundError);
  });

  it('throws a controlled error for empty source code', async () => {
    const provider = new PrismaSourceCodeProvider(databaseFor({
      submission: { id: 'submission-empty', language: 'JAVA', sourceCode: '   ' }
    }));

    await expect(provider.getSourceCode('attempt-empty-source')).rejects.toBeInstanceOf(SourceCodeUnavailableError);
  });

  it('is read-only and uses only the Attempt identifier', async () => {
    const database = databaseFor({
      submission: { id: 'submission-2', language: 'JAVA', sourceCode: 'class Main {}' }
    });
    const provider = new PrismaSourceCodeProvider(database);

    await provider.getSourceCode('attempt-2');

    expect(database.attempt.findUnique).toHaveBeenCalledTimes(1);
    expect(database.attempt).not.toHaveProperty('update');
    expect(database.attempt).not.toHaveProperty('create');
    expect(database.attempt).not.toHaveProperty('delete');
  });
});
