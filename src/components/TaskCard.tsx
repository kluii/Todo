/**
 * TaskCard — a single task row within a day column.
 *
 * Renders a tactile checkbox, title (strikethrough when completed), and
 * subtle badges for notes, recurrence, and MCP origin. On desktop, wraps
 * in `useSortable` for drag-and-drop. Clicking the title opens the detail
 * drawer.
 */

import { type KeyboardEvent, useState } from 'react'
import { useSortable, defaultAnimateLayoutChanges } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Check,
  FileText,
  Repeat,
  Repeat1,
  CalendarDays,
  CalendarRange,
  MoreVertical,
  Send,
} from 'lucide-react'
import { DelegatePopover } from '~/components/DelegatePopover'
import { DelegationBadge } from '~/components/DelegationBadge'
import type { TaskDTO, RecurrenceRule, DelegateAgentDTO } from '~/types/todo'

/** Recurrence rule -> short label + icon. */
const RECURRENCE_META: Record<
  RecurrenceRule,
  { label: string; Icon: typeof Repeat }
> = {
  daily: { label: 'Daily', Icon: Repeat1 },
  weekdays: { label: 'Weekdays', Icon: CalendarDays },
  weekly: { label: 'Weekly', Icon: Repeat },
  monthly: { label: 'Monthly', Icon: CalendarRange },
}

interface TaskCardProps {
  task: TaskDTO
  /** Whether drag-and-drop is enabled (desktop only). */
  dragDisabled?: boolean
  /** Called when the task title/row is clicked (opens detail drawer). */
  onOpen: (task: TaskDTO) => void
  /** Called when the checkbox is toggled. */
  onToggle: (task: TaskDTO) => void
  /** Whether this task is currently being dragged (ghost styling). */
  isDragging?: boolean
  /** Optional quick-action menu trigger (mobile). */
  onQuickAction?: (task: TaskDTO) => void
  /** Configured delegate agents (enables the quick-delegate action). */
  agents?: DelegateAgentDTO[]
  /** Called when the user delegates this task to an agent. */
  onDelegate?: (task: TaskDTO, agentId: string, instructions?: string) => void
}

