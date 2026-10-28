import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ExecutionJob, ExecutionQueue, ExecutionQueueMessage } from '@ciesa/shared';

import app from '../../app.js';
import { prisma } from '../../lib/prisma.js';
import { publishExecutionDispatch } from '../execution/dispatcher.js';

const password = 'valid-password-123';
const emails = {
  admin: `submission-admin-${randomUUID()}@example.com`,
  teacher: `submission-teacher-${randomUUID()}@example.com`,
  outsiderTeacher: `submission-outsider-teacher-${randomUUID()}@example.com`,
  student: `submission-student-${randomUUID()}@example.com`,
  otherStudent: `submission-other-student-${randomUUID()}@example.com`,
  outsiderStudent: `submission-outsider-student-${randomUUID()}@example.com`
};

const tokens = { admin: '', teacher: '', outsiderTeacher: '', student: '', otherStudent: '', outsiderStudent: '' };
let exerciseId = '';
let studentId = '';
let otherStudentId = '';
let courseId = '';
let otherCourseId = '';
let ownSubmissionId = '';
let otherSubmissionId = '';

async function register(email: string, name: string) {
  const response = await request(app).post('/auth/register').send({ name, email, password });
  return response.body.token as string;
}

class FakeExecutionQueue implements ExecutionQueue {
  readonly jobs: ExecutionJob[] = [];
  failEnqueue = false;

  async enqueue(job: ExecutionJob): Promise<void> {
    if (this.failEnqueue) throw new Error('redis unavailable');
    this.jobs.push(job);
  }

  async consume(): Promise<ExecutionQueueMessage | null> { return null; }
  acknowledge(): void { }
  async retry(): Promise<void> { }
  async disconnect(): Promise<void> { }
}

class BlockingExecutionQueue extends FakeExecutionQueue {
  readonly enqueueStarted: Promise<void>;
  private resolveEnqueueStarted!: () => void;
  private readonly enqueueReleased: Promise<void>;
  private releaseEnqueue!: () => void;

  constructor() {
    super();
    this.enqueueStarted = new Promise<void>((resolve) => { this.resolveEnqueueStarted = resolve; });
    this.enqueueReleased = new Promise<void>((resolve) => { this.releaseEnqueue = resolve; });
  }

  override async enqueue(job: ExecutionJob): Promise<void> {
    this.resolveEnqueueStarted();
    await this.enqueueReleased;
    await super.enqueue(job);
  }

  release(): void {
    this.releaseEnqueue();
  }
}

