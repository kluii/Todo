/**
 * MobileWeekView — vertical full-scroll week view for < md screens.
 *
 * Renders a sticky week navigation bar and a vertical stack of day
 * sections (Monday -> Sunday). Each day is a bordered card with a bold
 * header. No touch drag-and-drop — tasks expose a quick-action menu
 * (Tomorrow, Move to date, Move up, Move down, Delete) instead.
 */

import { useEffect, useState } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  CalendarDays,
  Eye,
  EyeOff,
  Trash2,
  X,
  Send,
} from 'lucide-react'
import { AddTaskInput } from '~/components/AddTaskInput'
import { TaskCard } from '~/components/TaskCard'
import { ConfirmDialog, Modal } from '~/components/Modal'
import { DelegateForm } from '~/components/DelegateForm'
import {
  filterPastDays,
  formatDayNumber,
  formatWeekRange,
  getWeekDays,
  shiftWeek,
  todayString,
  WEEKDAY_LONG,
} from '~/lib/date-utils'
import { parseDateString, formatDateString } from '~/services/recurrence'
import { compareRanks } from '~/services/lexorank'
import type { TaskDTO, DelegateAgentDTO } from '~/types/todo'

interface MobileWeekViewProps {
  /** Monday of the displayed week (YYYY-MM-DD). */
  weekStart: string
  /** All tasks for the week. */
  tasks: TaskDTO[]
  onWeekChange: (newWeekStart: string) => void
  onOpenTask: (task: TaskDTO) => void
  onToggleTask: (task: TaskDTO) => void
  onAddTask: (date: string, title: string) => void
  onMoveToDate: (taskId: string, newDate: string) => void
  onMoveRelative: (
    taskId: string,
    direction: 'up' | 'down',
    date: string,
  ) => void
  onDeleteTask: (taskId: string) => void
  /** Configured delegate agents (enables the Delegate menu item). */
  agents?: DelegateAgentDTO[]
  /** Called when the user delegates a task to an agent. */
  onDelegate?: (task: TaskDTO, agentId: string, instructions?: string) => void
}

