import { beforeEach, describe, expect, it, vi } from 'vitest';

import { classQueryKey, fetchClass } from './classes';

const classRecord = {
  id: 'class-1',
  name: 'Algorithms A',
  code: 'ALG-A',
  semester: '2026.2',
  status: 'ACTIVE' as const,
  courseId: 'course-1',
  teacherId: 'teacher-1',
  createdAt: '',
  updatedAt: '',
  course: { id: 'course-1', name: 'Computer Science', code: 'CS' },
  teacher: {
    id: 'teacher-1',
    name: 'Teacher',
    email: 'teacher@example.com',
    role: 'TEACHER' as const,
    createdAt: '',
    updatedAt: ''
  }
};

describe('class detail API integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('uses a stable query key for the class detail', () => {
    expect(classQueryKey('class-1')).toEqual(['class', 'class-1']);
  });

  it('calls GET /classes/:id with the authenticated bearer token and preserves the class', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(classRecord), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchClass('class-1', 'token-1', vi.fn())).resolves.toEqual(classRecord);
    expect(fetchMock).toHaveBeenCalledWith('/classes/class-1', expect.objectContaining({ headers: expect.any(Headers) }));
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer token-1' }));
  });

  it.each([401, 403, 404, 500])('preserves API error status %s for detail handling', async (status) => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'API_ERROR' } }), { status })));

    await expect(fetchClass('class-1', 'token-1', onUnauthorized)).rejects.toMatchObject({ status });
    if (status === 401) expect(onUnauthorized).toHaveBeenCalledOnce();
    else expect(onUnauthorized).not.toHaveBeenCalled();
  });
});