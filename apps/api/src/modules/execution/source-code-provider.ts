import type { SourceCode, SourceCodeProvider } from '@ciesa/contracts';
import { prisma } from '../../lib/prisma.js';

type SourceCodeRecord = {
  id: string;
  language: SourceCode['language'];
  sourceCode: string;
};

type SourceCodeProviderDatabase = {
  attempt: {
    findUnique(args: {
      where: { id: string };
      select: {
        submission: {
          select: {
            id: true;
            language: true;
            sourceCode: true;
          };
        };
      };
    }): Promise<{ submission: SourceCodeRecord | null } | null>;
  };
};

export class SourceCodeAttemptNotFoundError extends Error {
  constructor(attemptId: string) {
    super(`Attempt not found: ${attemptId}`);
    this.name = 'SourceCodeAttemptNotFoundError';
  }
}

export class SourceCodeUnavailableError extends Error {
  constructor(attemptId: string) {
    super(`Source code unavailable for attempt: ${attemptId}`);
    this.name = 'SourceCodeUnavailableError';
  }
}

export class SourceCodeSubmissionNotFoundError extends Error {
  constructor(attemptId: string) {
    super(`Submission not found for attempt: ${attemptId}`);
    this.name = 'SourceCodeSubmissionNotFoundError';
  }
}

export class PrismaSourceCodeProvider implements SourceCodeProvider {
  constructor(private readonly database: SourceCodeProviderDatabase = prisma) { }

  async getSourceCode(attemptId: string): Promise<SourceCode> {
    const attempt = await this.database.attempt.findUnique({
      where: { id: attemptId },
      select: {
        submission: {
          select: {
            id: true,
            language: true,
            sourceCode: true
          }
        }
      }
    });

    if (!attempt) throw new SourceCodeAttemptNotFoundError(attemptId);
    if (!attempt.submission) throw new SourceCodeSubmissionNotFoundError(attemptId);
    if (attempt.submission.sourceCode.trim().length === 0) throw new SourceCodeUnavailableError(attemptId);

    return {
      submissionId: attempt.submission.id,
      language: attempt.submission.language,
      sourceCode: attempt.submission.sourceCode
    };
  }
}
