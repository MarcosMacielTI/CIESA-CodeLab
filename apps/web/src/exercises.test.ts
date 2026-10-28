import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createExercise, deleteExercise, exerciseQueryKey, exercisesQueryKey, fetchExercise, fetchExercises, updateExercise } from './exercises';

const exercise = {
  id: 'exercise-1',
  courseId: 'course-1',
  title: 'Two sum',
  statement: 'Solve it.',
  inputDescription: 'Input',
  outputDescription: 'Output',
  constraints: 'Constraints',
  difficulty: 'EASY' as const,
  createdAt: '',
  updatedAt: ''
};

describe('exercises API integration', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('uses stable query keys', () => {
    expect(exercisesQueryKey('course-1')).toEqual(['exercises', 'course-1']);
    expect(exerciseQueryKey('exercise-1')).toEqual(['exercise', 'exercise-1']);
  });

  it('lists exercises for a course with the bearer token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify([exercise]), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchExercises('course-1', 'token-1', vi.fn())).resolves.toEqual([exercise]);
    expect(fetchMock).toHaveBeenCalledWith('/courses/course-1/exercises', expect.objectContaining({ headers: expect.any(Headers) }));
    expect(fetchMock.mock.calls[0]?.[1]?.headers).toEqual(expect.objectContaining({ Authorization: 'Bearer token-1' }));
  });

  it('gets, creates, updates and deletes an exercise with the real contracts', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(exercise), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(exercise), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(exercise), { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(fetchExercise('exercise-1', 'token-1', vi.fn())).resolves.toEqual(exercise);
    await expect(createExercise({ courseId: 'course-1', title: 'Two sum', statement: 'Solve it.' }, 'token-1', vi.fn())).resolves.toEqual(exercise);
    await expect(updateExercise('exercise-1', { title: 'Updated', statement: 'Updated statement' }, 'token-1', vi.fn())).resolves.toEqual(exercise);
    await expect(deleteExercise('exercise-1', 'token-1', vi.fn())).resolves.toBeUndefined();
    expect(fetchMock.mock.calls.map(([path, init]) => [path, init?.method])).toEqual([
      ['/exercises/exercise-1', undefined],
      ['/exercises', 'POST'],
      ['/exercises/exercise-1', 'PATCH'],
      ['/exercises/exercise-1', 'DELETE']
    ]);
  });

  it.each([401, 403, 404, 500])('preserves API error status %s', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { code: 'API_ERROR' } }), { status })));
    await expect(fetchExercise('exercise-1', 'token-1', vi.fn())).rejects.toMatchObject({ status });
  });
});