import assert from 'node:assert/strict'
import test from 'node:test'
import { challengeDraft, challengeInput, challengeStatus, parseChallengeQuantity, progressError, validateChallenge, taskIsClosed } from '../src/challenge.ts'
import type { Task } from '../src/types/Task.ts'

const today = '2026-12-02'
const draft = { ...challengeDraft(undefined, today), title: ' Spring ', target: '3,5', unit: ' lekcje ',
  points: '50', endDate: today, description: ' Notatka ', goalId: 7, categoryId: 4 }
const task: Task = {
  id: 1, title: 'Spring', points: 50, completed: false, completedAt: null, inFocus: true,
  description: 'Notatka', goalId: 7, goalTitle: 'Certyfikat', category: null, dueDate: null, dueTime: null,
  subtaskCount: 0, completedSubtaskCount: 0, type: 'CHALLENGE',
  challenge: { startDate: today, endDate: '2026-12-07', target: 3.5, progress: 2, unit: 'lekcje', status: 'ACTIVE' },
}

test('accepts inclusive single-day period, normalizes decimal input and preserves associations', () => {
  assert.deepEqual(validateChallenge(draft, undefined, today), {})
  assert.deepEqual(challengeInput(draft), {
    title: 'Spring', target: 3.5, points: 50, unit: 'lekcje', description: 'Notatka',
    startDate: today, endDate: today, goalId: 7, categoryId: 4,
  })
  assert.equal(challengeInput({ ...draft, description: ' ', goalId: null, categoryId: null }).description, null)
})

test('quantity input respects database precision without rounding, exponent or negative values', () => {
  for (const value of ['', '-1', '1e3', '1.0001', '1000000000', 'NaN', '1,2.3']) {
    assert.equal(parseChallengeQuantity(value), null, value)
  }
  assert.equal(parseChallengeQuantity('999999999.999'), 999999999.999)
  assert.equal(parseChallengeQuantity('0,001'), 0.001)
  assert.equal(progressError('0', 3), null)
  assert.ok(progressError('3.001', 3))
  assert.ok(validateChallenge({ ...draft, target: '0' }, undefined, today).target)
})

test('rejects invalid calendar dates, past ends, reversed periods and invalid rewards', () => {
  for (const endDate of ['', '2026-02-31', '2026-12-01', '0000-12-04']) {
    assert.ok(validateChallenge({ ...draft, endDate }, undefined, today).endDate, endDate)
  }
  assert.ok(validateChallenge({ ...draft, startDate: '2026-12-04', endDate: '2026-12-03' }, undefined, today).endDate)
  for (const points of ['', '0', '1001', '1.5']) assert.ok(validateChallenge({ ...draft, points }, undefined, today).points)
})

test('editing preserves partial progress and cannot move an active start or lower target to recorded result', () => {
  const edit = challengeDraft(task, today)
  assert.equal(edit.target, '3.5')
  assert.deepEqual(validateChallenge(edit, task, today), {})
  assert.ok(validateChallenge({ ...edit, target: '2' }, task, today).target)
  assert.ok(validateChallenge({ ...edit, startDate: '2026-12-03' }, task, today).startDate)
})

test('date-derived state stays closed after deadline but preserves success', () => {
  assert.equal(challengeStatus(task.challenge!, '2026-12-01'), 'PLANNED')
  assert.equal(challengeStatus(task.challenge!, '2026-12-07'), 'ACTIVE')
  assert.equal(challengeStatus(task.challenge!, '2026-12-08'), 'FAILED')
  assert.equal(challengeStatus({ ...task.challenge!, status: 'SUCCEEDED' }, '2026-12-08'), 'SUCCEEDED')
})

test('goal pending counts exclude failed challenges without treating them as successful tasks', () => {
  assert.equal(taskIsClosed(task, '2026-12-07'), false)
  assert.equal(taskIsClosed(task, '2026-12-08'), true)
  assert.equal(task.completed, false)
  assert.equal(taskIsClosed({ ...task, challenge: null }, '2026-12-08'), false)
  assert.equal(taskIsClosed({ ...task, completed: true }, '2026-12-02'), true)
})
