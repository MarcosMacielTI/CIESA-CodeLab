import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from './api';
import { useAuth } from './auth';
import { useClassQuery, useClassesQuery } from './classes';
import { useCourseQuery, useCoursesQuery } from './courses';
import { useEnrollmentsQuery } from './enrollments';
import { useCreateExerciseMutation, useDeleteExerciseMutation, useExerciseQuery, useExercisesQuery, useUpdateExerciseMutation, type Exercise, type ExerciseInput, type ExerciseUpdateInput } from './exercises';
import { CodeEditor } from './CodeEditor';

function AuthLayout({ children }: { children: ReactNode }) {
  return <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-50">{children}</main>;
}

function AuthError({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof ApiError && error.status === 401
    ? 'E-mail ou senha inválidos.'
    : error instanceof ApiError && error.status === 409
      ? 'Este e-mail já está cadastrado.'
      : error instanceof ApiError && error.status === 400
        ? 'Confira os dados informados.'
        : error instanceof Error ? error.message : 'Não foi possível concluir a operação.';
  return <p role="alert" className="rounded-md border border-rose-400/40 bg-rose-950/40 p-3 text-sm text-rose-200">{message}</p>;
}

function LoginPage() {
  const navigate = useNavigate();
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (user) return <Navigate to="/app" replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;
    setError(null);
    setIsSubmitting(true);
    try {
      await login(email, password);
      navigate('/app', { replace: true });
    } catch (cause) {
      setError(cause);
    } finally {
      setIsSubmitting(false);
    }
  }

  return <AuthLayout><form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
    <div><p className="text-sm uppercase tracking-[0.2em] text-cyan-400">CIESA CodeLab</p><h1 className="mt-2 text-3xl font-bold">Entrar</h1></div>
    <AuthError error={error} />
    <label className="block text-sm">E-mail<input aria-label="E-mail" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label>
    <label className="block text-sm">Senha<input aria-label="Senha" type="password" required value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label>
    <button disabled={isSubmitting} className="w-full rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950 disabled:cursor-wait disabled:opacity-60">{isSubmitting ? 'Entrando...' : 'Entrar'}</button>
    <p className="text-sm text-slate-300">Ainda não tem conta? <Link className="text-cyan-300" to="/register">Cadastre-se</Link></p>
  </form></AuthLayout>;
}

function RegisterPage() {
  const navigate = useNavigate();
  const { user, register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  if (user) return <Navigate to="/app" replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isSubmitting) return;
    setError(null);
    if (!name.trim() || password.length < 8 || password.length > 128 || !/^\S+@\S+\.\S+$/.test(email)) {
      setError(new Error('Preencha nome, e-mail válido e senha entre 8 e 128 caracteres.'));
      return;
    }
    setIsSubmitting(true);
    try { await register(name, email, password); navigate('/app', { replace: true }); }
    catch (cause) { setError(cause); }
    finally { setIsSubmitting(false); }
  }

  return <AuthLayout><form onSubmit={submit} className="w-full max-w-md space-y-5 rounded-2xl border border-slate-800 bg-slate-900 p-8 shadow-2xl">
    <div><p className="text-sm uppercase tracking-[0.2em] text-cyan-400">CIESA CodeLab</p><h1 className="mt-2 text-3xl font-bold">Criar conta</h1></div>
    <AuthError error={error} />
    <label className="block text-sm">Nome<input aria-label="Nome" type="text" required value={name} onChange={(event) => setName(event.target.value)} className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label>
    <label className="block text-sm">E-mail<input aria-label="E-mail" type="email" required value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label>
    <label className="block text-sm">Senha<input aria-label="Senha" type="password" minLength={8} maxLength={128} required value={password} onChange={(event) => setPassword(event.target.value)} className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label>
    <button disabled={isSubmitting} className="w-full rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950 disabled:cursor-wait disabled:opacity-60">{isSubmitting ? 'Criando conta...' : 'Cadastrar'}</button>
    <p className="text-sm text-slate-300">Já tem conta? <Link className="text-cyan-300" to="/login">Entrar</Link></p>
  </form></AuthLayout>;
}

