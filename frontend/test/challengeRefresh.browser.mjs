import { chromium } from '../../.local-backups/reward-edit-browser-check/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ timezoneId: 'America/Los_Angeles', viewport: { width: 390, height: 900 } })
  await page.clock.install({ time: new Date('2026-12-02T22:58:00Z') })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const goal = { id: 11, title: 'Cel nauki', completed: false, completedAt: null, currentState: null,
    desiredOutcome: null, reviewFrequency: null, nextReviewDate: null, reviewDue: false }
  let today = '2026-12-02'
  const tasks = [
    { id: 1, title: 'Kończy się dziś', start: '2026-12-01', end: '2026-12-02', progress: 1 },
    { id: 2, title: 'Zaczyna się jutro', start: '2026-12-03', end: '2026-12-05', progress: 0 },
    { id: 3, title: 'Nauka przez kilka dni', start: '2026-12-01', end: '2026-12-05', progress: 0 },
  ].map(task => ({ id: task.id, title: task.title, type: 'CHALLENGE', points: 10, description: 'Notatka',
    category: null, goalId: 11, goalTitle: goal.title, dueDate: null, dueTime: null,
    subtaskCount: 0, completedSubtaskCount: 0, completed: false, completedAt: null, inFocus: task.start <= today,
    challenge: { startDate: task.start, endDate: task.end, target: 3, progress: task.progress, unit: 'lekcje', status: task.start > today ? 'PLANNED' : 'ACTIVE' } }))
  function synchronize() {
    for (const task of tasks) {
      task.challenge.status = today > task.challenge.endDate ? 'FAILED' : today < task.challenge.startDate ? 'PLANNED' : 'ACTIVE'
      task.inFocus = task.challenge.status === 'ACTIVE'
    }
  }
  let hold = false, release, requested
  let staleRequest = Promise.resolve()
  let overviewReads = 0
  const writes = []
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const request = route.request(), path = new URL(request.url()).pathname
    let body = []
    if (path === '/api/users/me') body = { id: 1, login: 'test', points: 0, theme: 'PURPLE' }
    else if (path === '/api/auth/csrf') body = { headerName: 'X-CSRF-TOKEN', token: 'test' }
    else if (path === '/api/goals') body = [goal]
    else if (path === '/api/goals/11/tasks') { synchronize(); body = tasks }
    else if (path === '/api/tasks/overview') {
      synchronize()
      overviewReads++
      body = structuredClone({ tasks: tasks.filter(task => task.challenge.status !== 'FAILED'), completedCount: 0,
        closedCount: tasks.filter(task => task.challenge.status === 'FAILED').length })
      if (hold) {
        hold = false
        await new Promise(resolve => { release = resolve; requested() })
      }
    }
    else if (path === '/api/tasks/history') {
      synchronize()
      const history = tasks.filter(task => task.challenge.status === 'FAILED')
      body = { tasks: history, total: history.length, hasMore: false }
    }
    else if (/^\/api\/tasks\/\d+\/progress$/.test(path)) {
      const task = tasks.find(task => task.id === Number(path.split('/')[3]))
      writes.push(request.postDataJSON())
      task.challenge.progress = request.postDataJSON().progress
      body = task
    }
    await route.fulfill({ json: body })
  })

  await page.goto(process.env.CHALLENGES_TEST_URL ?? 'http://127.0.0.1:5188')
  const tasksPage = page.locator('#tasks-page')
  const current = tasksPage.locator('.challenge-card').filter({ hasText: 'Nauka przez kilka dni' })
  await current.waitFor()
  await current.getByRole('button', { name: 'Zmień postęp', exact: true }).click()
  await current.getByLabel('Łączny wynik', { exact: false }).fill('1')

  // Hold a read of progress=0, then save progress=1 before releasing that old response.
  staleRequest = new Promise(resolve => { requested = resolve })
  hold = true
  await page.clock.fastForward(11_000)
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await staleRequest
  await current.getByRole('button', { name: 'Zapisz postęp', exact: true }).click()
  await current.getByText('1 / 3 lekcje', { exact: true }).waitFor()
  const afterMutation = overviewReads
  release()
  await page.clock.fastForward(1000)
  await current.getByText('1 / 3 lekcje', { exact: true }).waitFor()
  assert.ok(afterMutation >= 3)
  assert.equal(writes.length, 1)

  const nav = page.getByRole('navigation', { name: 'Widoki aplikacji' })
  await nav.getByRole('button', { name: 'Cele', exact: true }).click()
  await page.getByRole('button', { name: 'Cel nauki', exact: true }).click()
  await page.locator('#goal-tab-tasks-11').click()
  const linked = page.locator('#goal-tasks-11')
  await linked.getByText('1 / 3 lekcje', { exact: true }).first().waitFor()
  await page.waitForFunction(() => document.querySelector('#goal-tab-tasks-11 .goal-tab-count')?.textContent === '3')

  // Warsaw has crossed midnight although the browser is still on the previous date in Los Angeles.
  today = '2026-12-03'
  await page.clock.setSystemTime(new Date('2026-12-02T23:00:10Z'))
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.waitForFunction(() => document.querySelector('#goal-tab-tasks-11 .goal-tab-count')?.textContent === '2')
  await linked.getByRole('button', { name: 'Historia wyzwań (1)', exact: true }).click()
  const failed = linked.locator('.challenge-card').filter({ hasText: 'Kończy się dziś' })
  await failed.getByText('Nagroda przepadła', { exact: true }).waitFor()
  assert.equal(await failed.getByRole('button', { name: 'Zmień postęp', exact: true }).count(), 0)
  assert.equal(await failed.locator('progress').getAttribute('value'), '1')
  await nav.getByRole('button', { name: 'Zadania', exact: true }).click()
  await tasksPage.locator('#focus-content .challenge-card').filter({ hasText: 'Zaczyna się jutro' }).waitFor()
  assert.equal(await tasksPage.locator('#focus-content .challenge-card').filter({ hasText: 'Kończy się dziś' }).count(), 0)
  await tasksPage.locator('.completed-toggle').click()
  await tasksPage.locator('#completed-content .challenge-card').filter({ hasText: 'Kończy się dziś' }).getByText('Nagroda przepadła').waitFor()
  assert.equal(writes.length, 1, 'Refresh and expiry must not generate progress writes or awards')

  // A completed goal exposes the same data but no challenge mutation controls.
  goal.completed = true
  goal.completedAt = '2026-12-02T23:00:00Z'
  await page.reload()
  await nav.getByRole('button', { name: 'Cele', exact: true }).click()
  await page.locator('.goal-achieved-toggle').click()
  await page.getByRole('button', { name: 'Cel nauki', exact: true }).click()
  await page.locator('#goal-tab-tasks-11').click()
  await linked.locator('.challenge-card').first().waitFor()
  assert.equal(await linked.getByRole('button', { name: 'Zmień postęp', exact: true }).count(), 0)
  assert.equal(await linked.getByRole('button', { name: /Więcej opcji/ }).count(), 0)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  assert.deepEqual(errors, [])
  console.log('PASS: stale overview cannot revert saved progress, Warsaw midnight starts/expires challenges across views, history counts and completed goal is read-only')
} finally { await browser.close() }
