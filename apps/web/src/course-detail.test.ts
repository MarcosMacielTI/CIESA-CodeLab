import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchCourse, courseQueryKey } from './courses';

const course = {
  id: 'course-1',
  name: 'Algorithms',
  code: 'ALG',
  description: 'Algorithms and data structures.',
  status: 'ACTIVE' as const,
  createdAt: '',
  updatedAt: ''
};

describe('course detail API integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('uses a stable query key for the course detail', () => {
    expect(courseQueryKey('course-1')).toEqual(['course', 'course-1']);
  });

  it('calls GET /courses/:id with the authenticated bearer token and preserves the course', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(course), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchCourse('course-1', 'token-1', vi.fn())).resolves.toEqual(course);
    expect(fetchMock).toHaveBeenCalledWith('/courses/course-1', expect.objectContaining({ headers: expect.any(Headers) }));
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer token-1' }));
  });

  it.each([401, 403, 404, 500])('preserves API error status %s for detail handling', async (status) => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'API_ERROR' } }), { status })));

    await expect(fetchCourse('course-1', 'token-1', onUnauthorized)).rejects.toMatchObject({ status });
    if (status === 401) expect(onUnauthorized).toHaveBeenCalledOnce();
    else expect(onUnauthorized).not.toHaveBeenCalled();
  });
});