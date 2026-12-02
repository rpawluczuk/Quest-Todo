import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, X } from 'lucide-react'
import type { Task, ChallengeInput } from '../types/Task'
import { challengeDraft, challengeInput, validateChallenge, type ChallengeDraft, type ChallengeErrors } from '../challenge'
import { habitToday } from '../weekDates'
import TaskNoteField from './TaskNoteField'
import SingleGoalPicker from './SingleGoalPicker'
import CategoryPicker from './CategoryPicker'
import CategoryCreateForm from './CategoryCreateForm'
import DiscardTaskChangesDialog from './DiscardTaskChangesDialog'

export default function ChallengeForm({ task, onSave, onCancel, initialGoalId = null }: {
  readonly task?: Task
  readonly onSave: (input: ChallengeInput) => Promise<void>
  readonly onCancel: () => void
  readonly initialGoalId?: number | null
}) {
  const [initial] = useState(() => ({ ...challengeDraft(task), goalId: task ? task.goalId : initialGoalId }))
  const [draft, setDraft] = useState(initial)
  const [errors, setErrors] = useState<ChallengeErrors>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [discard, setDiscard] = useState(false)
  const [categoryView, setCategoryView] = useState(false)
  const [categorySaving, setCategorySaving] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const prefix = useId()
  const started = Boolean(task?.challenge && habitToday() >= task.challenge.startDate)
  const dirty = Object.keys(initial).some(key => draft[key as keyof ChallengeDraft] !== initial[key as keyof ChallengeDraft])

  useEffect(() => {
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const element = dialog.current
    element?.showModal()
    return () => { element?.close(); requestAnimationFrame(() => { if (trigger?.isConnected) trigger.focus() }) }
  }, [])

  useEffect(() => {
    if (!categoryView) {
      const frame = requestAnimationFrame(() => dialog.current?.querySelector<HTMLInputElement>('input')?.focus())
      return () => cancelAnimationFrame(frame)
    }
  }, [categoryView])

  function change<K extends keyof ChallengeDraft>(key: K, value: ChallengeDraft[K]) {
    setDraft(current => ({ ...current, [key]: value }))
    setErrors(current => ({ ...current, [key]: undefined }))
  }

  function requestClose() {
    if (savingRef.current || categorySaving) return
    if (categoryView) setCategoryView(false)
    else if (dirty) setDiscard(true)
    else onCancel()
  }

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingRef.current) return
    const invalid = validateChallenge(draft, task)
    setErrors(invalid)
    setError('')
    if (Object.keys(invalid).length) {
      requestAnimationFrame(() => dialog.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus())
      return
    }
    savingRef.current = true
    setSaving(true)
    try { await onSave(challengeInput(draft)) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Nie udało się zapisać wyzwania. Spróbuj ponownie.') }
    finally { savingRef.current = false; setSaving(false) }
  }

  function field(key: 'title' | 'points' | 'target' | 'unit' | 'startDate' | 'endDate', label: string) {
    const isDate = key === 'startDate' || key === 'endDate'
    return <label className="form-field">
      <span>{label} <span className="required-field-marker" aria-hidden="true">*</span></span>
      <input type={isDate ? 'date' : key === 'points' ? 'number' : 'text'}
        value={draft[key]} disabled={saving || (key === 'startDate' && started)}
        inputMode={key === 'target' ? 'decimal' : undefined}
        min={key === 'points' ? 1 : key === 'endDate' ? (draft.startDate > habitToday() ? draft.startDate : habitToday()) : undefined}
        max={key === 'points' ? 1000 : undefined} step={key === 'points' ? 1 : undefined}
        maxLength={key === 'unit' ? 80 : undefined}
        placeholder={key === 'unit' ? 'np. lekcje' : undefined}
        required aria-invalid={Boolean(errors[key])} aria-describedby={errors[key] ? `${prefix}-${key}` : undefined}
        onChange={event => change(key, event.target.value)} />
      {errors[key] && <span id={`${prefix}-${key}`} className="field-error" role="alert">{errors[key]}</span>}
    </label>
  }

  return createPortal(<>
    <dialog ref={dialog} className="password-dialog change-password-dialog create-task-dialog challenge-dialog"
      aria-labelledby={titleId} aria-busy={saving || categorySaving}
      onCancel={event => { event.preventDefault(); requestClose() }}>
      {categoryView ? <>
        <div className="create-task-dialog-category-header">
          <button type="button" className="create-task-dialog-back" aria-label="Wróć do wyzwania"
            disabled={categorySaving} onClick={() => setCategoryView(false)}><ArrowLeft size={20} /></button>
          <h2 id={titleId}>Nowa kategoria</h2>
        </div>
        <CategoryCreateForm className="category-create-dialog-form" popoverAppearance
          onCreated={category => { change('categoryId', category.id); setCategoryView(false) }}
          onCancel={() => setCategoryView(false)} onBusyChange={setCategorySaving} />
      </> : <>
        <button type="button" className="password-dialog-close" aria-label="Zamknij formularz" disabled={saving}
          onClick={requestClose}><X size={20} /></button>
        <h2 id={titleId}>{task ? 'Edytuj wyzwanie' : 'Nowe wyzwanie'}</h2>
        <form className="task-form task-details-form challenge-form" onSubmit={submit} noValidate>
          {field('title', 'Nazwa wyzwania')}
          {field('points', 'Punkty za ukończenie')}
          <div className="challenge-form-pair">
            {field('target', 'Cel ilościowy')}{field('unit', 'Jednostka')}
          </div>
          <div className="challenge-form-pair">
            {field('startDate', 'Od')}{field('endDate', 'Do')}
          </div>
          <CategoryPicker selectedId={draft.categoryId} onChange={value => change('categoryId', value)}
            disabled={saving} integratedCreateAction showOptionalLabel={false} onCreateRequest={() => setCategoryView(true)} />
          <SingleGoalPicker selectedId={draft.goalId} onChange={value => change('goalId', value)} disabled={saving} />
          <TaskNoteField value={draft.description} disabled={saving} initiallyExpanded={Boolean(initial.description.trim())}
            onChange={event => change('description', event.target.value)} />
          <p className="challenge-form-hint">Pełna nagroda za osiągnięcie celu do końca ostatniego dnia. Po terminie postęp zostaje zamknięty.</p>
          <div className="task-actions">
            <button type="submit" disabled={saving}>{saving ? 'Zapisywanie…' : task ? 'Zapisz zmiany' : 'Utwórz wyzwanie'}</button>
            <button type="button" className="secondary-button" disabled={saving} onClick={requestClose}>Anuluj</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
        </form>
      </>}
    </dialog>
    {discard && <DiscardTaskChangesDialog onContinue={() => setDiscard(false)} onDiscard={onCancel} />}
  </>, document.body)
}
