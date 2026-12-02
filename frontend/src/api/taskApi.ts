import type { Task, ChallengeInput } from '../types/Task'
import { apiFetch } from './apiFetch'

export async function getTaskOverview(signal?: AbortSignal): Promise<{ tasks: Task[]; completedCount: number; closedCount?: number }> {
  const response = await apiFetch('/api/tasks/overview', { signal })
  if (!response.ok) throw new Error('Nie udało się pobrać zadań.')
  return response.json()
}

export async function getTaskHistory(page: number, signal?: AbortSignal): Promise<{ tasks: Task[]; total: number; hasMore: boolean }> {
  const response = await apiFetch(`/api/tasks/history?page=${page}`, { signal })
  if (!response.ok) throw new Error('Nie udało się pobrać historii zadań. Spróbuj ponownie.')
  return response.json()
}

export async function getTask(id: number): Promise<Task> {
  const response = await apiFetch(`/api/tasks/${id}`)
  if (!response.ok) throw new Error('Nie udało się pobrać zadania. Odśwież stronę.')
  return response.json()
}

async function responseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json()
    if (typeof body === 'object' && body !== null && 'detail' in body && typeof body.detail === 'string') {
      return body.detail
    }
  } catch {
    // Odpowiedź błędu nie zawsze zawiera JSON, np. gdy backend jest niedostępny za proxy.
  }
  return `${fallback} (HTTP ${response.status}).`
}

export async function deleteTask(id: number): Promise<void> {
  const response = await apiFetch(`/api/tasks/${id}`, { method: 'DELETE' })
  // Zadanie mogło zostać usunięte w innym oknie lub podczas poprzedniej próby.
  if (!response.ok && response.status !== 404) {
    throw new Error(`Nie udało się usunąć zadania (HTTP ${response.status}).`)
  }
}

async function updateTaskState(id: number, endpoint: string, body: object): Promise<Task> {
  const response = await apiFetch(`/api/tasks/${id}/${endpoint}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    if (response.status === 404) throw new Error('Zadanie nie istnieje na serwerze. Odśwież stronę.')
    throw new Error(await responseErrorMessage(response, 'Nie udało się zapisać zmiany'))
  }
  return response.json()
}

export function updateTaskCompletion(id: number, completed: boolean): Promise<Task> {
  return updateTaskState(id, 'completion', { completed })
}

export function updateTaskFocus(id: number, inFocus: boolean): Promise<Task> {
  return updateTaskState(id, 'focus', { inFocus })
}

export async function createChallenge(input: ChallengeInput): Promise<Task> {
  const response = await apiFetch('/api/tasks/challenges', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  })
  if (!response.ok) throw new Error(await responseErrorMessage(response, 'Nie udało się utworzyć wyzwania'))
  return response.json()
}

export function updateChallenge(id: number, input: ChallengeInput): Promise<Task> {
  return updateTaskState(id, 'challenge', input)
}

export function updateChallengeProgress(id: number, progress: number): Promise<Task> {
  return updateTaskState(id, 'progress', { progress })
}

export async function updateTask(id: number, title: string, points: number, description: string,
  dueDate: string, dueTime: string, categoryId: number | null, goalId: number | null): Promise<Task> {
  const response = await apiFetch(`/api/tasks/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, points, description, dueDate: dueDate || null,
      dueTime: dueDate && dueTime ? dueTime : null, clearDueDate: !dueDate,
      categoryId, clearCategory: categoryId === null, goalId, clearGoal: goalId === null }),
  })

  if (!response.ok) {
    if (response.status === 404) throw new Error('Zadanie nie istnieje na serwerze. Odśwież stronę.')
    if (response.status === 409) throw new Error('Nie można edytować wykonanego zadania.')
    throw new Error(`Nie udało się zapisać zmian (HTTP ${response.status}).`)
  }

  return response.json()
}

export async function createTask(title: string, points: number, description: string,
  dueDate: string, dueTime: string, categoryId: number | null, goalId: number | null, inFocus: boolean): Promise<Task> {
  const response = await apiFetch('/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, points, description, dueDate: dueDate || null,
      dueTime: dueDate && dueTime ? dueTime : null, categoryId, goalId, inFocus }),
  })

  if (!response.ok) {
    throw new Error(await responseErrorMessage(response, 'Zapis zadania nie powiódł się'))
  }

  return response.json()
}

export async function getTasks(signal: AbortSignal): Promise<Task[]> {
  const response = await apiFetch('/api/tasks', { signal })

  if (!response.ok) {
    throw new Error(`Pobieranie zadań nie powiodło się (HTTP ${response.status}).`)
  }

  return response.json()
}