describe('submissions API', () => {
  beforeAll(async () => {
    tokens.admin = await register(emails.admin, 'Submission Admin');
    tokens.teacher = await register(emails.teacher, 'Submission Teacher');
    tokens.outsiderTeacher = await register(emails.outsiderTeacher, 'Outsider Teacher');
    tokens.student = await register(emails.student, 'Submission Student');
    tokens.otherStudent = await register(emails.otherStudent, 'Other Student');
    tokens.outsiderStudent = await register(emails.outsiderStudent, 'Outsider Student');

    const users = await prisma.user.findMany({
      where: { email: { in: Object.values(emails) } },
      select: { id: true, email: true }
    });
    const idOf = (email: string) => users.find((user) => user.email === email)?.id;
    const requiredId = (email: string) => {
      const id = idOf(email);
      if (!id) throw new Error(`Missing test user ${email}`);
      return id;
    };

    studentId = requiredId(emails.student);
    otherStudentId = requiredId(emails.otherStudent);
    await prisma.user.update({ where: { id: requiredId(emails.admin) }, data: { role: 'ADMIN' } });
    await prisma.user.update({ where: { id: requiredId(emails.teacher) }, data: { role: 'TEACHER' } });
    await prisma.user.update({ where: { id: requiredId(emails.outsiderTeacher) }, data: { role: 'TEACHER' } });

    const course = await prisma.course.create({ data: { name: 'Submission Course', code: `SUB-${randomUUID()}` } });
    const otherCourse = await prisma.course.create({ data: { name: 'Other Course', code: `SUB-OTHER-${randomUUID()}` } });
    courseId = course.id;
    otherCourseId = otherCourse.id;

    const classRecord = await prisma.class.create({
      data: {
        name: 'Submission Class',
        code: `SUB-CLASS-${randomUUID()}`,
        semester: '2026.2',
        courseId: course.id,
        teacherId: requiredId(emails.teacher)
      }
    });
    await prisma.class.create({
      data: {
        name: 'Other Class',
        code: `SUB-OTHER-CLASS-${randomUUID()}`,
        semester: '2026.2',
        courseId: otherCourse.id,
        teacherId: requiredId(emails.outsiderTeacher)
      }
    });

    await prisma.enrollment.createMany({
      data: [
        { classId: classRecord.id, studentId },
        { classId: classRecord.id, studentId: otherStudentId }
      ]
    });

    const exercise = await prisma.exercise.create({
      data: { courseId: course.id, title: 'Submission Exercise', statement: 'Write code', difficulty: 'EASY' }
    });
    exerciseId = exercise.id;
  }, 30_000);

  afterAll(async () => {
    await prisma.submission.deleteMany({ where: { exerciseId } });
    await prisma.enrollment.deleteMany({ where: { studentId: { in: [studentId, otherStudentId] } } });
    await prisma.class.deleteMany({ where: { courseId: { in: [courseId, otherCourseId] } } });
    await prisma.course.deleteMany({ where: { id: { in: [courseId, otherCourseId] } } });
    await prisma.user.deleteMany({ where: { email: { in: Object.values(emails) } } });
    await prisma.$disconnect();
  });

  it('requires authentication for create and read', async () => {
    const createResponse = await request(app).post(`/exercises/${exerciseId}/submissions`).send({ sourceCode: 'x', language: 'PYTHON' });
    const listResponse = await request(app).get(`/exercises/${exerciseId}/submissions`);

    expect(createResponse.status).toBe(401);
    expect(listResponse.status).toBe(401);
  });

  it('rejects ADMIN and TEACHER creation, and validates input', async () => {
    const adminResponse = await request(app).post(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.admin}`).send({ sourceCode: 'x', language: 'PYTHON' });
    const teacherResponse = await request(app).post(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.teacher}`).send({ sourceCode: 'x', language: 'PYTHON' });
    const emptyResponse = await request(app).post(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.student}`).send({ sourceCode: '', language: 'PYTHON' });
    const languageResponse = await request(app).post(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.student}`).send({ sourceCode: 'x', language: 'RUST' });

    expect(adminResponse.status).toBe(403);
    expect(teacherResponse.status).toBe(403);
    expect(emptyResponse.status).toBe(400);
    expect(languageResponse.status).toBe(400);
  });

  it('allows only an enrolled student to create multiple submissions', async () => {
    const first = await request(app).post(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.student}`).send({ sourceCode: 'print(1)', language: 'PYTHON' });
    const second = await request(app).post(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.student}`).send({ sourceCode: 'print(2)', language: 'PYTHON' });
    const outsider = await request(app).post(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.outsiderStudent}`).send({ sourceCode: 'print(3)', language: 'PYTHON' });

    ownSubmissionId = first.body.id;
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(outsider.status).toBe(403);
    expect(first.body.studentId).toBe(studentId);
    expect(first.body).not.toHaveProperty('verdict');
    expect(first.body).not.toHaveProperty('stdout');
  });

  it('creates sequential attempts with CREATED defaults and no source code', async () => {
    const firstAttempt = await request(app)
      .post(`/submissions/${ownSubmissionId}/attempts`)
      .set('Authorization', `Bearer ${tokens.student}`);
    const secondAttempt = await request(app)
      .post(`/submissions/${ownSubmissionId}/attempts`)
      .set('Authorization', `Bearer ${tokens.student}`);
    const attempts = await prisma.attempt.findMany({
      where: { submissionId: ownSubmissionId },
      orderBy: { attemptNumber: 'asc' }
    });

    expect(firstAttempt.status).toBe(201);
    expect(secondAttempt.status).toBe(201);
    expect(attempts.map((attempt) => attempt.attemptNumber)).toEqual([1, 2]);
    expect(attempts.every((attempt) => attempt.status === 'CREATED')).toBe(true);
    expect(attempts.every((attempt) => attempt.retryCount === 0)).toBe(true);
    expect(attempts.every((attempt) => attempt.verdict === null)).toBe(true);
    expect(attempts.every((attempt) => attempt.stdout === null && attempt.stderr === null)).toBe(true);
    expect(attempts.every((attempt) => attempt.startedAt === null && attempt.finishedAt === null)).toBe(true);
    expect(firstAttempt.body).not.toHaveProperty('sourceCode');

    const dispatches = await prisma.executionDispatch.findMany({
      where: { attempt: { submissionId: ownSubmissionId } },
      select: { attemptId: true, status: true }
    });
    expect(dispatches).toHaveLength(2);
    expect(dispatches.every((dispatch) => dispatch.status === 'PENDING')).toBe(true);
  });

  it('creates a third attempt and rejects unauthorized submission ownership', async () => {
    const thirdAttempt = await request(app)
      .post(`/submissions/${ownSubmissionId}/attempts`)
      .set('Authorization', `Bearer ${tokens.student}`);
    const unauthorized = await request(app)
      .post(`/submissions/${ownSubmissionId}/attempts`)
      .set('Authorization', `Bearer ${tokens.otherStudent}`);
    const missing = await request(app)
      .post('/submissions/missing-submission/attempts')
      .set('Authorization', `Bearer ${tokens.student}`);

    expect(thirdAttempt.status).toBe(201);
    expect(thirdAttempt.body.attemptNumber).toBe(3);
    expect(unauthorized.status).toBe(403);
    expect(missing.status).toBe(404);
  });

  it('assigns distinct attempt numbers for concurrent requests', async () => {
    const responses = await Promise.all([
      request(app).post(`/submissions/${ownSubmissionId}/attempts`).set('Authorization', `Bearer ${tokens.student}`),
      request(app).post(`/submissions/${ownSubmissionId}/attempts`).set('Authorization', `Bearer ${tokens.student}`)
    ]);
    const attempts = await prisma.attempt.findMany({
      where: { submissionId: ownSubmissionId },
      orderBy: { attemptNumber: 'asc' },
      select: { attemptNumber: true }
    });

    expect(responses.every((response) => response.status === 201)).toBe(true);
    expect(attempts.map((attempt) => attempt.attemptNumber)).toEqual([1, 2, 3, 4, 5]);
  });

  it('publishes a pending dispatch and queues the attempt only after confirmation', async () => {
    const dispatch = await prisma.executionDispatch.findFirstOrThrow({
      where: { attempt: { submissionId: ownSubmissionId }, status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, attemptId: true }
    });
    const queue = new FakeExecutionQueue();

    const result = await publishExecutionDispatch(dispatch.id, queue);
    const storedDispatch = await prisma.executionDispatch.findUniqueOrThrow({ where: { id: dispatch.id } });
    const storedAttempt = await prisma.attempt.findUniqueOrThrow({ where: { id: dispatch.attemptId } });

    expect(result.job).toEqual({
      contractVersion: '1.0',
      submissionId: ownSubmissionId,
      attemptId: dispatch.attemptId,
      language: 'PYTHON'
    });
    expect(queue.jobs).toEqual([result.job]);
    expect(storedDispatch.status).toBe('PUBLISHED');
    expect(storedDispatch.publishedAt).not.toBeNull();
    expect(storedAttempt.status).toBe('QUEUED');
    expect(result.job).not.toHaveProperty('sourceCode');
    expect(result.job).not.toHaveProperty('commands');
  });

  it('marks the same dispatch failed on queue error and reuses it on retry', async () => {
    const dispatch = await prisma.executionDispatch.findFirstOrThrow({
      where: { attempt: { submissionId: ownSubmissionId }, status: 'PENDING' },
      select: { id: true, attemptId: true }
    });
    const failingQueue = new FakeExecutionQueue();
    failingQueue.failEnqueue = true;

    await expect(publishExecutionDispatch(dispatch.id, failingQueue)).rejects.toThrow('redis unavailable');
    const failed = await prisma.executionDispatch.findUniqueOrThrow({ where: { id: dispatch.id } });
    expect(failed.status).toBe('FAILED');
    expect(failed.retryCount).toBe(1);
    expect(failed.publishedAt).toBeNull();

    const retryQueue = new FakeExecutionQueue();
    await publishExecutionDispatch(dispatch.id, retryQueue);
    const published = await prisma.executionDispatch.findUniqueOrThrow({ where: { id: dispatch.id } });
    const attempts = await prisma.attempt.findMany({ where: { submissionId: ownSubmissionId } });
    expect(published.status).toBe('PUBLISHED');
    expect(retryQueue.jobs).toHaveLength(1);
    expect(attempts).toHaveLength(5);
    expect(attempts.filter((attempt) => attempt.id === dispatch.attemptId)).toHaveLength(1);
  });

  it('allows only one concurrent dispatcher to claim a pending dispatch', async () => {
    const dispatch = await prisma.executionDispatch.findFirstOrThrow({
      where: { attempt: { submissionId: ownSubmissionId }, status: 'PENDING' },
      select: { id: true }
    });
    const queue = new BlockingExecutionQueue();
    const first = publishExecutionDispatch(dispatch.id, queue);
    await queue.enqueueStarted;

    await expect(publishExecutionDispatch(dispatch.id, new FakeExecutionQueue())).rejects.toThrow('already claimed');
    queue.release();
    await expect(first).resolves.toBeDefined();
    expect(queue.jobs).toHaveLength(1);
  });

  it('allows only one concurrent retry to claim a failed dispatch', async () => {
    const dispatch = await prisma.executionDispatch.findFirstOrThrow({
      where: { attempt: { submissionId: ownSubmissionId }, status: 'PENDING' },
      select: { id: true }
    });
    const failingQueue = new FakeExecutionQueue();
    failingQueue.failEnqueue = true;
    await expect(publishExecutionDispatch(dispatch.id, failingQueue)).rejects.toThrow('redis unavailable');

    const queue = new BlockingExecutionQueue();
    const first = publishExecutionDispatch(dispatch.id, queue);
    await queue.enqueueStarted;
    await expect(publishExecutionDispatch(dispatch.id, new FakeExecutionQueue())).rejects.toThrow('already claimed');
    queue.release();
    await expect(first).resolves.toBeDefined();
    expect(queue.jobs).toHaveLength(1);
  });

  it('returns 404 for an unknown exercise', async () => {
    const response = await request(app).post('/exercises/missing-exercise/submissions').set('Authorization', `Bearer ${tokens.student}`).send({ sourceCode: 'x', language: 'JAVA' });
    expect(response.status).toBe(404);
  });

  it('restricts student history to the authenticated student', async () => {
    const otherSubmission = await prisma.submission.create({ data: { exerciseId, studentId: otherStudentId, sourceCode: 'other', language: 'JAVA' } });
    otherSubmissionId = otherSubmission.id;

    const list = await request(app).get(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.student}`);
    const own = await request(app).get(`/submissions/${ownSubmissionId}`).set('Authorization', `Bearer ${tokens.student}`);
    const other = await request(app).get(`/submissions/${otherSubmissionId}`).set('Authorization', `Bearer ${tokens.student}`);

    expect(list.status).toBe(200);
    expect(list.body.every((submission: { studentId: string }) => submission.studentId === studentId)).toBe(true);
    expect(own.status).toBe(200);
    expect(other.status).toBe(403);
  });

  it('allows teachers of the course and ADMIN to read submissions only within their access', async () => {
    const teacherList = await request(app).get(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.teacher}`);
    const outsiderList = await request(app).get(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.outsiderTeacher}`);
    const adminList = await request(app).get(`/exercises/${exerciseId}/submissions`).set('Authorization', `Bearer ${tokens.admin}`);
    const teacherGet = await request(app).get(`/submissions/${otherSubmissionId}`).set('Authorization', `Bearer ${tokens.teacher}`);
    const missing = await request(app).get('/submissions/missing-submission').set('Authorization', `Bearer ${tokens.admin}`);

    expect(teacherList.status).toBe(200);
    expect(outsiderList.status).toBe(403);
    expect(adminList.status).toBe(200);
    expect(teacherGet.status).toBe(200);
    expect(missing.status).toBe(404);
  });

  it('denies an inactive student access to protected submissions', async () => {
    const classRecord = await prisma.class.findFirst({ where: { courseId } });

    if (!classRecord) {
      throw new Error('Submission authorization fixtures are missing');
    }

    await prisma.enrollment.updateMany({
      where: { classId: classRecord.id, studentId },
      data: { status: 'INACTIVE' }
    });

    const createResponse = await request(app)
      .post(`/exercises/${exerciseId}/submissions`)
      .set('Authorization', `Bearer ${tokens.student}`)
      .send({ sourceCode: 'print(4)', language: 'PYTHON' });
    const listResponse = await request(app)
      .get(`/exercises/${exerciseId}/submissions`)
      .set('Authorization', `Bearer ${tokens.student}`);
    const getResponse = await request(app)
      .get(`/submissions/${ownSubmissionId}`)
      .set('Authorization', `Bearer ${tokens.student}`);

    expect(createResponse.status).toBe(403);
    expect(listResponse.status).toBe(403);
    expect(getResponse.status).toBe(403);
  });
});
