import { useQuery } from '@tanstack/react-query';

import { apiRequest, type ApiError } from './api';
import { useAuth } from './auth';

export type Course = {
  id: string;
  name: string;
  code: string;
  description?: string;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
};

export const coursesQueryKey = ['courses'] as const;

export function fetchCourses(token: string, onUnauthorized: () => void): Promise<Course[]> {
  return apiRequest<Course[]>('/courses', { token, onUnauthorized });
}

export const courseQueryKey = (courseId: string) => ['course', courseId] as const;

export function fetchCourse(courseId: string, token: string, onUnauthorized: () => void): Promise<Course> {
  return apiRequest<Course>(`/courses/${encodeURIComponent(courseId)}`, { token, onUnauthorized });
}

export function useCoursesQuery() {
  const { token, logout } = useAuth();

  return useQuery<Course[], ApiError>({
    queryKey: coursesQueryKey,
    queryFn: () => fetchCourses(token as string, logout),
    enabled: Boolean(token),
    retry: false
  });
}

export function useCourseQuery(courseId: string | undefined) {
  const { token, logout } = useAuth();

  return useQuery<Course, ApiError>({
    queryKey: courseId ? courseQueryKey(courseId) : ['course'],
    queryFn: () => fetchCourse(courseId as string, token as string, logout),
    enabled: Boolean(token && courseId),
    retry: false
  });
}