function ProtectedPage() {
  const { user, logout } = useAuth();
  return <main className="flex min-h-screen items-center justify-center bg-slate-950 px-6 text-slate-50"><section className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-8"><p className="text-sm uppercase tracking-[0.2em] text-cyan-400">Sessão ativa</p><h1 className="mt-2 text-3xl font-bold">Área autenticada</h1><p className="mt-4 text-slate-300">Olá, {user?.name}. Seu perfil é {user?.role}.</p><div className="mt-6 flex flex-wrap gap-3"><Link to="/app/courses" className="rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Ver cursos</Link><Link to="/app/classes" className="rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Ver turmas</Link><Link to="/app/enrollments" className="rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Ver matrículas</Link><button onClick={logout} className="rounded-md bg-slate-700 px-4 py-2 font-semibold hover:bg-slate-600">Sair</button></div></section></main>;
}

function CoursesPage() {
  const { data: courses, isLoading, isError, error, refetch } = useCoursesQuery();

  if (isLoading) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Cursos</h1><p className="mt-6 text-slate-300">Carregando cursos...</p></div></main>;

  if (isError) {
    const message = error.status === 403
      ? 'Você não tem acesso aos cursos disponíveis.'
      : error.status === 401
        ? 'Sua sessão expirou. Redirecionando para o login...'
        : 'Não foi possível carregar os cursos.';
    return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Cursos</h1><p role="alert" className="mt-6 rounded-md border border-rose-400/40 bg-rose-950/40 p-4 text-rose-200">{message}</p>{error.status !== 401 && <button type="button" onClick={() => void refetch()} className="mt-4 rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Tentar novamente</button>}</div></main>;
  }

  return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Cursos</h1>{courses.length === 0 ? <p className="mt-6 text-slate-300">Nenhum curso disponível.</p> : <ul className="mt-6 grid gap-4 sm:grid-cols-2" aria-label="Cursos disponíveis">{courses.map((course) => <li key={course.id} className="rounded-xl border border-slate-800 bg-slate-900 p-5"><Link to={`/app/courses/${course.id}`} className="block"><div className="flex items-start justify-between gap-4"><h2 className="text-xl font-semibold">{course.name}</h2><span className="rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-300">{course.status === 'ACTIVE' ? 'Ativo' : 'Inativo'}</span></div><p className="mt-2 text-sm text-cyan-300">{course.code}</p>{course.description && <p className="mt-4 text-slate-300">{course.description}</p>}</Link></li>)}</ul>}</div></main>;
}

function CourseDetailPage() {
  const { courseId } = useParams();
  const { data: course, isLoading, isError, error, refetch } = useCourseQuery(courseId);

  if (isLoading) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Detalhe do curso</h1><p className="mt-6 text-slate-300">Carregando curso...</p></div></main>;

  if (isError) {
    const message = error.status === 401
      ? 'Sua sessão expirou. Redirecionando para o login...'
      : error.status === 403
        ? 'Você não tem acesso a este curso.'
        : error.status === 404
          ? 'Curso não encontrado.'
          : 'Não foi possível carregar o curso.';
    return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Detalhe do curso</h1><p role="alert" className="mt-6 rounded-md border border-rose-400/40 bg-rose-950/40 p-4 text-rose-200">{message}</p>{error.status !== 401 && <button type="button" onClick={() => void refetch()} className="mt-4 rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Tentar novamente</button>}</div></main>;
  }

  return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><Link to="/app/courses" className="text-sm text-cyan-300">Voltar para cursos</Link><div className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-6"><div className="flex items-start justify-between gap-4"><h1 className="text-3xl font-bold">{course.name}</h1><span className="rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-300">{course.status === 'ACTIVE' ? 'Ativo' : 'Inativo'}</span></div><p className="mt-3 text-cyan-300">{course.code}</p>{course.description && <p className="mt-6 text-slate-300">{course.description}</p>}<Link to={`/app/courses/${course.id}/exercises`} className="mt-6 inline-block rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Ver exercícios</Link></div></div></main>;
}

function ClassesPage() {
  const { data: classes, isLoading, isError, error, refetch } = useClassesQuery();

  if (isLoading) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Turmas</h1><p className="mt-6 text-slate-300">Carregando turmas...</p></div></main>;

  if (isError) {
    const message = error.status === 403
      ? 'Você não tem acesso às turmas disponíveis.'
      : error.status === 401
        ? 'Sua sessão expirou. Redirecionando para o login...'
        : 'Não foi possível carregar as turmas.';
    return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Turmas</h1><p role="alert" className="mt-6 rounded-md border border-rose-400/40 bg-rose-950/40 p-4 text-rose-200">{message}</p>{error.status !== 401 && <button type="button" onClick={() => void refetch()} className="mt-4 rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Tentar novamente</button>}</div></main>;
  }

  return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Turmas</h1>{classes.length === 0 ? <p className="mt-6 text-slate-300">Nenhuma turma disponível.</p> : <ul className="mt-6 grid gap-4 sm:grid-cols-2" aria-label="Turmas disponíveis">{classes.map((classRecord) => <li key={classRecord.id} className="rounded-xl border border-slate-800 bg-slate-900 p-5"><Link to={`/app/classes/${classRecord.id}`} className="block"><div className="flex items-start justify-between gap-4"><h2 className="text-xl font-semibold">{classRecord.name}</h2><span className="rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-300">{classRecord.status === 'ACTIVE' ? 'Ativa' : 'Inativa'}</span></div><p className="mt-2 text-sm text-cyan-300">{classRecord.code} · {classRecord.semester}</p><p className="mt-4 text-slate-300">{classRecord.course.name} ({classRecord.course.code})</p><p className="mt-2 text-sm text-slate-400">Professor: {classRecord.teacher.name}</p></Link></li>)}</ul>}</div></main>;
}

function ClassDetailPage() {
  const { classId } = useParams();
  const { data: classRecord, isLoading, isError, error, refetch } = useClassQuery(classId);

  if (isLoading) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Detalhe da turma</h1><p className="mt-6 text-slate-300">Carregando turma...</p></div></main>;

  if (isError) {
    const message = error.status === 401
      ? 'Sua sessão expirou. Redirecionando para o login...'
      : error.status === 403
        ? 'Você não tem acesso a esta turma.'
        : error.status === 404
          ? 'Turma não encontrada.'
          : 'Não foi possível carregar a turma.';
    return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Detalhe da turma</h1><p role="alert" className="mt-6 rounded-md border border-rose-400/40 bg-rose-950/40 p-4 text-rose-200">{message}</p>{error.status !== 401 && <button type="button" onClick={() => void refetch()} className="mt-4 rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Tentar novamente</button>}</div></main>;
  }

  return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><Link to="/app/classes" className="text-sm text-cyan-300">Voltar para turmas</Link><div className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-6"><div className="flex items-start justify-between gap-4"><h1 className="text-3xl font-bold">{classRecord.name}</h1><span className="rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-300">{classRecord.status === 'ACTIVE' ? 'Ativa' : 'Inativa'}</span></div><p className="mt-3 text-cyan-300">{classRecord.code} · {classRecord.semester}</p><p className="mt-6 text-slate-300">Curso: {classRecord.course.name} ({classRecord.course.code})</p><p className="mt-2 text-sm text-slate-400">Professor: {classRecord.teacher.name}</p></div></div></main>;
}

function exerciseErrorMessage(error: ApiError) {
  return error.status === 401
    ? 'Sua sessão expirou. Redirecionando para o login...'
    : error.status === 403
      ? 'Você não tem acesso a este exercício.'
      : error.status === 404
        ? 'Exercício não encontrado.'
        : 'Não foi possível carregar o exercício.';
}

function ExerciseCard({ exercise }: { exercise: Exercise }) {
  return <li className="rounded-xl border border-slate-800 bg-slate-900 p-5"><Link to={`/app/exercises/${exercise.id}`} className="block"><div className="flex items-start justify-between gap-4"><h2 className="text-xl font-semibold">{exercise.title}</h2><span className="rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-300">{exercise.difficulty}</span></div><p className="mt-4 line-clamp-3 text-slate-300">{exercise.statement}</p></Link></li>;
}

function CourseExercisesPage() {
  const { courseId } = useParams();
  const { user } = useAuth();
  const { data: exercises, isLoading, isError, error, refetch } = useExercisesQuery(courseId);

  if (isLoading) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Exercícios</h1><p className="mt-6 text-slate-300">Carregando exercícios...</p></div></main>;

  if (isError) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Exercícios</h1><p role="alert" className="mt-6 rounded-md border border-rose-400/40 bg-rose-950/40 p-4 text-rose-200">{exerciseErrorMessage(error)}</p>{error.status !== 401 && <button type="button" onClick={() => void refetch()} className="mt-4 rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Tentar novamente</button>}</div></main>;

  return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><Link to={`/app/courses/${courseId}`} className="text-sm text-cyan-300">Voltar para curso</Link><div className="mt-4 flex items-center justify-between gap-4"><h1 className="text-3xl font-bold">Exercícios</h1>{user?.role !== 'STUDENT' && <Link to={`/app/courses/${courseId}/exercises/new`} className="rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Novo exercício</Link>}</div>{exercises.length === 0 ? <p className="mt-6 text-slate-300">Nenhum exercício disponível.</p> : <ul className="mt-6 grid gap-4 sm:grid-cols-2" aria-label="Exercícios disponíveis">{exercises.map((exercise) => <ExerciseCard key={exercise.id} exercise={exercise} />)}</ul>}</div></main>;
}

function ExerciseDetailPage() {
  const { exerciseId } = useParams();
  const { user } = useAuth();
  const { data: exercise, isLoading, isError, error, refetch } = useExerciseQuery(exerciseId);
  const deleteMutation = useDeleteExerciseMutation();
  const navigate = useNavigate();
  const [code, setCode] = useState('');

  if (isLoading) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Detalhe do exercício</h1><p className="mt-6 text-slate-300">Carregando exercício...</p></div></main>;
  if (isError) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Detalhe do exercício</h1><p role="alert" className="mt-6 rounded-md border border-rose-400/40 bg-rose-950/40 p-4 text-rose-200">{exerciseErrorMessage(error)}</p>{error.status !== 401 && <button type="button" onClick={() => void refetch()} className="mt-4 rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Tentar novamente</button>}</div></main>;

  async function remove() {
    if (!window.confirm('Excluir este exercício?')) return;
    await deleteMutation.mutateAsync({ exerciseId: exercise.id, courseId: exercise.courseId });
    navigate(`/app/courses/${exercise.courseId}/exercises`, { replace: true });
  }

  return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><Link to={`/app/courses/${exercise.courseId}/exercises`} className="text-sm text-cyan-300">Voltar para exercícios</Link><article className="mt-6 rounded-xl border border-slate-800 bg-slate-900 p-6"><div className="flex items-start justify-between gap-4"><h1 className="text-3xl font-bold">{exercise.title}</h1><span className="rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-300">{exercise.difficulty}</span></div><p className="mt-6 whitespace-pre-wrap text-slate-200">{exercise.statement}</p>{exercise.inputDescription && <section className="mt-6"><h2 className="font-semibold">Entrada</h2><p className="mt-2 whitespace-pre-wrap text-slate-300">{exercise.inputDescription}</p></section>}{exercise.outputDescription && <section className="mt-6"><h2 className="font-semibold">Saída</h2><p className="mt-2 whitespace-pre-wrap text-slate-300">{exercise.outputDescription}</p></section>}{exercise.constraints && <section className="mt-6"><h2 className="font-semibold">Restrições</h2><p className="mt-2 whitespace-pre-wrap text-slate-300">{exercise.constraints}</p></section>}<section className="mt-8"><h2 className="mb-3 text-xl font-semibold">Editor de código</h2><div className="overflow-hidden rounded-md border border-slate-700"><CodeEditor value={code} onChange={setCode} /></div><p className="mt-2 text-sm text-slate-400">O código permanece apenas nesta página.</p></section>{user?.role !== 'STUDENT' && <div className="mt-8 flex gap-3"><Link to={`/app/exercises/${exercise.id}/edit`} className="rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Editar</Link><button type="button" disabled={deleteMutation.isPending} onClick={() => void remove()} className="rounded-md bg-rose-700 px-4 py-2 font-semibold text-white disabled:opacity-60">Excluir</button></div>}</article></div></main>;
}

function ExerciseFormPage({ editing }: { editing: boolean }) {
  const { courseId, exerciseId } = useParams();
  const { data: existing, isLoading: isLoadingExisting, isError: isExistingError, error: existingError } = useExerciseQuery(exerciseId);
  const createMutation = useCreateExerciseMutation();
  const updateMutation = useUpdateExerciseMutation(exerciseId ?? '');
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [statement, setStatement] = useState('');
  const [inputDescription, setInputDescription] = useState('');
  const [outputDescription, setOutputDescription] = useState('');
  const [constraints, setConstraints] = useState('');
  const [difficulty, setDifficulty] = useState<Exercise['difficulty']>('MEDIUM');
  const [initialized, setInitialized] = useState(false);

  if (editing && isLoadingExisting) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><p>Carregando exercício...</p></main>;
  if (editing && isExistingError) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><p role="alert">{exerciseErrorMessage(existingError)}</p></main>;
  useEffect(() => {
    if (editing && existing && !initialized) {
      setTitle(existing.title);
      setStatement(existing.statement);
      setInputDescription(existing.inputDescription ?? '');
      setOutputDescription(existing.outputDescription ?? '');
      setConstraints(existing.constraints ?? '');
      setDifficulty(existing.difficulty);
      setInitialized(true);
    }
  }, [editing, existing, initialized]);

  const isPending = createMutation.isPending || updateMutation.isPending;
  async function submit(event: FormEvent) {
    event.preventDefault();
    const common = { title, statement, inputDescription, outputDescription, constraints, difficulty };
    if (editing) {
      const updated = await updateMutation.mutateAsync(common as ExerciseUpdateInput);
      navigate(`/app/exercises/${updated.id}`, { replace: true });
      return;
    }
    const created = await createMutation.mutateAsync({ courseId: courseId as string, ...common } as ExerciseInput);
    navigate(`/app/exercises/${created.id}`, { replace: true });
  }

  const mutationError = createMutation.error ?? updateMutation.error;
  return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-3xl"><Link to={editing && exerciseId ? `/app/exercises/${exerciseId}` : `/app/courses/${courseId}/exercises`} className="text-sm text-cyan-300">Voltar</Link><form onSubmit={submit} className="mt-6 space-y-5 rounded-xl border border-slate-800 bg-slate-900 p-6"><h1 className="text-3xl font-bold">{editing ? 'Editar exercício' : 'Novo exercício'}</h1>{mutationError && <p role="alert" className="rounded-md border border-rose-400/40 bg-rose-950/40 p-4 text-rose-200">{exerciseErrorMessage(mutationError)}</p>}<label className="block text-sm">Título<input required value={title} onChange={(event) => setTitle(event.target.value)} className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label><label className="block text-sm">Enunciado<textarea required value={statement} onChange={(event) => setStatement(event.target.value)} className="mt-2 min-h-32 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label><label className="block text-sm">Descrição da entrada<textarea value={inputDescription} onChange={(event) => setInputDescription(event.target.value)} className="mt-2 min-h-20 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label><label className="block text-sm">Descrição da saída<textarea value={outputDescription} onChange={(event) => setOutputDescription(event.target.value)} className="mt-2 min-h-20 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label><label className="block text-sm">Restrições<textarea value={constraints} onChange={(event) => setConstraints(event.target.value)} className="mt-2 min-h-20 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2" /></label><label className="block text-sm">Dificuldade<select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Exercise['difficulty'])} className="mt-2 w-full rounded-md border border-slate-700 bg-slate-950 px-3 py-2"><option value="EASY">EASY</option><option value="MEDIUM">MEDIUM</option><option value="HARD">HARD</option></select></label><button disabled={isPending} className="rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-60">{isPending ? 'Salvando...' : 'Salvar'}</button></form></div></main>;
}

function EnrollmentsPage() {
  const { data: enrollments, isLoading, isError, error, refetch } = useEnrollmentsQuery();

  if (isLoading) return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Matrículas</h1><p className="mt-6 text-slate-300">Carregando matrículas...</p></div></main>;

  if (isError) {
    const message = error.status === 401
      ? 'Sua sessão expirou. Redirecionando para o login...'
      : error.status === 403
        ? 'Você não tem acesso às matrículas disponíveis.'
        : 'Não foi possível carregar as matrículas.';
    return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Matrículas</h1><p role="alert" className="mt-6 rounded-md border border-rose-400/40 bg-rose-950/40 p-4 text-rose-200">{message}</p>{error.status !== 401 && <button type="button" onClick={() => void refetch()} className="mt-4 rounded-md bg-cyan-400 px-4 py-2 font-semibold text-slate-950">Tentar novamente</button>}</div></main>;
  }

  return <main className="min-h-screen bg-slate-950 px-6 py-12 text-slate-50"><div className="mx-auto max-w-4xl"><h1 className="text-3xl font-bold">Matrículas</h1>{enrollments.length === 0 ? <p className="mt-6 text-slate-300">Nenhuma matrícula encontrada.</p> : <ul className="mt-6 grid gap-4 sm:grid-cols-2" aria-label="Matrículas disponíveis">{enrollments.map((enrollment) => <li key={enrollment.id} className="rounded-xl border border-slate-800 bg-slate-900 p-5"><div className="flex items-start justify-between gap-4"><h2 className="text-xl font-semibold">{enrollment.class.name}</h2><span className="rounded-full bg-slate-800 px-2 py-1 text-xs text-slate-300">{enrollment.status === 'ACTIVE' ? 'Ativa' : 'Inativa'}</span></div><p className="mt-2 text-sm text-cyan-300">{enrollment.class.code} · {enrollment.class.semester}</p><p className="mt-4 text-slate-300">{enrollment.class.course.name} ({enrollment.class.course.code})</p><p className="mt-2 text-sm text-slate-400">Professor: {enrollment.class.teacher.name}</p><p className="mt-2 text-sm text-slate-400">Aluno: {enrollment.student.name}</p></li>)}</ul>}</div></main>;
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) return <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-100">Verificando sessão...</main>;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export default function App() {
  const { isLoading } = useAuth();
  if (isLoading) return <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-100">Carregando...</main>;
  return <Routes><Route path="/login" element={<LoginPage />} /><Route path="/register" element={<RegisterPage />} /><Route path="/app" element={<ProtectedRoute><ProtectedPage /></ProtectedRoute>} /><Route path="/app/courses" element={<ProtectedRoute><CoursesPage /></ProtectedRoute>} /><Route path="/app/courses/:courseId" element={<ProtectedRoute><CourseDetailPage /></ProtectedRoute>} /><Route path="/app/courses/:courseId/exercises" element={<ProtectedRoute><CourseExercisesPage /></ProtectedRoute>} /><Route path="/app/courses/:courseId/exercises/new" element={<ProtectedRoute><ExerciseFormPage editing={false} /></ProtectedRoute>} /><Route path="/app/exercises/:exerciseId" element={<ProtectedRoute><ExerciseDetailPage /></ProtectedRoute>} /><Route path="/app/exercises/:exerciseId/edit" element={<ProtectedRoute><ExerciseFormPage editing /></ProtectedRoute>} /><Route path="/app/classes" element={<ProtectedRoute><ClassesPage /></ProtectedRoute>} /><Route path="/app/classes/:classId" element={<ProtectedRoute><ClassDetailPage /></ProtectedRoute>} /><Route path="/app/enrollments" element={<ProtectedRoute><EnrollmentsPage /></ProtectedRoute>} /><Route path="*" element={<Navigate to="/app" replace />} /></Routes>;
}
