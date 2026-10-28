import type { ExecutionLanguage } from './index.js';

export type SourceCodeBoundaryErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'ATTEMPT_NOT_FOUND'
  | 'SUBMISSION_NOT_FOUND'
  | 'SOURCE_CODE_UNAVAILABLE'
  | 'TIMEOUT'
  | 'COMMUNICATION_ERROR'
  | 'INTERNAL_ERROR';

export type GetSourceCodeRequest = {
  attemptId: string;
};

export type SourceCode = {
  submissionId: string;
  language: ExecutionLanguage;
  sourceCode: string;
};

export type GetSourceCodeResponse = SourceCode;

export type SourceCodeBoundaryError = {
  code: SourceCodeBoundaryErrorCode;
  message: string;
};

export interface SourceCodeProvider {
  getSourceCode(attemptId: string): Promise<SourceCode>;
}