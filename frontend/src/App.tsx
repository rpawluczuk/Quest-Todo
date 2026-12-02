import type { JournalEditorHandle } from './components/useJournalEditor'
import { SubtaskProvider } from './components/SubtaskProvider'
import { HabitProvider } from './components/HabitProvider'
import { getUser, getPurchases, purchaseReward, consumePurchase, type Purchase, type User } from './api/userApi'
import { useEffect, useRef, useState } from 'react'
import { createReward, deleteReward, getRewards, updateReward } from './api/rewardApi'
import { createTask, deleteTask, getTask, getTaskOverview, updateTask, updateTaskCompletion, updateTaskFocus,
  createChallenge, updateChallenge, updateChallengeProgress } from './api/taskApi'
import type { Task, ChallengeInput } from './types/Task'
import ChallengeForm from './components/ChallengeForm'
import { challengeStatus, taskIsClosed } from './challenge'
import type { Reward, RewardPurchaseType } from './types/Reward'
import RewardsPage from './pages/RewardsPage'
import HabitsPage from './pages/HabitsPage'
import GoalsPage from './pages/GoalsPage'
import type { TaskSectionData } from './types/TaskSectionData'
import TaskSection from './components/TaskSection'
import Header from './components/Header'
import CreateTaskForm, { type CreateTaskFormHandle } from './components/CreateTaskForm'
import type { CreateHabitFormHandle } from './components/CreateHabitForm'
import CompletionNotice from './components/CompletionNotice'
import { getTaskEmptyStates } from './taskEmptyState'
import { sortActiveTasks } from './taskSorting'
import './App.css'
import './challenge.css'
import type { Theme } from './theme'
import type { CategoryMutation } from './categoryEvents'
import { createRefreshGate } from './habitBonus'
import HabitHistoryPage from './pages/HabitHistoryPage'
import { habitToday } from './weekDates'
import { habitHistoryPath, mainPagePath, readAppRoute, type MainPage } from './appRoute'

type AppProps = {
  onThemeChange: (theme: Theme) => Promise<void>
  user: User
  onLogout: () => Promise<void>
  loggingOut: boolean
  logoutError: string
  onChangePassword: () => void
  onEmail: () => void
  onDeleteAccount: () => void
}

