/**
 * WeekView — desktop 7-column week calendar with drag-and-drop.
 *
 * Provides the DndContext, sensors (Pointer + SafeKeyboard), collision
 * detection, and DragOverlay. Supports reordering within a day and
 * dragging tasks across days. Follows every DnD invariant in AGENT.md:
 * - Original container captured at onDragStart (ref, never mutated data)
 * - Synchronous optimistic setQueryData in onMutate before await cancel
 * - onDragCancel resets all drag state
 * - SafeKeyboardSensor ignores inputs/textareas/selects/contentEditable
 */

import { useState, useCallback, useRef } from 'react'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor as DndKitKeyboardSensor,
  useSensor,
  useSensors,
  closestCorners,
  pointerWithin,
  rectIntersection,
  type Activators,
  type CollisionDetection,
  type DragStartEvent,
  type DragEndEvent,
  type KeyboardSensorOptions,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { DayColumn } from '~/components/DayColumn'
import { TaskCardOverlay } from '~/components/TaskCard'
import { getWeekDays, todayString } from '~/lib/date-utils'
import { compareRanks } from '~/services/lexorank'
import type { TaskDTO, DelegateAgentDTO } from '~/types/todo'
import type { MoveTaskVars } from '~/hooks/use-tasks'

interface WeekViewProps {
  /** Monday of the displayed week (YYYY-MM-DD). */
  weekStart: string
  /** All tasks for the week. */
  tasks: TaskDTO[]
  onOpenTask: (task: TaskDTO) => void
  onToggleTask: (task: TaskDTO) => void
  onAddTask: (date: string, title: string) => void
  onMoveTask: (vars: MoveTaskVars) => void
  /** Configured delegate agents (enables quick-delegate on cards). */
  agents?: DelegateAgentDTO[]
  /** Called when the user delegates a task to an agent. */
  onDelegate?: (task: TaskDTO, agentId: string, instructions?: string) => void
}

/**
 * Custom collision detection: pointer-within first (magnetic feel),
 * then closestCorners, then rectIntersection as last resort.
 */
const collisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args)
  if (pointerCollisions.length > 0) return pointerCollisions
  const cornerCollisions = closestCorners(args)
  if (cornerCollisions.length > 0) return cornerCollisions
  return rectIntersection(args)
}

/**
 * KeyboardSensor subclass that refuses to activate when the event target
 * is an editable element (input, textarea, select, contentEditable).
 */
class SafeKeyboardSensor extends DndKitKeyboardSensor {
  static activators: Activators<KeyboardSensorOptions> = [
    {
      eventName: 'onKeyDown',
      handler: (event, options, context) => {
        const target = event.target as HTMLElement | null
        if (target) {
          const tag = target.tagName
          if (
            tag === 'INPUT' ||
            tag === 'TEXTAREA' ||
            tag === 'SELECT' ||
            target.isContentEditable
          ) {
            return false
          }
        }
        return DndKitKeyboardSensor.activators[0].handler(
          event,
          options,
          context,
        )
      },
    },
  ]
}

export function WeekView({
  weekStart,
  tasks,
  onOpenTask,
  onToggleTask,
  onAddTask,
  onMoveTask,
  agents,
  onDelegate,
}: WeekViewProps) {
  const [activeTask, setActiveTask] = useState<TaskDTO | null>(null)

  /**
   * The dragged task's original day, captured at drag start BEFORE any
   * optimistic update mutates the cache. Never read from `active.data.current`
   * in onDragEnd — that may already reflect the preview state.
   */
  const dragOriginRef = useRef<{ taskId: string; date: string } | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(SafeKeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const days = getWeekDays(weekStart)
  const today = todayString()

  const tasksByDay = useCallback(
    (date: string) =>
      tasks
        .filter((t) => t.scheduledDate === date)
        .sort((a, b) => compareRanks(a.position, b.position)),
    [tasks],
  )

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current
    if (data?.type === 'task') {
      const task = data.task as TaskDTO
      // Capture the ORIGINAL date now — the cache may be optimistically
      // updated during the drag, mutating active.data.current.
      dragOriginRef.current = { taskId: task.id, date: task.scheduledDate }
      setActiveTask(task)
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event

    // Capture origin BEFORE clearing state.
    const origin = dragOriginRef.current
    dragOriginRef.current = null
    setActiveTask(null)

    if (!over || !origin) return

    const activeData = active.data.current
    if (activeData?.type !== 'task') return

    const task = activeData.task as TaskDTO
    const fromDate = origin.date

    // Resolve target day and over task.
    let toDate: string
    let overTaskId: string | null = null

    const overData = over.data.current
    if (overData?.type === 'task') {
      const overTask = overData.task as TaskDTO
      toDate = overTask.scheduledDate
      overTaskId = overTask.id
    } else if (overData?.type === 'day') {
      toDate = overData.date as string
      overTaskId = null
    } else {
      // Dropped over a sortable id directly — resolve from task list.
      const overId = over.id as string
      if (overId.startsWith('day-')) {
        toDate = overId.replace('day-', '')
        overTaskId = null
      } else {
        const overTask = tasks.find((t) => t.id === overId)
        if (overTask) {
          toDate = overTask.scheduledDate
          overTaskId = overTask.id
        } else {
          return
        }
      }
    }

    // Skip no-op drops.
    if (fromDate === toDate && overTaskId === task.id) return
    if (fromDate === toDate && overTaskId === null) {
      // Dropped on own day column header — check if already at end.
      const dayTasks = tasksByDay(toDate)
      if (dayTasks[dayTasks.length - 1]?.id === task.id) return
    }

    onMoveTask({ taskId: task.id, fromDate, toDate, overTaskId })
  }

  const handleDragCancel = () => {
    dragOriginRef.current = null
    setActiveTask(null)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {days.map((date) => (
          <DayColumn
            key={date}
            date={date}
            isToday={date === today}
            tasks={tasksByDay(date)}
            activeTaskId={activeTask?.id}
            onOpenTask={onOpenTask}
            onToggleTask={onToggleTask}
            onAddTask={onAddTask}
            agents={agents}
            onDelegate={onDelegate}
          />
        ))}
      </div>

      <DragOverlay dropAnimation={null}>
        {activeTask ? <TaskCardOverlay task={activeTask} /> : null}
      </DragOverlay>
    </DndContext>
  )
}
