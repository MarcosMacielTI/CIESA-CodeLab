import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiRequest, type ApiError } from './api';
import { useAuth } from './auth';

export type Exercise = {
  id: string;
  courseId: string;
  title: string;
  statement: string;
  inputDescription?: string | null;
  outputDescription?: string | null;
  constraints?: string | null;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  createdAt: string;
  updatedAt: string;
};

export type ExerciseInput = {
  courseId: string;
  title: string;
  statement: string;
  inputDescription?: string;
  outputDescription?: string;
  constraints?: string;
  difficulty?: Exercise['difficulty'];
};

export type ExerciseUpdateInput = Omit<ExerciseInput, 'courseId'>;

export const exercisesQueryKey = (courseId: string) => ['exercises', courseId] as const;
export const exerciseQueryKey = (exerciseId: string) => ['exercise', exerciseId] as const;

export function fetchExercises(courseId: string, token: string, onUnauthorized: () => void): Promise<Exercise[]> {
  return apiRequest<Exercise[]>(`/courses/${encodeURIComponent(courseId)}/exercises`, { token, onUnauthorized });
}

export function fetchExercise(exerciseId: string, token: string, onUnauthorized: () => void): Promise<Exercise> {
  return apiRequest<Exercise>(`/exercises/${encodeURIComponent(exerciseId)}`, { token, onUnauthorized });
}

export function createExercise(input: ExerciseInput, token: string, onUnauthorized: () => void): Promise<Exercise> {
  return apiRequest<Exercise>('/exercises', { method: 'POST', token, onUnauthorized, body: input });
}

export function updateExercise(exerciseId: string, input: ExerciseUpdateInput, token: string, onUnauthorized: () => void): Promise<Exercise> {
  return apiRequest<Exercise>(`/exercises/${encodeURIComponent(exerciseId)}`, { method: 'PATCH', token, onUnauthorized, body: input });
}

export async function deleteExercise(exerciseId: string, token: string, onUnauthorized: () => void): Promise<void> {
  await apiRequest<unknown>(`/exercises/${encodeURIComponent(exerciseId)}`, { method: 'DELETE', token, onUnauthorized });
}

export function useExercisesQuery(courseId: string | undefined) {
  const { token, logout } = useAuth();

  return useQuery<Exercise[], ApiError>({
    queryKey: courseId ? exercisesQueryKey(courseId) : ['exercises'],
    queryFn: () => fetchExercises(courseId as string, token as string, logout),
    enabled: Boolean(token && courseId),
    retry: false
  });
}

export function useExerciseQuery(exerciseId: string | undefined) {
  const { token, logout } = useAuth();

  return useQuery<Exercise, ApiError>({
    queryKey: exerciseId ? exerciseQueryKey(exerciseId) : ['exercise'],
    queryFn: () => fetchExercise(exerciseId as string, token as string, logout),
    enabled: Boolean(token && exerciseId),
    retry: false
  });
}

export function useCreateExerciseMutation() {
  const { token, logout } = useAuth();
  const queryClient = useQueryClient();

  return useMutation<Exercise, ApiError, ExerciseInput>({
    mutationFn: (input) => createExercise(input, token as string, logout),
    onSuccess: (exercise) => {
      void queryClient.invalidateQueries({ queryKey: exercisesQueryKey(exercise.courseId) });
    }
  });
}

export function useUpdateExerciseMutation(exerciseId: string) {
  const { token, logout } = useAuth();
  const queryClient = useQueryClient();

  return useMutation<Exercise, ApiError, ExerciseUpdateInput>({
    mutationFn: (input) => updateExercise(exerciseId, input, token as string, logout),
    onSuccess: (exercise) => {
      queryClient.setQueryData(exerciseQueryKey(exercise.id), exercise);
      void queryClient.invalidateQueries({ queryKey: exercisesQueryKey(exercise.courseId) });
    }
  });
}

export function useDeleteExerciseMutation() {
  const { token, logout } = useAuth();
  const queryClient = useQueryClient();

  return useMutation<void, ApiError, { exerciseId: string; courseId: string }>({
    mutationFn: ({ exerciseId }) => deleteExercise(exerciseId, token as string, logout),
    onSuccess: (_result, variables) => {
      queryClient.removeQueries({ queryKey: exerciseQueryKey(variables.exerciseId) });
      void queryClient.invalidateQueries({ queryKey: exercisesQueryKey(variables.courseId) });
    }
  });
}