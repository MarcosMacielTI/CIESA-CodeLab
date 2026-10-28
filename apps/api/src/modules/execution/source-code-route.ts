import { Router } from 'express';
import { z } from 'zod';
import type { SourceCodeProvider } from '@ciesa/contracts';
import {
  SourceCodeAttemptNotFoundError,
  SourceCodeSubmissionNotFoundError,
  SourceCodeUnavailableError,
  PrismaSourceCodeProvider
} from './source-code-provider.js';
import { authenticateExecutorService } from './service-auth.js';

const requestSchema = z.object({
  attemptId: z.string().min(1)
}).strict();

export function createSourceCodeRouter(provider: SourceCodeProvider = new PrismaSourceCodeProvider()): Router {
  const router = Router();

  router.post('/internal/execution/source-code', authenticateExecutorService, async (request, response, next) => {
    try {
      const { attemptId } = requestSchema.parse(request.body);
      const sourceCode = await provider.getSourceCode(attemptId);
      response.status(200).json(sourceCode);
    } catch (error) {
      if (error instanceof SourceCodeAttemptNotFoundError) {
        response.status(404).json({ error: { code: 'ATTEMPT_NOT_FOUND', message: 'Attempt not found.' } });
        return;
      }

      if (error instanceof SourceCodeSubmissionNotFoundError) {
        response.status(404).json({ error: { code: 'SUBMISSION_NOT_FOUND', message: 'Submission not found.' } });
        return;
      }

      if (error instanceof SourceCodeUnavailableError) {
        response.status(422).json({ error: { code: 'SOURCE_CODE_UNAVAILABLE', message: 'Source code unavailable.' } });
        return;
      }

      next(error);
    }
  });

  return router;
}

export const sourceCodeRouter = createSourceCodeRouter();