import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, AUTH_TOKEN_KEY, clearAuthToken, getCurrentUser, login, register, saveAuthToken } from './api';

const user = { id: 'user-1', name: 'Student', email: 'student@example.com', role: 'STUDENT' as const, createdAt: '', updatedAt: '' };

beforeEach(() => {
  vi.restoreAllMocks();
  const storage = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) });
});

describe('frontend authentication API', () => {
  it('stores and clears the session token', () => {
    saveAuthToken('token'); expect(sessionStorage.getItem(AUTH_TOKEN_KEY)).toBe('token'); clearAuthToken(); expect(sessionStorage.getItem(AUTH_TOKEN_KEY)).toBeNull();
  });
  it('sends login credentials and returns AuthResponse', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ user, token: 'token' }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    await expect(login('student@example.com', 'password')).resolves.toEqual({ user, token: 'token' });
    expect(fetch).toHaveBeenCalledWith('/auth/login', expect.objectContaining({ method: 'POST', body: JSON.stringify({ email: 'student@example.com', password: 'password' }) }));
  });
  it('handles registration conflict and unauthorized session recovery', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'CONFLICT', message: 'Recurso já existe.' } }), { status: 409 })).mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED' } }), { status: 401 })));
    await expect(register('Student', 'student@example.com', 'password')).rejects.toMatchObject({ status: 409 });
    const onUnauthorized = vi.fn(); await expect(getCurrentUser('expired', onUnauthorized)).rejects.toBeInstanceOf(ApiError); expect(onUnauthorized).toHaveBeenCalledOnce();
  });
  it('converts network failures into controlled errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(login('student@example.com', 'password')).rejects.toMatchObject({ status: 0, message: 'Não foi possível conectar à API.' });
  });
});