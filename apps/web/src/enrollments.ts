import { useQuery } from '@tanstack/react-query';

import { apiRequest, type ApiError } from './api';
import { useAuth } from './auth';

export type EnrollmentUser = {
  id: string;
  name: string;
  email: string;
  role: 'STUDENT' | 'TEACHER' | 'ADMIN';
  createdAt: string;
  updatedAt: string;
};

export type EnrollmentClass = {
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
  teacher: EnrollmentUser;
};

export type Enrollment = {
  id: string;
  classId: string;
  studentId: string;
  status: 'ACTIVE' | 'INACTIVE';
  enrolledAt: string;
  updatedAt: string;
  class: EnrollmentClass;
  student: EnrollmentUser;
};

export const enrollmentsQueryKey = ['enrollments'] as const;

export function fetchEnrollments(token: string, onUnauthorized: () => void): Promise<Enrollment[]> {
  return apiRequest<Enrollment[]>('/enrollments', { token, onUnauthorized });
}

export function useEnrollmentsQuery() {
  const { token, logout } = useAuth();

  return useQuery<Enrollment[], ApiError>({
    queryKey: enrollmentsQueryKey,
    queryFn: () => fetchEnrollments(token as string, logout),
    enabled: Boolean(token),
    retry: false
  });
}