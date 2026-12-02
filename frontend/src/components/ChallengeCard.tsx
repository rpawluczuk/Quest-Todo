import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react'
import { NotebookPen, Swords } from 'lucide-react'
import type { Task, ChallengeInput } from '../types/Task'
import { challengeStatus, challengeStatusLabels, parseChallengeQuantity, progressError } from '../challenge'
import ChallengeForm from './ChallengeForm'
import CategoryMarker, { CategoryCardDetail } from './CategoryMarker'
import TaskActionsMenu from './TaskActionsMenu'

const quantity = new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 3 })
const date = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Warsaw' })
const formatDate = (key: string) => date.format(new Date(`${key}T12:00:00Z`))

export default function ChallengeCard({ task, isEditing, disabled, onStartEditing, onCancel,
  onSave, onProgress, onToggleFocus, onDelete, readOnly = false, onDetach }: {
  readonly task: Task
  readonly isEditing: boolean
  readonly disabled: boolean
  readonly onStartEditing: (id: number) => void
  readonly onCancel: () => void
  readonly onSave: (id: number, input: ChallengeInput) => Promise<unknown>
  readonly onProgress: (id: number, progress: number) => Promise<unknown>
  readonly onToggleFocus: (id: number) => Promise<unknown>
  readonly onDelete: (id: number) => Promise<void>
  readonly readOnly?: boolean
  readonly onDetach?: () => Promise<void>
}) {
  const challenge = task.challenge!
  const status = challengeStatus(challenge)
  const closed = status === 'SUCCEEDED' || status === 'FAILED'
  const [noteOpen, setNoteOpen] = useState(false)
  const [editingProgress, setEditingProgress] = useState(false)
  const [value, setValue] = useState(String(challenge.progress))
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState('')
  const progressInput = useRef<HTMLInputElement>(null)
  const titleButton = useRef<HTMLButtonElement>(null)
  const progressButton = useRef<HTMLButtonElement>(null)
  const card = useRef<HTMLLIElement>(null)
  const wasEditing = useRef(isEditing)
  const noteId = useId()
  const progressId = useId()
  const blocked = disabled || busy

  useEffect(() => {
    if (wasEditing.current && !isEditing) requestAnimationFrame(() =>
      (titleButton.current ?? card.current?.querySelector<HTMLButtonElement>('.task-menu-trigger'))?.focus())
    wasEditing.current = isEditing
  }, [isEditing])

  async function act(action: () => Promise<unknown>): Promise<boolean> {
    if (busyRef.current) return false
    busyRef.current = true
    setBusy(true)
    setError('')
    try { await action(); return true }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Nie udało się zapisać zmiany.'); return false }
    finally { busyRef.current = false; setBusy(false) }
  }

  function openProgress() {
    setValue(String(challenge.progress))
    setInvalid('')
    setError('')
    setEditingProgress(true)
    requestAnimationFrame(() => { progressInput.current?.focus(); progressInput.current?.select() })
  }

  function closeProgress() {
    setEditingProgress(false)
    requestAnimationFrame(() => progressButton.current?.focus())
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const invalid = progressError(value, challenge.target)
    setInvalid(invalid ?? '')
    if (invalid) { progressInput.current?.focus(); return }
    if (await act(() => onProgress(task.id, parseChallengeQuantity(value)!))) closeProgress()
  }

  return <li ref={card} className={`task-card challenge-card${task.inFocus ? ' challenge-card-focus' : ''}`}
    aria-busy={busy}>
    {isEditing && !readOnly && <ChallengeForm task={task} onSave={async input => { await onSave(task.id, input) }} onCancel={onCancel} />}
    <div className="challenge-card-heading">
      <Swords size={19} aria-hidden="true" />
      {task.description ? <button type="button" className="task-card-title" ref={titleButton}
        onClick={() => setNoteOpen(open => !open)} disabled={blocked}
        aria-expanded={noteOpen} aria-controls={noteId}>
        {task.title} <NotebookPen size={15} aria-label="Zawiera notatkę" />
      </button> : <span className="task-card-title">{task.title}</span>}
    </div>
    {!readOnly && <TaskActionsMenu itemTitle={task.title} itemType="wyzwania" disabled={blocked} actions={[
      ...(!closed ? [{ label: 'Edytuj', icon: 'pencil' as const, onSelect: () => onStartEditing(task.id) }] : []),
      ...(status === 'ACTIVE' ? [{ label: task.inFocus ? 'Do pozostałych' : 'Do priorytetów',
        icon: task.inFocus ? 'arrow-down' as const : 'arrow-up' as const,
        onSelect: () => { void act(() => onToggleFocus(task.id)) } }] : []),
      ...(onDetach ? [{ label: 'Odepnij od celu', onSelect: () => { void act(onDetach) } }] : []),
      { label: 'Usuń', icon: 'trash-2', destructive: true, onSelect: () => { void act(() => onDelete(task.id)) } },
    ]} />}
    <div className="challenge-card-meta">
      <span className="challenge-kind">Wyzwanie · {challengeStatusLabels[status]}</span>
      <span>{formatDate(challenge.startDate)} – {formatDate(challenge.endDate)}</span>
      {(task.goalTitle || task.category) && <div className="task-card-inline-metadata">
        {task.category && <CategoryMarker category={task.category} className="task-category-marker" />}
        {task.goalTitle && <span className="task-card-goals">{task.goalTitle}</span>}
      </div>}
    </div>
    <div className="challenge-card-progress">
      <div className="challenge-progress-heading">
        <span>Postęp</span><strong aria-live="polite">{quantity.format(challenge.progress)} / {quantity.format(challenge.target)} {challenge.unit}</strong>
      </div>
      <progress value={challenge.progress} max={challenge.target} aria-label={`Postęp wyzwania: ${task.title}`} />
      <div className="challenge-progress-actions">
        <span>{status === 'FAILED' ? 'Nagroda przepadła' : status === 'SUCCEEDED' ? `Zdobyto ${task.points} pkt` : `${task.points} pkt za ukończenie`}</span>
        {status === 'ACTIVE' && !readOnly && !editingProgress && <button type="button" ref={progressButton} className="secondary-button"
          disabled={blocked} onClick={openProgress}>Zmień postęp</button>}
      </div>
      {status === 'ACTIVE' && !readOnly && editingProgress && <form className="task-form challenge-progress-form" onSubmit={submit} noValidate>
        <label className="form-field"><span>Łączny wynik ({challenge.unit})</span>
          <input ref={progressInput} type="text" inputMode="decimal" value={value} disabled={blocked}
            onChange={event => { setValue(event.target.value); setInvalid('') }}
            aria-invalid={Boolean(invalid)} aria-describedby={`${progressId}-hint${invalid ? ` ${progressId}-error` : ''}`} />
        </label>
        <p id={`${progressId}-hint`} className="challenge-form-hint">Wpisz wynik od 0 do {quantity.format(challenge.target)}. Osiągnięcie celu zamknie wyzwanie i przyzna nagrodę.</p>
        {invalid && <p id={`${progressId}-error`} className="field-error" role="alert">{invalid}</p>}
        <div className="task-actions">
          <button type="submit" disabled={blocked}>{busy ? 'Zapisywanie…' : 'Zapisz postęp'}</button>
          <button type="button" className="secondary-button" disabled={blocked} onClick={closeProgress}>Anuluj</button>
        </div>
      </form>}
    </div>
    {noteOpen && task.description && <div id={noteId} className="challenge-card-note">
      {task.category && <CategoryCardDetail category={task.category} />}
      <p>{task.description}</p>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </li>
}
