import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { appConfig } from '@ciesa/config';

function tokensMatch(received: string, expected: string): boolean {
  const receivedBuffer = Buffer.from(received);
  const expectedBuffer = Buffer.from(expected);
  return receivedBuffer.length === expectedBuffer.length && timingSafeEqual(receivedBuffer, expectedBuffer);
}

export function authenticateExecutorService(request: Request, response: Response, next: NextFunction): void {
  const configuredToken = appConfig.executorServiceToken;
  const authorization = request.header('authorization');
  const match = authorization?.match(/^Bearer\s+(.+)$/i);

  if (!configuredToken || !match || !tokensMatch(match[1], configuredToken)) {
    response.status(401).json({
      error: { code: 'UNAUTHORIZED', message: 'Executor service authentication required.' }
    });
    return;
  }

  next();
}