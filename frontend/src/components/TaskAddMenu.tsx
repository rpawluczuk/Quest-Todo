import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { CheckSquare, Plus, Swords } from 'lucide-react'
import './TaskAddMenu.css'

export default function TaskAddMenu({ target, disabled, onTask, onChallenge }: {
  readonly target: 'focus' | 'backlog'
  readonly disabled: boolean
  readonly onTask: (trigger: HTMLButtonElement) => void
  readonly onChallenge: () => void
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const firstItem = useRef(0)
  const id = useId()
  const visible = open && !disabled
  const label = target === 'focus' ? 'Dodaj do priorytetów' : 'Dodaj do pozostałych zadań'

  useEffect(() => {
    if (!visible) return
    menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')[firstItem.current]?.focus()
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [visible])

  function close(restoreFocus = false) {
    setOpen(false)
    if (restoreFocus) trigger.current?.focus()
  }

  function select(kind: 'task' | 'challenge') {
    close(true)
    if (kind === 'task' && trigger.current) onTask(trigger.current)
    else if (kind === 'challenge') onChallenge()
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    let next: number
    switch (event.key) {
      case 'ArrowDown': next = (index + 1) % items.length; break
      case 'ArrowUp': next = (index - 1 + items.length) % items.length; break
      case 'Home': next = 0; break
      case 'End': next = items.length - 1; break
      case 'Escape': event.preventDefault(); event.stopPropagation(); close(true); return
      case 'Tab': close(true); return
      default: return
    }
    event.preventDefault()
    items[next]?.focus()
  }

  return <div ref={root} className="task-add" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) close()
  }}>
    <button ref={trigger} type="button" className="secondary-button task-add-trigger" aria-label={label}
      disabled={disabled} aria-haspopup="menu" aria-expanded={visible} aria-controls={visible ? id : undefined}
      onClick={() => { firstItem.current = 0; setOpen(current => !current) }}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          firstItem.current = event.key === 'ArrowUp' ? 1 : 0
          setOpen(true)
        }
      }}>
      <Plus size={16} aria-hidden="true" />Dodaj
    </button>
    {visible && <div ref={menu} className="task-add-menu" role="menu" id={id} aria-label={label} onKeyDown={navigate}>
      <button type="button" role="menuitem" tabIndex={-1} onClick={() => select('task')}>
        <CheckSquare size={19} aria-hidden="true" /><span><strong>Zadanie</strong><small>Pojedyncza rzecz do zrobienia</small></span>
      </button>
      <button type="button" role="menuitem" tabIndex={-1} onClick={() => select('challenge')}>
        <Swords size={19} aria-hidden="true" /><span><strong>Wyzwanie</strong><small>Mierzalny cel w określonym czasie</small></span>
      </button>
    </div>}
  </div>
}
