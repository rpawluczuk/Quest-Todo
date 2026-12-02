import { chromium } from '../../.local-backups/reward-edit-browser-check/node_modules/playwright/index.mjs'
import assert from 'node:assert/strict'

const browser = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
  const base = { type: 'CHALLENGE', description: null, points: 50, completed: false, completedAt: null,
    inFocus: false, dueDate: null, dueTime: null, category: null, goalId: null, goalTitle: null,
    subtaskCount: 0, completedSubtaskCount: 0 }
  const tasks = [
    { ...base, id: 2, title: 'Zaplanowana nauka', challenge: { startDate: '2099-12-01', endDate: '2099-12-07',
      target: 3, progress: 0, unit: 'lekcje', status: 'PLANNED' } },
    { ...base, id: 3, title: 'Zamknięta nauka', challenge: { startDate: '2000-12-01', endDate: '2000-12-07',
      target: 3, progress: 2, unit: 'lekcje', status: 'FAILED' } },
  ]
  const goal = { id: 11, title: 'Certyfikacja Spring', completed: false, completedAt: null,
    currentState: null, desiredOutcome: null, reviewFrequency: null, nextReviewDate: null, reviewDue: false }
  const category = { id: 12, name: 'Nauka', icon: 'BOOK', color: 'PURPLE' }
  const writes = []
  let points = 0
  let nextId = 100
  let failProgress = false
  await page.route(url => url.pathname.startsWith('/api/'), async route => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const method = request.method()
    if (method !== 'GET' && path !== '/api/auth/csrf') writes.push({ path, data: request.postDataJSON() })
    let body = []
    if (path === '/api/users/me') body = { id: 1, login: 'test', points, theme: 'PURPLE' }
    else if (path === '/api/auth/csrf') body = { headerName: 'X-CSRF-TOKEN', token: 'test' }
    else if (path === '/api/categories') body = [category]
    else if (path === '/api/goals') body = [goal]
    else if (path === '/api/goals/11/tasks') body = tasks.filter(task => task.goalId === 11)
    else if (path === '/api/goals/11/tasks/available') {
      const completed = new URL(request.url()).searchParams.get('completed') === 'true'
      body = { tasks: tasks.filter(task => task.goalId !== 11 && (task.completed || task.challenge.status === 'FAILED') === completed), hasMore: false }
    }
    else if (/^\/api\/goals\/11\/tasks\/\d+$/.test(path)) {
      const task = tasks.find(task => task.id === Number(path.split('/')[5]))
      task.goalId = method === 'PUT' ? 11 : null
      task.goalTitle = task.goalId ? goal.title : null
      return route.fulfill({ status: 204 })
    }
    else if (path === '/api/tasks/overview') body = { tasks: tasks.filter(task => !task.completed && task.challenge.status !== 'FAILED'),
      completedCount: tasks.filter(task => task.completed).length,
      closedCount: tasks.filter(task => task.completed || task.challenge.status === 'FAILED').length }
    else if (path === '/api/tasks/history') body = { tasks: tasks.filter(task => task.completed || task.challenge.status === 'FAILED'),
      total: tasks.filter(task => task.completed || task.challenge.status === 'FAILED').length, hasMore: false }
    else if (path === '/api/tasks/challenges') {
      const input = request.postDataJSON()
      body = { ...base, id: nextId++, title: input.title, points: input.points, description: input.description,
        category: input.categoryId === category.id ? category : null, goalId: input.goalId,
        goalTitle: input.goalId === goal.id ? goal.title : null, inFocus: input.startDate <= today,
        challenge: { startDate: input.startDate, endDate: input.endDate, target: input.target, progress: 0,
          unit: input.unit, status: input.startDate > today ? 'PLANNED' : 'ACTIVE' } }
      tasks.push(body)
      return route.fulfill({ status: 201, json: body })
    } else if (/^\/api\/tasks\/\d+(?:\/(progress|challenge|focus))?$/.test(path)) {
      body = tasks.find(task => task.id === Number(path.split('/')[3]))
      if (method === 'PATCH') {
        const input = request.postDataJSON()
        if (path.endsWith('/progress')) {
          if (failProgress) return route.fulfill({ status: 409, json: { detail: 'Wyzwanie jest zamknięte.' } })
          body.challenge.progress = input.progress
          if (input.progress === body.challenge.target && !body.completed) {
            body.completed = true
            body.completedAt = new Date().toISOString()
            body.challenge.status = 'SUCCEEDED'
            body.inFocus = false
            points += body.points
          }
        } else if (path.endsWith('/focus')) body.inFocus = input.inFocus
        else Object.assign(body, { title: input.title, points: input.points, description: input.description,
          category: input.categoryId === category.id ? category : null, goalId: input.goalId,
          goalTitle: input.goalId === goal.id ? goal.title : null,
          challenge: { ...body.challenge, startDate: input.startDate, endDate: input.endDate, target: input.target, unit: input.unit } })
      }
    }
    await route.fulfill({ json: body })
  })

  await page.goto(process.env.CHALLENGES_TEST_URL ?? 'http://127.0.0.1:5188')
  const planned = page.locator('.challenge-card').filter({ hasText: 'Zaplanowana nauka' })
  await planned.waitFor()
  assert.equal(await planned.getByRole('button', { name: 'Zmień postęp' }).count(), 0)
  const focusAdd = page.getByRole('button', { name: 'Dodaj do priorytetów', exact: true })
  const backlogAdd = page.getByRole('button', { name: 'Dodaj do pozostałych zadań', exact: true })
  await focusAdd.press('ArrowDown')
  let addMenu = page.getByRole('menu', { name: 'Dodaj do priorytetów', exact: true })
  await addMenu.getByRole('menuitem', { name: /^Zadanie/ }).press('Escape')
  await addMenu.waitFor({ state: 'detached' })
  assert.equal(await focusAdd.evaluate(element => element === document.activeElement), true)
  await focusAdd.click()
  await addMenu.getByRole('menuitem', { name: /^Zadanie/ }).click()
  await page.getByRole('dialog', { name: 'Nowy priorytet', exact: true }).getByRole('button', { name: 'Anuluj', exact: true }).click()
  await backlogAdd.click()
  addMenu = page.getByRole('menu', { name: 'Dodaj do pozostałych zadań', exact: true })
  await addMenu.getByRole('menuitem', { name: /^Zadanie/ }).click()
  await page.getByRole('dialog', { name: 'Nowe zadanie', exact: true }).getByRole('button', { name: 'Anuluj', exact: true }).click()
  await focusAdd.press('ArrowUp')
  await page.getByRole('menu', { name: 'Dodaj do priorytetów', exact: true }).getByRole('menuitem', { name: /^Wyzwanie/ }).press('Enter')
  await page.getByRole('dialog', { name: 'Nowe wyzwanie', exact: true }).getByRole('button', { name: 'Anuluj', exact: true }).click()
  await backlogAdd.click()
  await page.locator('#backlog-heading').click()
  await addMenu.waitFor({ state: 'detached' })
  async function openChallenge() {
    await backlogAdd.click()
    await addMenu.getByRole('menuitem', { name: /^Wyzwanie/ }).click()
  }
  await openChallenge()
  let dialog = page.getByRole('dialog', { name: 'Nowe wyzwanie', exact: true })
  await dialog.getByRole('button', { name: 'Utwórz wyzwanie', exact: true }).click()
  assert.equal(writes.length, 0)
  await dialog.getByLabel('Nazwa wyzwania').fill('Spring Security')
  await dialog.getByLabel('Punkty za ukończenie').fill('50')
  await dialog.getByLabel('Cel ilościowy').fill('3,5')
  await dialog.getByLabel('Jednostka').fill('lekcje')
  await dialog.locator('input[type=date]').last().fill(today)
  await dialog.getByRole('combobox', { name: 'Wybierz cel', exact: true }).click()
  await page.getByRole('option', { name: 'Certyfikacja Spring', exact: true }).click()
  await dialog.getByRole('combobox', { name: 'Wybierz kategorię', exact: true }).click()
  await page.getByRole('option', { name: 'Nauka', exact: true }).click()
  await dialog.getByRole('button', { name: 'Dodaj notatkę' }).click()
  await dialog.getByLabel('Notatki', { exact: true }).fill('Samodzielne zadania z autoryzacji')
  await dialog.screenshot({ path: '../work/challenge-form-desktop.png' })
  await page.setViewportSize({ width: 375, height: 850 })
  assert.equal(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth), true)
  await dialog.screenshot({ path: '../work/challenge-form-mobile.png' })
  await dialog.getByRole('button', { name: 'Utwórz wyzwanie', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  const card = page.locator('.challenge-card').filter({ hasText: 'Spring Security' })
  await card.waitFor()
  assert.equal(writes[0].path, '/api/tasks/challenges')
  assert.equal(writes[0].data.target, 3.5)
  assert.equal(writes[0].data.goalId, 11)
  assert.equal(writes[0].data.categoryId, 12)
  await card.locator('.task-card-title').click()
  await card.getByText('Samodzielne zadania z autoryzacji').waitFor()

  await card.getByRole('button', { name: 'Więcej opcji', exact: false }).click()
  await card.getByRole('menuitem', { name: 'Edytuj', exact: true }).click()
  dialog = page.getByRole('dialog', { name: 'Edytuj wyzwanie', exact: true })
  assert.equal(await dialog.locator('input[type=date]').first().isDisabled(), true)
  await dialog.getByLabel('Jednostka').fill('zadania')
  await dialog.getByRole('button', { name: 'Zapisz zmiany', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  await card.getByText('0 / 3,5 zadania', { exact: true }).waitFor()
  await card.getByRole('button', { name: 'Zmień postęp' }).click()
  await card.getByLabel('Łączny wynik', { exact: false }).fill('1,5')
  await card.getByRole('button', { name: 'Zapisz postęp' }).click()
  await card.getByText('1,5 / 3,5 zadania', { exact: true }).waitFor()
  assert.equal(points, 0)

  await card.getByRole('button', { name: 'Zmień postęp' }).click()
  await card.getByLabel('Łączny wynik', { exact: false }).fill('4')
  const before = writes.length
  await card.getByRole('button', { name: 'Zapisz postęp' }).click()
  await card.getByText('Postęp nie może przekraczać celu.').waitFor()
  assert.equal(writes.length, before)
  failProgress = true
  await card.getByLabel('Łączny wynik', { exact: false }).fill('2')
  await card.getByRole('button', { name: 'Zapisz postęp' }).click()
  await card.getByText('Wyzwanie jest zamknięte.').waitFor()
  assert.equal(tasks.find(task => task.id === 100).challenge.progress, 1.5)
  failProgress = false
  await card.getByLabel('Łączny wynik', { exact: false }).fill('3,5')
  await card.getByRole('button', { name: 'Zapisz postęp' }).click()
  await page.getByText('Wyzwanie ukończone (+50 pkt):', { exact: false }).waitFor()
  assert.equal(points, 50)
  assert.equal(await page.locator('.completion-notice').getByRole('button', { name: 'Cofnij', exact: true }).count(), 0)
  await page.locator('.completed-toggle').click()
  const success = page.locator('.challenge-card').filter({ hasText: 'Spring Security' })
  await success.getByText('Zdobyto 50 pkt', { exact: true }).waitFor()
  assert.equal(await success.getByRole('checkbox').count(), 0)
  const failed = page.locator('.challenge-card').filter({ hasText: 'Zamknięta nauka' })
  await failed.getByText('Nagroda przepadła').waitFor()
  assert.equal(await failed.getByRole('button', { name: 'Zmień postęp' }).count(), 0)
  await page.screenshot({ path: '../work/challenge-cards-mobile.png', fullPage: true })

  await openChallenge()
  dialog = page.getByRole('dialog', { name: 'Nowe wyzwanie', exact: true })
  await dialog.getByLabel('Nazwa wyzwania').fill('Niezapisane')
  await dialog.getByRole('button', { name: 'Anuluj', exact: true }).click()
  await page.getByRole('dialog', { name: 'Odrzucić zmiany?', exact: true }).getByRole('button', { name: 'Kontynuuj edycję' }).click()
  assert.equal(await dialog.getByLabel('Nazwa wyzwania').inputValue(), 'Niezapisane')
  await dialog.getByRole('button', { name: 'Anuluj', exact: true }).click()
  await page.getByRole('dialog', { name: 'Odrzucić zmiany?', exact: true }).getByRole('button', { name: 'Odrzuć zmiany' }).click()
  await dialog.waitFor({ state: 'detached' })
  assert.equal(await backlogAdd.evaluate(element => element === document.activeElement), true)
  await page.setViewportSize({ width: 320, height: 850 })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  await page.locator('.completion-notice').getByRole('button', { name: 'Zamknij powiadomienie', exact: true }).click()

  const nav = page.getByRole('navigation', { name: 'Widoki aplikacji' })
  await nav.getByRole('button', { name: 'Cele', exact: true }).click()
  await page.getByRole('button', { name: 'Certyfikacja Spring', exact: true }).click()
  await page.locator('#goal-tab-tasks-11').click()
  const goalTasks = page.locator('#goal-tasks-11')
  await goalTasks.getByRole('button', { name: 'Historia wyzwań (1)', exact: true }).click()
  await goalTasks.getByText('Zdobyto 50 pkt', { exact: true }).waitFor()
  assert.equal(await page.locator('#goal-tab-tasks-11 .goal-tab-count').textContent(), '0')

  await page.locator('.goal-tabs-add:visible').click()
  await page.getByRole('menuitem', { name: 'Utwórz wyzwanie', exact: false }).click()
  dialog = page.getByRole('dialog', { name: 'Nowe wyzwanie', exact: true })
  await dialog.getByRole('combobox', { name: 'Wybierz cel', exact: true }).getByText('Certyfikacja Spring').waitFor()
  await dialog.getByLabel('Nazwa wyzwania').fill('Wyzwanie z celu')
  await dialog.getByLabel('Cel ilościowy').fill('2')
  await dialog.getByLabel('Jednostka').fill('lekcje')
  await dialog.locator('input[type=date]').last().fill(today)
  await dialog.getByRole('button', { name: 'Utwórz wyzwanie', exact: true }).click()
  await dialog.waitFor({ state: 'detached' })
  const linked = goalTasks.locator('.challenge-card').filter({ hasText: 'Wyzwanie z celu' })
  await linked.waitFor()
  assert.equal(tasks.find(task => task.id === 101).goalId, 11)
  await linked.getByRole('button', { name: 'Zmień postęp', exact: true }).click()
  await linked.getByLabel('Łączny wynik', { exact: false }).fill('1')
  await linked.getByRole('button', { name: 'Zapisz postęp', exact: true }).click()
  await linked.getByText('1 / 2 lekcje', { exact: true }).waitFor()
  await nav.getByRole('button', { name: 'Zadania', exact: true }).click()
  await page.locator('#focus-content .challenge-card').filter({ hasText: 'Wyzwanie z celu' }).getByText('1 / 2 lekcje', { exact: true }).waitFor()
  await nav.getByRole('button', { name: 'Cele', exact: true }).click()
  await linked.getByRole('button', { name: 'Więcej opcji', exact: false }).click()
  await linked.getByRole('menuitem', { name: 'Do pozostałych', exact: true }).click()
  await nav.getByRole('button', { name: 'Zadania', exact: true }).click()
  await page.locator('#backlog-content .challenge-card').filter({ hasText: 'Wyzwanie z celu' }).waitFor()
  await nav.getByRole('button', { name: 'Cele', exact: true }).click()
  await linked.getByRole('button', { name: 'Więcej opcji', exact: false }).click()
  await linked.getByRole('menuitem', { name: 'Odepnij od celu', exact: true }).click()
  await linked.waitFor({ state: 'detached' })

  await page.locator('.goal-tabs-add:visible').click()
  await page.getByRole('menuitem', { name: 'Przypnij istniejące', exact: false }).click()
  const picker = page.getByRole('dialog', { name: 'Przypnij zadania', exact: true })
  await picker.getByRole('button', { name: 'Przypnij zadanie: Wyzwanie z celu', exact: true }).click()
  assert.equal(await picker.getByText('Zamknięta nauka', { exact: true }).count(), 0)
  await picker.getByRole('button', { name: 'Pokaż zakończone', exact: true }).click()
  const candidate = picker.locator('.goal-available-task').filter({ hasText: 'Zamknięta nauka' })
  await candidate.getByText('Wyzwanie · Nieudane · 2/3 lekcje', { exact: true }).waitFor()
  await candidate.getByRole('button', { name: 'Przypnij zadanie: Zamknięta nauka', exact: true }).click()
  await picker.getByRole('button', { name: 'Gotowe', exact: true }).click()
  await goalTasks.getByRole('button', { name: 'Historia wyzwań (2)', exact: true }).waitFor()
  await goalTasks.getByText('Nagroda przepadła').waitFor()
  await page.waitForFunction(() => document.querySelector('#goal-tab-tasks-11 .goal-tab-count')?.textContent === '1')
  await linked.getByRole('button', { name: 'Zmień postęp', exact: true }).click()
  await linked.getByLabel('Łączny wynik', { exact: false }).fill('2')
  await linked.getByRole('button', { name: 'Zapisz postęp', exact: true }).click()
  await goalTasks.getByRole('button', { name: 'Historia wyzwań (3)', exact: true }).waitFor()
  await page.locator('.completion-notice:visible').getByText('Wyzwanie ukończone (+10 pkt):', { exact: false }).waitFor()
  assert.equal(await page.locator('.completion-notice:visible').getByRole('button', { name: 'Cofnij', exact: true }).count(), 0)
  assert.equal(points, 60)
  await page.locator('.completion-notice').getByRole('button', { name: 'Zamknij powiadomienie', exact: true }).click()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  await goalTasks.screenshot({ path: '../work/challenge-goal-history.png' })
  assert.deepEqual(errors, [])
  console.log('PASS: challenge form, progress, full reward, goal creation, shared counters, focus, detach, closed picker, history and mobile layout')
} finally { await browser.close() }
