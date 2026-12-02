import type { Challenge, ChallengeInput, Task } from './types/Task'
import { habitToday } from './weekDates.ts'

export type ChallengeDraft = Omit<ChallengeInput, 'points' | 'target' | 'description'> & {
  points: string
  target: string
  description: string
}
export type ChallengeErrors = Partial<Record<keyof ChallengeDraft, string>>
export const challengeStatusLabels = { PLANNED: 'Zaplanowane', ACTIVE: 'Aktywne', SUCCEEDED: 'Sukces', FAILED: 'Nieudane' }

export function challengeStatus(challenge: Challenge, today = habitToday()): Challenge['status'] {
  if (challenge.status === 'SUCCEEDED') return 'SUCCEEDED'
  if (today > challenge.endDate) return 'FAILED'
  return today < challenge.startDate ? 'PLANNED' : 'ACTIVE'
}

export function taskIsClosed(task: Task, today = habitToday()): boolean {
  return task.completed || Boolean(task.challenge && challengeStatus(task.challenge, today) === 'FAILED')
}

export function challengeDraft(task?: Task, today = habitToday()): ChallengeDraft {
  return {
    title: task?.title ?? '', points: String(task?.points ?? 10), description: task?.description ?? '',
    categoryId: task?.category?.id ?? null, goalId: task?.goalId ?? null,
    startDate: task?.challenge?.startDate ?? today, endDate: task?.challenge?.endDate ?? '',
    target: task?.challenge ? String(task.challenge.target) : '', unit: task?.challenge?.unit ?? '',
  }
}

/** Use decimal input without exponent notation; mirrors NUMERIC(12,3) on the server. */
export function parseChallengeQuantity(value: string): number | null {
  const normalized = value.trim().replace(',', '.')
  if (!/^\d{1,9}(?:\.\d{1,3})?$/.test(normalized)) return null
  const quantity = Number(normalized)
  return Number.isFinite(quantity) && quantity <= 999999999.999 ? quantity : null
}

export function progressError(value: string, target: number): string | null {
  const quantity = parseChallengeQuantity(value)
  if (quantity === null) return 'Podaj liczbę z maksymalnie trzema miejscami po przecinku.'
  return quantity > target ? 'Postęp nie może przekraczać celu.' : null
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const parsed = new Date(`${value}T12:00:00Z`)
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value
}

export function validateChallenge(draft: ChallengeDraft, task?: Task, today = habitToday()): ChallengeErrors {
  const errors: ChallengeErrors = {}
  if (!draft.title.trim()) errors.title = 'Podaj nazwę wyzwania.'
  const points = Number(draft.points)
  if (!draft.points.trim() || !Number.isInteger(points) || points < 1 || points > 1000) {
    errors.points = 'Podaj całkowitą liczbę punktów od 1 do 1000.'
  }
  const target = parseChallengeQuantity(draft.target)
  if (target === null || target <= 0) errors.target = 'Podaj dodatni cel z maksymalnie trzema miejscami po przecinku.'
  else if (task?.challenge && target <= task.challenge.progress) errors.target = 'Cel musi być większy od zapisanego postępu.'
  if (!draft.unit.trim()) errors.unit = 'Podaj jednostkę, np. lekcje lub minuty.'
  else if (draft.unit.trim().length > 80) errors.unit = 'Jednostka może mieć maksymalnie 80 znaków.'
  if (!validDate(draft.startDate)) errors.startDate = 'Wybierz datę rozpoczęcia.'
  if (!validDate(draft.endDate)) errors.endDate = 'Wybierz datę zakończenia.'
  else if (draft.endDate < today) errors.endDate = 'Data zakończenia nie może być w przeszłości.'
  else if (draft.endDate < draft.startDate) errors.endDate = 'Data zakończenia nie może być wcześniejsza niż rozpoczęcie.'
  if (task?.challenge && today >= task.challenge.startDate && draft.startDate !== task.challenge.startDate) {
    errors.startDate = 'Rozpoczęte wyzwanie zachowuje datę rozpoczęcia.'
  }
  return errors
}

export function challengeInput(draft: ChallengeDraft): ChallengeInput {
  return { ...draft, title: draft.title.trim(), points: Number(draft.points),
    description: draft.description.trim() || null, target: parseChallengeQuantity(draft.target)!, unit: draft.unit.trim() }
}
