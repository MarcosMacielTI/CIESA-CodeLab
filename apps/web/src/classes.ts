import { useQuery } from '@tanstack/react-query';

import { apiRequest, type ApiError } from './api';
import { useAuth } from './auth';

export type ClassRecord = {
  id: string;
  name: string;
  code: string;
  semester: string;
  status: 'ACTIVE' | 'INACTIVE';
  courseId: string;
  teacherId: string;
  createdAt: string;
  updatedAt: string;
  course: {
    id: string;
    name: string;
    code: string;
  };
  teacher: {
    id: string;
    name: string;
    email: string;
    role: 'STUDENT' | 'TEACHER' | 'ADMIN';
    createdAt: string;
    updatedAt: string;
  };
};

export const classesQueryKey = ['classes'] as const;

export function fetchClasses(token: string, onUnauthorized: () => void): Promise<ClassRecord[]> {
  return apiRequest<ClassRecord[]>('/classes', { token, onUnauthorized });
}

export const classQueryKey = (classId: string) => ['class', classId] as const;

export function fetchClass(classId: string, token: string, onUnauthorized: () => void): Promise<ClassRecord> {
  return apiRequest<ClassRecord>(`/classes/${encodeURIComponent(classId)}`, { token, onUnauthorized });
}

export function useClassesQuery() {
  const { token, logout } = useAuth();

  return useQuery<ClassRecord[], ApiError>({
    queryKey: classesQueryKey,
    queryFn: () => fetchClasses(token as string, logout),
    enabled: Boolean(token),
    retry: false
  });
}

export function useClassQuery(classId: string | undefined) {
  const { token, logout } = useAuth();

  return useQuery<ClassRecord, ApiError>({
    queryKey: classId ? classQueryKey(classId) : ['class'],
    queryFn: () => fetchClass(classId as string, token as string, logout),
    enabled: Boolean(token && classId),
    retry: false
  });
}