export function MobileWeekView({
  weekStart,
  tasks,
  onWeekChange,
  onOpenTask,
  onToggleTask,
  onAddTask,
  onMoveToDate,
  onMoveRelative,
  onDeleteTask,
  agents,
  onDelegate,
}: MobileWeekViewProps) {
  const days = getWeekDays(weekStart)
  const today = todayString()

  // Quick-action menu state.
  const [menuTask, setMenuTask] = useState<TaskDTO | null>(null)
  const [datePickerTask, setDatePickerTask] = useState<TaskDTO | null>(null)
  const [pickerDate, setPickerDate] = useState('')
  const [deleteTask, setDeleteTask] = useState<TaskDTO | null>(null)
  const [delegateTask, setDelegateTask] = useState<TaskDTO | null>(null)
  const [showPastDays, setShowPastDays] = useState(false)

  useEffect(() => {
    setShowPastDays(false)
  }, [weekStart])

  const pastDayCount = days.filter((date) => date < today).length
  const visibleDays = filterPastDays(days, today, showPastDays)

  const changeWeek = (newWeekStart: string) => {
    setShowPastDays(false)
    onWeekChange(newWeekStart)
  }

  const tasksByDay = (date: string) =>
    tasks
      .filter((t) => t.scheduledDate === date)
      .sort((a, b) => compareRanks(a.position, b.position))

  const handleTomorrow = (task: TaskDTO) => {
    const d = parseDateString(task.scheduledDate)
    d.setUTCDate(d.getUTCDate() + 1)
    onMoveToDate(task.id, formatDateString(d))
    setMenuTask(null)
  }

  const openDatePicker = (task: TaskDTO) => {
    setPickerDate(task.scheduledDate)
    setDatePickerTask(task)
    setMenuTask(null)
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Sticky week bar */}
      <div className="sticky top-14 z-30 flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-bg)]/95 backdrop-blur-md px-4 py-2.5">
        <button
          type="button"
          onClick={() => changeWeek(shiftWeek(weekStart, -1))}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
          aria-label="Previous week"
        >
          <ChevronLeft size={18} />
        </button>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => changeWeek(getWeekDays(today)[0])}
            className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-semibold text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
          >
            Today
          </button>
          <span className="text-sm font-medium text-[var(--color-fg-muted)] tabular-nums">
            {formatWeekRange(weekStart)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => changeWeek(shiftWeek(weekStart, 1))}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--color-border)] text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
          aria-label="Next week"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Day sections */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {visibleDays.map((date) => {
          const dayTasks = tasksByDay(date)
          const completedCount = dayTasks.filter((t) => t.completed).length
          const isToday = date === today
          const parsed = parseDateString(date)
          const idx = (parsed.getUTCDay() + 6) % 7

          return (
            <section
              key={date}
              className={`rounded-xl border bg-[var(--color-surface)] ${
                isToday
                  ? 'border-[var(--color-border-strong)]'
                  : 'border-[var(--color-border)]'
              }`}
            >
              {/* Day header */}
              <header className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`flex h-10 w-10 items-center justify-center rounded-lg text-lg font-bold tabular-nums ${
                      isToday
                        ? 'bg-[var(--color-fg)] text-[var(--color-bg)]'
                        : 'bg-[var(--color-surface-raised)] text-[var(--color-fg)]'
                    }`}
                  >
                    {formatDayNumber(date)}
                  </span>
                  <span className="text-sm font-semibold text-[var(--color-fg)]">
                    {WEEKDAY_LONG[idx]}
                  </span>
                </div>
                {dayTasks.length > 0 && (
                  <span className="text-sm text-[var(--color-muted)] tabular-nums">
                    {completedCount}/{dayTasks.length}
                  </span>
                )}
              </header>

              {/* Task list */}
              <div className="px-3 py-2 space-y-1.5">
                {dayTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    dragDisabled
                    onOpen={onOpenTask}
                    onToggle={onToggleTask}
                    onQuickAction={(t) => setMenuTask(t)}
                  />
                ))}
                {dayTasks.length === 0 && (
                  <p className="px-2 py-3 text-center text-xs text-[var(--color-muted)]">
                    No tasks
                  </p>
                )}
              </div>

              {/* Add task */}
              <div className="px-3 pb-3">
                <AddTaskInput onAdd={(title) => onAddTask(date, title)} />
              </div>
            </section>
          )
        })}
        {pastDayCount > 0 && (
          <div className="flex justify-center py-3">
            <button
              type="button"
              onClick={() => setShowPastDays((show) => !show)}
              aria-pressed={showPastDays}
              className="flex items-center gap-1.5 text-xs text-[var(--color-muted)] hover:text-[var(--color-fg)] transition-colors"
            >
              {showPastDays ? (
                <EyeOff size={14} aria-hidden="true" />
              ) : (
                <Eye size={14} aria-hidden="true" />
              )}
              {showPastDays ? 'Hide past days' : `Show past days (${pastDayCount})`}
            </button>
          </div>
        )}
      </div>

      {/* Quick-action menu */}
      {menuTask && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Task actions"
        >
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setMenuTask(null)}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-sm rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-surface)] py-2 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-2.5 mb-1">
              <p className="text-sm font-medium text-[var(--color-fg)] truncate pr-4">
                {menuTask.title}
              </p>
              <button
                type="button"
                onClick={() => setMenuTask(null)}
                className="rounded-md p-1 text-[var(--color-muted)] hover:text-[var(--color-fg)] transition-colors"
                aria-label="Close menu"
              >
                <X size={16} />
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleTomorrow(menuTask)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
            >
              <ArrowRight size={16} />
              Tomorrow
            </button>
            <button
              type="button"
              onClick={() => openDatePicker(menuTask)}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
            >
              <CalendarDays size={16} />
              Move to date…
            </button>
            <button
              type="button"
              onClick={() => {
                onMoveRelative(menuTask.id, 'up', menuTask.scheduledDate)
                setMenuTask(null)
              }}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
            >
              <ArrowUp size={16} />
              Move up
            </button>
            <button
              type="button"
              onClick={() => {
                onMoveRelative(menuTask.id, 'down', menuTask.scheduledDate)
                setMenuTask(null)
              }}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
            >
              <ArrowDown size={16} />
              Move down
            </button>
            {agents && agents.length > 0 && !menuTask.delegationStatus && onDelegate && (
              <button
                type="button"
                onClick={() => {
                  setDelegateTask(menuTask)
                  setMenuTask(null)
                }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
              >
                <Send size={16} />
                Delegate to…
              </button>
            )}
            <div className="my-1 border-t border-[var(--color-border)]" />
            <button
              type="button"
              onClick={() => {
                setDeleteTask(menuTask)
                setMenuTask(null)
              }}
              className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-600/10 transition-colors"
            >
              <Trash2 size={16} />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Date picker dialog */}
      {datePickerTask && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Move to date"
        >
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setDatePickerTask(null)}
            aria-hidden="true"
          />
          <div className="relative w-full max-w-sm rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-5 shadow-2xl">
            <h3 className="mb-4 text-base font-semibold text-[var(--color-fg)]">
              Move to date
            </h3>
            <input
              type="date"
              value={pickerDate}
              onChange={(e) => setPickerDate(e.target.value)}
              className="w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] outline-none focus:border-[var(--color-fg-muted)] transition-colors"
              autoFocus
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDatePickerTask(null)}
                className="rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (pickerDate) {
                    onMoveToDate(datePickerTask.id, pickerDate)
                  }
                  setDatePickerTask(null)
                }}
                disabled={!pickerDate}
                className="rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                Move
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delegate dialog */}
      <Modal
        open={!!delegateTask}
        onClose={() => setDelegateTask(null)}
        title="Delegate task"
        maxWidth="max-w-sm"
      >
        {delegateTask && agents && onDelegate && (
          <DelegateForm
            agents={agents}
            idPrefix="mobile-delegate"
            onSubmit={(agentId, instructions) => {
              onDelegate(delegateTask, agentId, instructions)
              setDelegateTask(null)
            }}
            onCancel={() => setDelegateTask(null)}
          />
        )}
      </Modal>

      {/* Delete confirmation */}
      <ConfirmDialog
        open={!!deleteTask}
        onClose={() => setDeleteTask(null)}
        onConfirm={() => {
          if (deleteTask) onDeleteTask(deleteTask.id)
        }}
        title="Delete task"
        message={
          deleteTask
            ? `Delete "${deleteTask.title}"? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
      />
    </div>
  )
}
