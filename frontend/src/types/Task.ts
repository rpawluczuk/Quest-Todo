export type Task = {
  type?: 'TASK' | 'CHALLENGE'
  challenge?: Challenge | null
  id: number
  title: string
  description: string | null
  points: number
  completed: boolean
  completedAt: string | null
  inFocus: boolean
  dueDate: string | null
  dueTime: string | null
  category: import('./Category').Category | null
  goalId: number | null
  goalTitle: string | null
  subtaskCount: number
  completedSubtaskCount: number
}

export type Challenge = {
  startDate: string
  endDate: string
  target: number
  progress: number
  unit: string
  status: 'PLANNED' | 'ACTIVE' | 'SUCCEEDED' | 'FAILED'
}

export type ChallengeInput = {
  title: string
  points: number
  description: string | null
  categoryId: number | null
  goalId: number | null
  startDate: string
  endDate: string
  target: number
  unit: string
}
