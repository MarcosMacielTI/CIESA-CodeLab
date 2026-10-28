import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError } from './api';
import { coursesQueryKey, fetchCourses } from './courses';

describe('courses API integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the stable courses query key', () => {
    expect(coursesQueryKey).toEqual(['courses']);
  });

  it('calls GET /courses with the authenticated bearer token and preserves courses', async () => {
    const courses = [{ id: 'course-1', name: 'Algorithms', code: 'ALG', status: 'ACTIVE' as const, createdAt: '', updatedAt: '' }];
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(courses), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchCourses('token-1', vi.fn())).resolves.toEqual(courses);
    expect(fetchMock).toHaveBeenCalledWith('/courses', expect.objectContaining({ headers: expect.any(Headers) }));
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer token-1' }));
  });

  it('preserves empty results and handles unauthorized and forbidden responses', async () => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('[]', { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED' } }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'FORBIDDEN' } }), { status: 403 })));

    await expect(fetchCourses('token-1', onUnauthorized)).resolves.toEqual([]);
    await expect(fetchCourses('token-1', onUnauthorized)).rejects.toMatchObject({ status: 401 });
    await expect(fetchCourses('token-1', onUnauthorized)).rejects.toMatchObject({ status: 403 });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('preserves an API error status for access handling', () => {
    const forbidden = new ApiError(403, { error: { code: 'FORBIDDEN' } });
    const unauthorized = new ApiError(401, { error: { code: 'UNAUTHENTICATED' } });

    expect(forbidden.status).toBe(403);
    expect(unauthorized.status).toBe(401);
  });
});