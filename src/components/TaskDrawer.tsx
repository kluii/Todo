/**
 * TaskDrawer — detail modal for editing a single task.
 *
 * Edit title, Markdown notes (safe react-markdown preview, no raw HTML),
 * scheduled date, recurrence rule, completion toggle, and delete.
 * Date changes go through the move endpoint; field edits through PATCH.
 */

import { useState, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import { Link } from '@tanstack/react-router'
import {
  Trash2,
  Eye,
  Pencil,
  Check,
  CalendarDays,
  Repeat,
  Send,
  RotateCcw,
} from 'lucide-react'
import { Modal, ConfirmDialog } from '~/components/Modal'
import { DelegateForm } from '~/components/DelegateForm'
import { DelegationBadge } from '~/components/DelegationBadge'
import type {
  TaskDTO,
  RecurrenceRule,
  DelegateAgentDTO,
} from '~/types/todo'

interface TaskDrawerProps {
  /** The task being edited, or null when closed. */
  task: TaskDTO | null
  onClose: () => void
  /** Save title/notes/recurrence changes. */
  onSave: (
    taskId: string,
    patch: {
      title?: string
      notes?: string
      recurrence_rule?: RecurrenceRule | null
    },
  ) => void
  /** Change the scheduled date (uses the move endpoint). */
  onDateChange: (taskId: string, newDate: string) => void
  /** Toggle completion state. */
  onToggleComplete: (taskId: string, completed: boolean) => void
  /** Delete the task. */
  onDelete: (taskId: string) => void
  /** Whether a save is in flight. */
  isSaving?: boolean
  /** Configured delegate agents (enables the delegation section form). */
  agents?: DelegateAgentDTO[]
  /** Called when the user delegates (or retries) this task. */
  onDelegate?: (task: TaskDTO, agentId: string, instructions?: string) => void
  /** Whether a delegation request is in flight. */
  isDelegatePending?: boolean
}

const RECURRENCE_OPTIONS: {
  value: RecurrenceRule | ''
  label: string
}[] = [
  { value: '', label: 'None' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
]

export function TaskDrawer({
  task,
  onClose,
  onSave,
  onDateChange,
  onToggleComplete,
  onDelete,
  isSaving = false,
  agents,
  onDelegate,
  isDelegatePending = false,
}: TaskDrawerProps) {
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [recurrence, setRecurrence] = useState<RecurrenceRule | ''>('')
  const [date, setDate] = useState('')
  const [notesMode, setNotesMode] = useState<'edit' | 'preview'>('edit')
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Hydrate local state when a new task is opened.
  useEffect(() => {
    if (task) {
      setTitle(task.title)
      setNotes(task.notes)
      setRecurrence(task.recurrenceRule ?? '')
      setDate(task.scheduledDate)
      setNotesMode('edit')
      setConfirmDelete(false)
    }
  }, [task?.id])

  if (!task) return null

  const handleSave = () => {
    const trimmedTitle = title.trim()
    if (!trimmedTitle) return

    const patch: {
      title?: string
      notes?: string
      recurrence_rule?: RecurrenceRule | null
    } = {}
    if (trimmedTitle !== task.title) patch.title = trimmedTitle
    if (notes !== task.notes) patch.notes = notes
    const newRecurrence = recurrence === '' ? null : recurrence
    if (newRecurrence !== task.recurrenceRule) {
      patch.recurrence_rule = newRecurrence
    }

    if (Object.keys(patch).length > 0) {
      onSave(task.id, patch)
    }
    if (date !== task.scheduledDate) {
      onDateChange(task.id, date)
    }
    onClose()
  }

  const inputClass =
    'w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)] transition-colors'

  return (
    <>
      <Modal
        open={!!task}
        onClose={onClose}
        title="Task details"
        maxWidth="max-w-xl"
        footer={
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/40 px-3 py-2 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white hover:border-red-600 transition-colors"
            >
              <Trash2 size={15} />
              Delete
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || !title.trim()}
                className="rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {isSaving ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        }
      >
        <div className="space-y-5">
          {/* Completion toggle */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <button
              type="button"
              onClick={() => onToggleComplete(task.id, !task.completed)}
              aria-pressed={task.completed}
              className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                task.completed
                  ? 'border-[var(--color-fg)] bg-[var(--color-fg)] text-[var(--color-bg)]'
                  : 'border-[var(--color-border-strong)] text-transparent hover:border-[var(--color-fg-muted)]'
              }`}
            >
              <Check size={12} strokeWidth={3} />
            </button>
            <span className="text-sm text-[var(--color-fg-muted)]">
              {task.completed ? 'Completed' : 'Mark as completed'}
            </span>
          </label>

          {/* Title */}
          <div>
            <label
              htmlFor="task-title"
              className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
            >
              Title
            </label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
              maxLength={500}
            />
          </div>

          {/* Date */}
          <div>
            <label
              htmlFor="task-date"
              className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-[var(--color-fg)]"
            >
              <CalendarDays size={14} className="text-[var(--color-muted)]" />
              Date
            </label>
            <input
              id="task-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className={inputClass}
            />
          </div>

          {/* Recurrence */}
          <div>
            <label
              htmlFor="task-recurrence"
              className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-[var(--color-fg)]"
            >
              <Repeat size={14} className="text-[var(--color-muted)]" />
              Recurrence
            </label>
            <select
              id="task-recurrence"
              value={recurrence}
              onChange={(e) =>
                setRecurrence(e.target.value as RecurrenceRule | '')
              }
              className={inputClass}
            >
              {RECURRENCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Notes with Markdown preview */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="task-notes"
                className="text-sm font-medium text-[var(--color-fg)]"
              >
                Notes
              </label>
              <div className="flex items-center gap-1 rounded-lg border border-[var(--color-border)] p-0.5">
                <button
                  type="button"
                  onClick={() => setNotesMode('edit')}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    notesMode === 'edit'
                      ? 'bg-[var(--color-surface-raised)] text-[var(--color-fg)]'
                      : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]'
                  }`}
                >
                  <Pencil size={12} />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setNotesMode('preview')}
                  className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    notesMode === 'preview'
                      ? 'bg-[var(--color-surface-raised)] text-[var(--color-fg)]'
                      : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]'
                  }`}
                >
                  <Eye size={12} />
                  Preview
                </button>
              </div>
            </div>

            {notesMode === 'edit' ? (
              <textarea
                id="task-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={6}
                placeholder="Add notes in Markdown…"
                className={`${inputClass} resize-y font-mono text-xs leading-relaxed`}
              />
            ) : (
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3 min-h-[120px]">
                {notes.trim() ? (
                  <div className="prose-sm">
                    <ReactMarkdown>{notes}</ReactMarkdown>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--color-muted)]">
                    No notes yet.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Delegation */}
          <div className="border-t border-[var(--color-border)] pt-5">
            <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold text-[var(--color-fg)]">
              <Send size={14} className="text-[var(--color-muted)]" />
              Delegation
            </h3>

            {task.delegationStatus ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[var(--color-fg)]">
                    {task.delegateAgentName ?? 'Agent'}
                  </span>
                  <DelegationBadge task={task} />
                </div>

                {task.delegatedAt && (
                  <p className="text-xs text-[var(--color-muted)] tabular-nums">
                    Delegated {new Date(task.delegatedAt).toLocaleString()}
                  </p>
                )}

                {task.delegationInstructions && (
                  <div>
                    <p className="mb-1 text-xs font-medium text-[var(--color-fg-muted)]">
                      Instructions
                    </p>
                    <p className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-fg-muted)] whitespace-pre-wrap">
                      {task.delegationInstructions}
                    </p>
                  </div>
                )}

                {task.delegationSummary && (
                  <div>
                    <p className="mb-1 text-xs font-medium text-[var(--color-fg-muted)]">
                      Summary
                    </p>
                    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-4 py-3">
                      <div className="prose-sm">
                        <ReactMarkdown>{task.delegationSummary}</ReactMarkdown>
                      </div>
                    </div>
                  </div>
                )}

                {task.delegationStatus === 'failed' &&
                  onDelegate &&
                  task.delegateAgentId && (
                    <button
                      type="button"
                      onClick={() =>
                        onDelegate(
                          task,
                          task.delegateAgentId as string,
                          task.delegationInstructions ?? undefined,
                        )
                      }
                      disabled={isDelegatePending}
                      className="flex items-center gap-1.5 rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] disabled:opacity-50 transition-colors"
                    >
                      <RotateCcw size={14} />
                      {isDelegatePending ? 'Retrying…' : 'Retry'}
                    </button>
                  )}
              </div>
            ) : agents && agents.length > 0 && onDelegate ? (
              <DelegateForm
                agents={agents}
                isPending={isDelegatePending}
                idPrefix="drawer-delegate"
                onSubmit={(agentId, instructions) =>
                  onDelegate(task, agentId, instructions)
                }
              />
            ) : (
              <p className="text-sm text-[var(--color-muted)]">
                Configure an agent in{' '}
                <Link
                  to="/settings"
                  className="text-[var(--color-fg-muted)] underline underline-offset-2 hover:text-[var(--color-fg)] transition-colors"
                >
                  Settings
                </Link>{' '}
                to delegate tasks.
              </p>
            )}
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        onConfirm={() => {
          onDelete(task.id)
          onClose()
        }}
        title="Delete task"
        message={`Delete "${task.title}"? This cannot be undone.`}
        confirmLabel="Delete"
      />
    </>
  )
}