function App({ user, onLogout, loggingOut, logoutError, onChangePassword, onEmail, onDeleteAccount, onThemeChange }: AppProps) {
  const createTaskForm = useRef<CreateTaskFormHandle>(null)
  const createHabitForm = useRef<CreateHabitFormHandle>(null)
  const habitJournalEditor = useRef<JournalEditorHandle>(null)
  const goalJournalEditor = useRef<JournalEditorHandle>(null)
  const [route, setRoute] = useState(() => readAppRoute(window.location))
  const activePage = route.page
  const habitReturnContext = useRef<{ top: number; trigger: HTMLElement | null } | null>(null)
  const previousPage = useRef(activePage)
  function changeRoute(path: string) {
    window.history.pushState(null, '', path)
    setRoute(readAppRoute(window.location))
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    const pop = () => setRoute(readAppRoute(window.location))
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  useEffect(() => {
    if (activePage === 'habits' && previousPage.current === 'habit-history') {
      const context = habitReturnContext.current
      const frame = requestAnimationFrame(() => {
        const target = context?.trigger?.isConnected ? context.trigger : document.getElementById('habits-heading')
        target?.focus({ preventScroll: true })
        window.scrollTo(0, context?.top ?? 0)
      })
      previousPage.current = activePage
      return () => cancelAnimationFrame(frame)
    }
    previousPage.current = activePage
  }, [activePage])
  function navigate(page: MainPage) {
    if (page === activePage) return
    const action = () => { changeRoute(mainPagePath(page)); synchronizeExternalState() }
    const editor = activePage === 'habits' ? habitJournalEditor.current : activePage === 'goals' ? goalJournalEditor.current : null
    if (editor) editor.beforeLeave(action)
    else action()
  }
  function openHabitHistory(id: number) {
    const action = () => {
      habitReturnContext.current = { top: window.scrollY, trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null }
      changeRoute(habitHistoryPath(id, Number(habitToday().slice(0, 4))))
    }
    if (habitJournalEditor.current) habitJournalEditor.current.beforeLeave(action)
    else action()
  }
  const [tasks, setTasks] = useState<Task[]>([])
  const [completedCount, setCompletedCount] = useState(0)
  const [taskRevision, setTaskRevision] = useState(0)
  const [habitGoalRevision, setHabitGoalRevision] = useState(0)
  const [categoryRevision, setCategoryRevision] = useState(0)
  const [habitSyncRevision, setHabitSyncRevision] = useState(0)
  const [lastCompletedTask, setLastCompletedTask] = useState<Task | null>(null)
  const [rewards, setRewards] = useState<Reward[]>([])
  const [rewardsLoading, setRewardsLoading] = useState(true)
  const [accountLoading, setAccountLoading] = useState(true)
  const [rewardsError, setRewardsError] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [purchases, setPurchases] = useState<Purchase[]>([])
  const [points, setPoints] = useState<number | null>(null)
  const [accountError, setAccountError] = useState('')
  const [buying, setBuying] = useState(false)
  const buyingRef = useRef(false)
  const accountRequest = useRef(0)
  const [externalRefresh] = useState(() => createRefreshGate(10_000, Date.now()))
  const [editingTaskId, setEditingTaskId] = useState<number | null>(null)
  const [creatingChallenge, setCreatingChallenge] = useState<{ goalId: number | null; onCreated?: () => void } | null>(null)
  const completionRequests = useRef(new Set<number>())
  const taskWriteIds = useRef(new Set<number>())
  const taskWrites = useRef(0)
  const taskVersion = useRef(0)
  const taskReadGeneration = useRef(0)
  const lastTaskDay = useRef(habitToday())

  async function taskWrite<T,>(action: () => Promise<T>, id?: number): Promise<T> {
    if (id !== undefined && taskWriteIds.current.has(id)) throw new Error('Zmiana tego zadania jest już zapisywana. Poczekaj chwilę.')
    if (id !== undefined) taskWriteIds.current.add(id)
    taskVersion.current++
    taskWrites.current++
    try { return await action() }
    finally {
      taskVersion.current++
      taskWrites.current--
      if (id !== undefined) taskWriteIds.current.delete(id)
    }
  }

  async function refreshTaskOverview(signal?: AbortSignal): Promise<boolean> {
    if (taskWrites.current) return false
    const generation = ++taskReadGeneration.current
    const version = taskVersion.current
    const requestedDay = habitToday()
    const overview = await getTaskOverview(signal)
    if (signal?.aborted || taskWrites.current || generation !== taskReadGeneration.current || version !== taskVersion.current) return false
    setTasks(overview.tasks)
    setCompletedCount(overview.closedCount ?? overview.completedCount)
    setTaskRevision(value => value + 1)
    lastTaskDay.current = requestedDay
    return true
  }

  function refreshTaskGoalLinks() {
    taskVersion.current++
    void refreshTaskOverview().catch(() => {
      // The next navigation or goal mutation retries the task overview.
    })
  }

  function categoriesChanged(change: CategoryMutation) {
    taskVersion.current++
    setTasks(current => current.map(task => {
      if (change.type === 'upsert' && task.category?.id === change.category.id) {
        return { ...task, category: change.category }
      }
      if (change.type === 'delete' && task.category?.id === change.id) {
        return { ...task, category: null }
      }
      return task
    }))
    setTaskRevision(value => value + 1)
    setCategoryRevision(value => value + 1)
  }

  async function refreshAccount(signal?: AbortSignal, includePurchases = true) {
    const request = ++accountRequest.current
    try {
      const [user, history] = includePurchases
        ? await Promise.all([getUser(signal), getPurchases(signal)])
        : [await getUser(signal), null]
      if (!signal?.aborted && request === accountRequest.current) {
        setPoints(user.points)
        if (history) setPurchases(history)
        setAccountError('')
      }
    } catch {
      if (!signal?.aborted && request === accountRequest.current) {
        setAccountError('Nie udało się odświeżyć salda i zakupów. Odśwież stronę.')
      }
    }
  }

  useEffect(() => {
    const controller = new AbortController()
    // State updates in refreshAccount run only after the API requests settle.
    // oxlint-disable-next-line react/set-state-in-effect
    void refreshAccount(controller.signal).finally(() => {
      if (!controller.signal.aborted) setAccountLoading(false)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    async function loadRewards() {
      try {
        const loadedRewards = await getRewards(controller.signal)
        if (!controller.signal.aborted) setRewards(loadedRewards)
      } catch {
        if (!controller.signal.aborted) {
          setRewardsError('Nie udało się pobrać nagród. Sprawdź backend i odśwież stronę.')
        }
      } finally {
        if (!controller.signal.aborted) setRewardsLoading(false)
      }
    }
    void loadRewards()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()

    async function loadTasks() {
      try {
        await refreshTaskOverview(controller.signal)
      } catch {
        if (!controller.signal.aborted) {
          setLoadError('Nie udało się pobrać zadań. Sprawdź, czy backend działa, i odśwież stronę.')
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false)
        }
      }
    }

    void loadTasks()
    return () => controller.abort()
  }, [])

  // The listeners must keep the request gate created for this mounted app instance.
  // oxlint-disable react-hooks/exhaustive-deps
  useEffect(() => {
    const becameVisible = () => { if (document.visibilityState === 'visible') synchronizeExternalState() }
    const timer = window.setInterval(synchronizeExternalState, 60_000)
    window.addEventListener('focus', synchronizeExternalState)
    document.addEventListener('visibilitychange', becameVisible)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', synchronizeExternalState)
      document.removeEventListener('visibilitychange', becameVisible)
    }
  }, [])
  // oxlint-enable react-hooks/exhaustive-deps

  const focusTasks = sortActiveTasks(tasks.filter((task) => !taskIsClosed(task) && task.inFocus))
  const backlogTasks = sortActiveTasks(tasks.filter((task) => !taskIsClosed(task) && !task.inFocus))
  const completedTasks = tasks.filter((task) => task.completed).sort((a, b) =>
    (b.completedAt ? Date.parse(b.completedAt) : 0) - (a.completedAt ? Date.parse(a.completedAt) : 0)
    || b.id - a.id,
  )
  const taskEmptyStates = getTaskEmptyStates(focusTasks.length, backlogTasks.length, tasks.length + completedCount)
  const sections: TaskSectionData[] = [
    {
      id: 'focus',
      title: 'Moje priorytety',
      emptyState: taskEmptyStates.focus,
      tasks: focusTasks,
    },
    {
      id: 'backlog',
      title: 'Pozostałe zadania',
      emptyState: taskEmptyStates.backlog,
      tasks: backlogTasks,
    },
    {
      id: 'completed',
      title: 'Historia zadań',
      emptyState: { message: 'Nie masz jeszcze zakończonych zadań ani wyzwań.' },
      tasks: completedTasks,
    },
  ]

  async function buyReward(rewardId: number) {
    if (buyingRef.current || points === null) return
    buyingRef.current = true
    setBuying(true)
    let purchaseError = ''
    try {
      await purchaseReward(rewardId)
      setRewards(current => current.filter(reward => reward.id !== rewardId || reward.purchaseType !== 'ONE_TIME'))
    } catch (error) {
      purchaseError = error instanceof Error ? error.message : 'Nie udało się kupić nagrody.'
    } finally {
      await refreshAccount()
      if (purchaseError) setAccountError(purchaseError)
      buyingRef.current = false
      setBuying(false)
    }
  }

  async function addTask(title: string, taskPoints: number, description: string, dueDate: string, dueTime: string,
    categoryId: number | null, goalId: number | null, inFocus: boolean) {
    const task = await taskWrite(() => createTask(title, taskPoints, description, dueDate, dueTime, categoryId, goalId, inFocus))
    setTasks((currentTasks) => [...currentTasks, task])
    setTaskRevision(value => value + 1)
  }

  async function addChallenge(input: ChallengeInput) {
    const task = await taskWrite(() => createChallenge(input))
    setTasks(current => [...current, task])
    setTaskRevision(value => value + 1)
    creatingChallenge?.onCreated?.()
    setCreatingChallenge(null)
  }

  async function saveChallenge(id: number, input: ChallengeInput) {
    const updated = await taskWrite(() => updateChallenge(id, input), id)
    setTasks(current => current.map(task => task.id === id ? updated : task))
    setEditingTaskId(null)
    setTaskRevision(value => value + 1)
    return updated
  }

  async function saveChallengeProgress(id: number, progress: number) {
    try {
      const updated = await taskWrite(() => updateChallengeProgress(id, progress), id)
      setTasks(current => [...current.filter(task => task.id !== id), ...(!updated.completed ? [updated] : [])])
      if (updated.completed) {
        setCompletedCount(count => count + 1)
        setLastCompletedTask(updated)
      }
      setTaskRevision(value => value + 1)
      await refreshTaskOverview().catch(() => false)
      return updated
    } finally { await refreshAccount() }
  }

  function synchronizeExternalState() {
    if (document.visibilityState === 'hidden') return
    void externalRefresh(async () => {
      setHabitSyncRevision(value => value + 1)
      await Promise.all([refreshAccount(undefined, false), refreshTaskOverview().catch(() => false)])
    }, Date.now(), habitToday() !== lastTaskDay.current)
  }

  async function redeemPurchase(id: number) {
    try {
      const updated = await consumePurchase(id)
      accountRequest.current++
      setPurchases((current) => current.map((purchase) => purchase.id === id ? updated : purchase))
    } finally {
      await refreshAccount()
    }
  }

  async function addReward(title: string, cost: number, purchaseType: RewardPurchaseType) {
    const reward = await createReward(title, cost, purchaseType)
    setRewards((currentRewards) => [...currentRewards, reward])
  }

  async function removeReward(id: number) {
    await deleteReward(id)
    setRewards((current) => current.filter((reward) => reward.id !== id))
  }

  async function saveReward(id: number, title: string, cost: number, purchaseType: RewardPurchaseType) {
    const updatedReward = await updateReward(id, title, cost, purchaseType)
    setRewards((currentRewards) =>
      currentRewards.map((reward) => reward.id === id ? updatedReward : reward),
    )
  }

  function startEditing(taskId: number) {
    const task = tasks.find((task) => task.id === taskId)
    if (!task || task.completed || (task.challenge && challengeStatus(task.challenge) === 'FAILED')) return

    setEditingTaskId(task.id)
  }

  function cancelEditing() {
    setEditingTaskId(null)
  }

  async function saveTask(title: string, taskPoints: number, description: string, dueDate: string, dueTime: string,
    categoryId: number | null, goalId: number | null) {
    if (editingTaskId === null) return
    const id = editingTaskId
    const updatedTask = await taskWrite(() => updateTask(id, title, taskPoints, description, dueDate, dueTime,
      categoryId, goalId), id)
    setTasks((currentTasks) =>
      currentTasks.map((task) =>
        task.id === editingTaskId && !task.completed
          ? updatedTask
          : task,
      ),
    )
    cancelEditing()
    setTaskRevision(value => value + 1)
  }

  async function removeTask(taskId: number) {
    const task = tasks.find(item => item.id === taskId) ?? await getTask(taskId)
    await taskWrite(() => deleteTask(taskId), taskId)
    setTasks((currentTasks) => currentTasks.filter((task) => task.id !== taskId))
    if (task.completed || (task.challenge && challengeStatus(task.challenge) === 'FAILED')) setCompletedCount(count => Math.max(0, count - 1))
    setLastCompletedTask(current => current?.id === taskId ? null : current)
    setTaskRevision(value => value + 1)
  }

  async function toggleFocus(taskId: number) {
    const task = tasks.find((task) => task.id === taskId) ?? await getTask(taskId)
    const updatedTask = await taskWrite(() => updateTaskFocus(taskId, !task.inFocus), taskId)
    setTasks((currentTasks) => currentTasks.map((item) => item.id === taskId ? updatedTask : item))
    setTaskRevision(value => value + 1)
    return updatedTask
  }

  async function toggleTask(taskId: number) {
    if (completionRequests.current.has(taskId)) return
    completionRequests.current.add(taskId)
    try {
      const task = await getTask(taskId)
      const updatedTask = await taskWrite(() => updateTaskCompletion(taskId, !task.completed), taskId)
      setTasks(current => [...current.filter(item => item.id !== taskId), ...(!updatedTask.completed ? [updatedTask] : [])].sort((a, b) => a.id - b.id))
      setCompletedCount(count => Math.max(0, count + (updatedTask.completed ? 1 : -1)))
      if (updatedTask.completed) setLastCompletedTask(updatedTask)
      else setLastCompletedTask(current => current?.id === taskId ? null : current)
      setTaskRevision(value => value + 1)
    } finally {
      completionRequests.current.delete(taskId)
      await refreshAccount()
    }
  }
  return (
    <main className="quest-app">
      <Header points={points} username={user.login ?? ''} onLogout={onLogout} loggingOut={loggingOut} onChangePassword={onChangePassword} onEmail={onEmail} onDeleteAccount={onDeleteAccount}
        onCategoriesChanged={categoriesChanged} theme={user.theme === 'PINK' ? 'pink' : 'purple'} onThemeChange={onThemeChange} />
      {logoutError && <p className="form-error" role="alert">{logoutError}</p>}
      {accountError && <p className="form-error" role="alert">{accountError}</p>}
      <nav className="page-navigation" aria-label="Widoki aplikacji">
        <button
          type="button"
          className="secondary-button"
          aria-pressed={activePage === 'tasks'}
          aria-controls="tasks-page"
          onClick={() => navigate('tasks')}
        >
          Zadania
        </button>
        <button
          type="button"
          className="secondary-button"
          aria-pressed={activePage === 'habits'}
          aria-controls="habits-page"
          onClick={() => navigate('habits')}
        >
          Nawyki
        </button>
        <button
          type="button"
          className="secondary-button"
          aria-pressed={activePage === 'goals'}
          aria-controls="goals-page"
          onClick={() => navigate('goals')}
        >
          Cele
        </button>
        <button
          type="button"
          className="secondary-button"
          aria-pressed={activePage === 'rewards'}
          aria-controls="rewards-page"
          onClick={() => navigate('rewards')}
        >
          Nagrody
        </button>
      </nav>

      <div id="tasks-page" hidden={activePage !== 'tasks'}>
        {isLoading && <p role="status">Ładowanie zadań…</p>}
        {loadError && <p className="form-error" role="alert">{loadError}</p>}
        {!isLoading && !loadError && sections.map((section) => (
          <TaskSection
            onSubtaskCountsChange={(id, total, completed) => setTasks(current => current.map(task => task.id === id
              ? { ...task, subtaskCount: total, completedSubtaskCount: completed } : task))}
            key={section.id}
            section={section}
            history={section.id === 'completed' ? { count: completedCount, revision: taskRevision, onCount: setCompletedCount } : undefined}
            editingTaskId={editingTaskId}
            onToggleTask={toggleTask}
            onDelete={removeTask}
            onToggleFocus={async id => { await toggleFocus(id) }}
            onStartEditing={startEditing}
            onSave={saveTask}
            onSaveChallenge={saveChallenge}
            onChallengeProgress={saveChallengeProgress}
            onCancel={cancelEditing}
            headerAction={section.id === 'focus' || section.id === 'backlog' ? (
              <div className="challenge-section-actions">
              {section.id === 'backlog' && <button type="button" className="secondary-button"
                disabled={editingTaskId !== null} onClick={() => setCreatingChallenge({ goalId: null })}>+ Wyzwanie</button>}
              <button
                type="button"
                className="add-task-header-button"
                aria-label={section.id === 'focus' ? 'Dodaj priorytet' : 'Dodaj zadanie'}
                title={section.id === 'focus' ? 'Dodaj priorytet' : 'Dodaj zadanie'}
                aria-controls="create-task-form"
                onClick={(event) => createTaskForm.current?.open(event.currentTarget, section.id === 'focus' ? 'focus' : 'backlog')}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </button>
              </div>
            ) : undefined}
          >
            {section.id === 'backlog' && (
              <CreateTaskForm
                ref={createTaskForm}
                onAddTask={addTask}
                isFirstTask={Boolean(section.emptyState.prominent)}
                hideTrigger={!section.emptyState.prominent}
              />
            )}
          </TaskSection>
        ))}
        {creatingChallenge && <ChallengeForm initialGoalId={creatingChallenge.goalId}
          onSave={addChallenge} onCancel={() => setCreatingChallenge(null)} />}
      </div>
      {lastCompletedTask && (activePage === 'tasks' || (activePage === 'goals' && lastCompletedTask.challenge)) && (
        <CompletionNotice
          key={lastCompletedTask.id}
          task={lastCompletedTask}
          onUndo={toggleTask}
          onDismiss={() => setLastCompletedTask(null)}
        />
      )}
      <div id="habits-page" hidden={activePage !== 'habits'}>
        <HabitsPage onOpenHistory={openHabitHistory} journalEditor={habitJournalEditor} goalLinksRevision={habitGoalRevision} categoryRevision={categoryRevision}
          onHabitChanged={() => setHabitGoalRevision(value => value + 1)}
          createHabitForm={createHabitForm}
          onHabitCreated={() => {
            setHabitGoalRevision(value => value + 1)
            setHabitSyncRevision(value => value + 1)
          }}
          syncRevision={habitSyncRevision} onPointsChanged={balance => {
          accountRequest.current++
          setPoints(balance)
        }} />
      </div>
      {route.page === 'habit-history' && <HabitHistoryPage habitId={route.habitId} year={route.year}
        onBack={() => navigate('habits')}
        onYearChange={year => { if (route.habitId !== null) changeRoute(habitHistoryPath(route.habitId, year)) }} />}
      <div id="goals-page" hidden={activePage !== 'goals'}>
        <GoalsPage navigationRef={goalJournalEditor} taskRevision={taskRevision} tasksDisabled={editingTaskId !== null} onToggleTask={toggleTask}
          onSaveChallenge={saveChallenge} onChallengeProgress={saveChallengeProgress} onChallengeFocus={toggleFocus} onDeleteTask={removeTask}
          onCreateChallenge={(goalId, _trigger, onCreated) => setCreatingChallenge({ goalId, onCreated })}
          onGoalLinksChanged={refreshTaskGoalLinks}
          habitRevision={habitGoalRevision}
          onHabitPointsChanged={balance => { accountRequest.current++; setPoints(balance) }}
          onCreateTask={(goalId, trigger, onCreated) =>
            createTaskForm.current?.open(trigger, 'backlog', goalId, () => onCreated())}
          onCreateHabit={(goalId, trigger, onCreated) =>
            createHabitForm.current?.open(trigger, goalId, () => onCreated())}
          onHabitGoalLinksChanged={() => setHabitGoalRevision(value => value + 1)} />
      </div>
      <div id="rewards-page" hidden={activePage !== 'rewards'}>
        {(rewardsLoading || accountLoading) && <p role="status">Ładowanie nagród…</p>}
        {rewardsError && <p className="form-error" role="alert">{rewardsError}</p>}
        {!rewardsLoading && !accountLoading && !rewardsError && (
        <RewardsPage
          rewards={rewards}
          purchases={purchases}
          points={points}
          buying={buying}
          onBuyReward={buyReward}
          onAddReward={addReward}
          onSaveReward={saveReward}
          onDeleteReward={removeReward}
          onUsePurchase={redeemPurchase}
        />
        )}
      </div>
    </main>
  )
}

export default function AppWithSubtasks(props: AppProps) {
  return <SubtaskProvider><HabitProvider><App {...props} /></HabitProvider></SubtaskProvider>
}
