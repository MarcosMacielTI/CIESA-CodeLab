import { beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchClasses, classesQueryKey } from './classes';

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

describe('classes API integration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('uses the stable classes query key', () => {
    expect(classesQueryKey).toEqual(['classes']);
  });

  it('calls GET /classes with the authenticated bearer token and preserves class data', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([classRecord]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchClasses('token-1', vi.fn())).resolves.toEqual([classRecord]);
    expect(fetchMock).toHaveBeenCalledWith('/classes', expect.objectContaining({ headers: expect.any(Headers) }));
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer token-1' }));
  });

  it('preserves empty results and handles unauthorized and forbidden responses', async () => {
    const onUnauthorized = vi.fn();
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(new Response('[]', { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'UNAUTHENTICATED' } }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'FORBIDDEN' } }), { status: 403 })));

    await expect(fetchClasses('token-1', onUnauthorized)).resolves.toEqual([]);
    await expect(fetchClasses('token-1', onUnauthorized)).rejects.toMatchObject({ status: 401 });
    await expect(fetchClasses('token-1', onUnauthorized)).rejects.toMatchObject({ status: 403 });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('preserves general API errors for retry handling', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'INTERNAL_ERROR' } }), { status: 500 })));

    await expect(fetchClasses('token-1', vi.fn())).rejects.toMatchObject({ status: 500 });
  });
});