export function TaskCard({
  task,
  dragDisabled = false,
  onOpen,
  onToggle,
  isDragging = false,
  onQuickAction,
  agents,
  onDelegate,
}: TaskCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: sortableIsDragging,
  } = useSortable({
    id: task.id,
    data: { type: 'task', task },
    disabled: dragDisabled,
    animateLayoutChanges: (args) =>
      args.isSorting || args.wasDragging
        ? false
        : defaultAnimateLayoutChanges(args),
  })

  const dragging = isDragging || sortableIsDragging

  // Quick-delegate popover anchor (desktop only).
  const [delegateAnchor, setDelegateAnchor] = useState<{
    rect: DOMRect
    el: HTMLElement
  } | null>(null)

  const canDelegate =
    !onQuickAction &&
    !!onDelegate &&
    !!agents &&
    agents.length > 0 &&
    !task.delegationStatus

  const handleDelegateClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation()
    if (delegateAnchor) {
      setDelegateAnchor(null)
    } else {
      setDelegateAnchor({
        rect: e.currentTarget.getBoundingClientRect(),
        el: e.currentTarget,
      })
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' && !dragging) {
      e.preventDefault()
      onOpen(task)
      return
    }
    listeners?.onKeyDown?.(e)
  }

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const recurrence = task.recurrenceRule
    ? RECURRENCE_META[task.recurrenceRule]
    : null

  // Ghost placeholder while dragging.
  if (dragging) {
    return (
      <div
        ref={setNodeRef}
        style={style}
        className="rounded-lg border-2 border-dashed border-[var(--color-border-strong)] bg-[var(--color-overlay)] min-h-[44px]"
        aria-hidden="true"
      />
    )
  }

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onKeyDown={handleKeyDown}
      className={`group flex items-start gap-2.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 hover:border-[var(--color-border-strong)] transition-[border-color] ${
        dragDisabled ? '' : 'cursor-grab active:cursor-grabbing'
      }`}
    >
      {/* Tactile checkbox */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onToggle(task)
        }}
        onKeyDown={(e) => e.stopPropagation()}
        aria-label={task.completed ? 'Mark as not completed' : 'Mark as completed'}
        aria-pressed={task.completed}
        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
          task.completed
            ? 'border-[var(--color-fg)] bg-[var(--color-fg)] text-[var(--color-bg)]'
            : 'border-[var(--color-border-strong)] text-transparent hover:border-[var(--color-fg-muted)]'
        }`}
      >
        <Check size={12} strokeWidth={3} />
      </button>

      {/* Title + badges */}
      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={() => onOpen(task)}
          className={`block w-full text-left text-sm leading-snug transition-colors ${
            task.completed
              ? 'text-[var(--color-muted)] line-through'
              : 'text-[var(--color-fg)] hover:text-[var(--color-fg-muted)]'
          }`}
        >
          {task.title}
        </button>

        {/* Badges row */}
        {(task.notes ||
          recurrence ||
          task.createdViaMcp ||
          task.delegationStatus) && (
          <div className="mt-1.5 flex items-center gap-2 flex-wrap">
            {task.notes && (
              <span
                className="flex items-center gap-1 text-xs text-[var(--color-muted)]"
                title="Has notes"
              >
                <FileText size={12} />
              </span>
            )}
            {recurrence && (
              <span
                className="flex items-center gap-1 text-xs text-[var(--color-muted)]"
                title={`Repeats ${recurrence.label.toLowerCase()}`}
              >
                <recurrence.Icon size={12} />
                <span>{recurrence.label}</span>
              </span>
            )}
            {task.createdViaMcp && (
              <span className="rounded border border-[var(--color-border-strong)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--color-fg-muted)] select-none">
                MCP
              </span>
            )}
            <DelegationBadge task={task} />
          </div>
        )}
      </div>

      {/* Quick-delegate action (desktop, hover-revealed) */}
      {canDelegate && (
        <button
          type="button"
          onClick={handleDelegateClick}
          onKeyDown={(e) => e.stopPropagation()}
          className="mt-0.5 shrink-0 rounded-md p-1 text-[var(--color-muted)] opacity-0 group-hover:opacity-100 focus:opacity-100 hover:text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-[opacity,color,background-color]"
          aria-label={`Delegate "${task.title}" to an agent`}
        >
          <Send size={15} />
        </button>
      )}

      {/* Quick-action trigger (mobile) */}
      {onQuickAction && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onQuickAction(task)
          }}
          onKeyDown={(e) => e.stopPropagation()}
          className="mt-0.5 shrink-0 rounded-md p-1 text-[var(--color-muted)] hover:text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
          aria-label="Task actions"
        >
          <MoreVertical size={16} />
        </button>
      )}

      {/* Quick-delegate popover (portaled to body) */}
      {delegateAnchor && onDelegate && agents && (
        <DelegatePopover
          agents={agents}
          anchorRect={delegateAnchor.rect}
          anchorEl={delegateAnchor.el}
          onDelegate={(agentId, instructions) => {
            setDelegateAnchor(null)
            onDelegate(task, agentId, instructions)
          }}
          onClose={() => setDelegateAnchor(null)}
        />
      )}
    </div>
  )
}

/**
 * Overlay variant of the task card — rendered inside DragOverlay while
 * dragging. Has elevation: scale, slight rotation, crisp shadow.
 */
export function TaskCardOverlay({ task }: { task: TaskDTO }) {
  const recurrence = task.recurrenceRule
    ? RECURRENCE_META[task.recurrenceRule]
    : null

  return (
    <div className="w-[240px] rotate-[1.5deg] scale-[1.02] rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-surface)] px-3 py-2.5 shadow-2xl">
      <div className="flex items-start gap-2.5">
        <div
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
            task.completed
              ? 'border-[var(--color-fg)] bg-[var(--color-fg)] text-[var(--color-bg)]'
              : 'border-[var(--color-border-strong)] text-transparent'
          }`}
        >
          <Check size={12} strokeWidth={3} />
        </div>
        <div className="flex-1 min-w-0">
          <p
            className={`text-sm leading-snug ${
              task.completed
                ? 'text-[var(--color-muted)] line-through'
                : 'text-[var(--color-fg)]'
            }`}
          >
            {task.title}
          </p>
          {(task.notes || recurrence || task.createdViaMcp) && (
            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
              {task.notes && (
                <FileText size={12} className="text-[var(--color-muted)]" />
              )}
              {recurrence && (
                <span className="flex items-center gap-1 text-xs text-[var(--color-muted)]">
                  <recurrence.Icon size={12} />
                  <span>{recurrence.label}</span>
                </span>
              )}
              {task.createdViaMcp && (
                <span className="rounded border border-[var(--color-border-strong)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--color-fg-muted)]">
                  MCP
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
