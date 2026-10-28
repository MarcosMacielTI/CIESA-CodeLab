import express from 'express';
import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import type { SourceCodeProvider } from '@ciesa/contracts';

import { prisma } from '../../lib/prisma.js';
import { errorHandler } from '../../shared/error-handler.js';
import { createSourceCodeRouter } from './source-code-route.js';

function createApp(provider: SourceCodeProvider) {
  const app = express();
  app.use(express.json());
  app.use(createSourceCodeRouter(provider));
  app.use(errorHandler);
  return app;
}

afterAll(async () => {
  await prisma.$disconnect();
});

describe('source code internal route', () => {
  it('requires the executor service token', async () => {
    const provider: SourceCodeProvider = {
      getSourceCode: async () => ({ submissionId: 'submission-1', language: 'JAVA', sourceCode: 'class Main {}' })
    };

    const response = await request(createApp(provider))
      .post('/internal/execution/source-code')
      .send({ attemptId: 'attempt-1' });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'UNAUTHORIZED', message: 'Executor service authentication required.' }
    });
  });

  it('resolves source code using only the attempt id', async () => {
    const attemptIds: string[] = [];
    const provider: SourceCodeProvider = {
      getSourceCode: async (attemptId) => {
        attemptIds.push(attemptId);
        return { submissionId: 'submission-1', language: 'PYTHON', sourceCode: 'print(1)' };
      }
    };

    const response = await request(createApp(provider))
      .post('/internal/execution/source-code')
      .set('Authorization', 'Bearer test-executor-service-token')
      .send({ attemptId: 'attempt-1' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ submissionId: 'submission-1', language: 'PYTHON', sourceCode: 'print(1)' });
    expect(attemptIds).toEqual(['attempt-1']);
  });

  it('rejects extra request fields', async () => {
    const provider: SourceCodeProvider = {
      getSourceCode: async () => ({ submissionId: 'submission-1', language: 'JAVA', sourceCode: 'class Main {}' })
    };

    const response = await request(createApp(provider))
      .post('/internal/execution/source-code')
      .set('Authorization', 'Bearer test-executor-service-token')
      .send({ attemptId: 'attempt-1', sourceCode: 'must-not-be-accepted' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('maps provider errors without exposing source code', async () => {
    const provider: SourceCodeProvider = {
      getSourceCode: async () => { throw new Error('provider failure'); }
    };

    const response = await request(createApp(provider))
      .post('/internal/execution/source-code')
      .set('Authorization', 'Bearer test-executor-service-token')
      .send({ attemptId: 'attempt-1' });

    expect(response.status).toBe(500);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(response.body)).not.toContain('sourceCode');
  });
});