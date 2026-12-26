/**
 * DayColumn — a single day column in the desktop week view.
 *
 * Renders the day header (weekday, day number, completion count), a
 * sortable vertical list of tasks, and an inline add-task input.
 * The column itself is a droppable target for cross-day drags.
 */

import { useDroppable } from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { AddTaskInput } from '~/components/AddTaskInput'
import { TaskCard } from '~/components/TaskCard'
import { formatDayNumber, WEEKDAY_SHORT } from '~/lib/date-utils'
import { parseDateString } from '~/services/recurrence'
import type { TaskDTO, DelegateAgentDTO } from '~/types/todo'

interface DayColumnProps {
  /** The date this column represents (YYYY-MM-DD). */
  date: string
  /** Whether this is today's column. */
  isToday: boolean
  /** Tasks for this day, sorted by position. */
  tasks: TaskDTO[]
  /** ID of the task currently being dragged (for ghost styling). */
  activeTaskId?: string | null
  onOpenTask: (task: TaskDTO) => void
  onToggleTask: (task: TaskDTO) => void
  onAddTask: (date: string, title: string) => void
  /** Configured delegate agents (enables quick-delegate on cards). */
  agents?: DelegateAgentDTO[]
  /** Called when the user delegates a task to an agent. */
  onDelegate?: (task: TaskDTO, agentId: string, instructions?: string) => void
}

export function DayColumn({
  date,
  isToday,
  tasks,
  activeTaskId,
  onOpenTask,
  onToggleTask,
  onAddTask,
  agents,
  onDelegate,
}: DayColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: `day-${date}`,
    data: { type: 'day', date },
  })

  const parsed = parseDateString(date)
  const weekday = WEEKDAY_SHORT[(parsed.getUTCDay() + 6) % 7]
  const dayNumber = formatDayNumber(date)
  const completedCount = tasks.filter((t) => t.completed).length

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col flex-1 min-w-0 border-r border-[var(--color-border)] last:border-r-0 ${
        isToday ? 'bg-[var(--color-overlay)]' : ''
      } ${isOver ? 'bg-[var(--color-surface-raised)]' : ''} transition-colors`}
    >
      {/* Column header */}
      <div className="flex items-center justify-between px-3 py-3 border-b border-[var(--color-border)] shrink-0">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[var(--color-fg-muted)]">
            {weekday}
          </span>
          <span
            className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums ${
              isToday
                ? 'bg-[var(--color-fg)] text-[var(--color-bg)]'
                : 'text-[var(--color-fg)]'
            }`}
          >
            {dayNumber}
          </span>
        </div>
        {tasks.length > 0 && (
          <span className="text-xs text-[var(--color-muted)] tabular-nums">
            {completedCount}/{tasks.length}
          </span>
        )}
      </div>

      {/* Task list */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1.5 min-h-0">
        <SortableContext
          items={tasks.map((t) => t.id)}
          strategy={verticalListSortingStrategy}
        >
          {tasks.map((task) => (
            <TaskCard
              key={task.id}
              task={task}
              onOpen={onOpenTask}
              onToggle={onToggleTask}
              isDragging={activeTaskId === task.id}
              agents={agents}
              onDelegate={onDelegate}
            />
          ))}
        </SortableContext>
      </div>

      {/* Add task input */}
      <div className="px-2 pb-2 shrink-0">
        <AddTaskInput onAdd={(title) => onAddTask(date, title)} />
      </div>
    </div>
  )
}
