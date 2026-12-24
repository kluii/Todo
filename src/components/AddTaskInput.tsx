/**
 * AddTaskInput — inline "+ Add task" input at the bottom of each day
 * column. Press Enter to create immediately with optimistic update.
 * Escape clears and blurs.
 */

import { useState } from 'react'
import { Plus } from 'lucide-react'

interface AddTaskInputProps {
  /** Called with the trimmed title when Enter is pressed. */
  onAdd: (title: string) => void
  /** Placeholder text. */
  placeholder?: string
}

export function AddTaskInput({
  onAdd,
  placeholder = 'Add task',
}: AddTaskInputProps) {
  const [value, setValue] = useState('')
  const [focused, setFocused] = useState(false)

  const handleSubmit = () => {
    const trimmed = value.trim()
    if (!trimmed) return
    onAdd(trimmed)
    setValue('')
  }

  return (
    <div
      className={`flex items-center gap-2 rounded-lg border px-3 py-2 transition-colors ${
        focused
          ? 'border-[var(--color-border-strong)] bg-[var(--color-surface)]'
          : 'border-transparent hover:border-[var(--color-border)]'
      }`}
    >
      <Plus
        size={15}
        className="shrink-0 text-[var(--color-muted)]"
        aria-hidden="true"
      />
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false)
          if (!value.trim()) setValue('')
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            handleSubmit()
          }
          if (e.key === 'Escape') {
            setValue('')
            e.currentTarget.blur()
          }
        }}
        placeholder={placeholder}
        className="w-full bg-transparent text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none"
        aria-label={placeholder}
      />
    </div>
  )
}
