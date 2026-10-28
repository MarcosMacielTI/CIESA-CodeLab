import type { AuthResponse, PublicUser } from '@ciesa/contracts';

export const AUTH_TOKEN_KEY = 'auth_token';

export type ApiErrorPayload = {
  error?: { code?: string; message?: string; details?: Record<string, string[]> };
};

export class ApiError extends Error {
  constructor(readonly status: number, readonly payload: ApiErrorPayload = {}) {
    super(payload.error?.message ?? 'Não foi possível concluir a operação.');
    this.name = 'ApiError';
  }
}

export type RequestOptions = Omit<RequestInit, 'body' | 'headers'> & {
  token?: string | null;
  body?: unknown;
  onUnauthorized?: () => void;
};

const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { token, body, onUnauthorized, ...requestInit } = options;
  const nativeHeaders = new Headers(requestInit.headers as HeadersInit | undefined);
  const headers = new Headers(nativeHeaders);

  if (body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    const authorization = `Bearer ${token}`;
    headers.set('Authorization', authorization);
    Object.defineProperty(headers, 'Authorization', {
      configurable: true,
      enumerable: true,
      value: authorization
    });
  }

  let response: Response;
  try {
    response = await fetch(`${apiUrl}${path}`, {
      ...requestInit,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new ApiError(0, { error: { code: 'NETWORK_ERROR', message: 'Não foi possível conectar à API.' } });
  }

  const payload = (await response.json().catch(() => ({}))) as T & ApiErrorPayload;
  if (!response.ok) {
    if (response.status === 401) onUnauthorized?.();
    throw new ApiError(response.status, payload);
  }
  return payload as T;
}

export function readAuthToken(): string | null { return sessionStorage.getItem(AUTH_TOKEN_KEY); }
export function saveAuthToken(token: string): void { sessionStorage.setItem(AUTH_TOKEN_KEY, token); }
export function clearAuthToken(): void { sessionStorage.removeItem(AUTH_TOKEN_KEY); }

export function login(email: string, password: string): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/login', { method: 'POST', body: { email, password } });
}

export function register(name: string, email: string, password: string): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/auth/register', { method: 'POST', body: { name, email, password } });
}

export function getCurrentUser(token: string, onUnauthorized: () => void): Promise<{ user: PublicUser }> {
  return apiRequest<{ user: PublicUser }>('/auth/me', { token, onUnauthorized });
}