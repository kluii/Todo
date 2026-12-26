/**
 * Index page — the main week view.
 *
 * Desktop (>= md): 7-column calendar with drag-and-drop.
 * Mobile (< md): vertical scroll with quick-action menus.
 *
 * Handles auth gating, week navigation (buttons + keyboard shortcuts),
 * SSE subscription, and all task mutations.
 */

import { useState, useEffect, useCallback } from 'react'
import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Navbar } from '~/components/Navbar'
import { WeekView } from '~/components/WeekView'
import { MobileWeekView } from '~/components/MobileWeekView'
import { TaskDrawer } from '~/components/TaskDrawer'
import { useToast } from '~/components/Toast'
import { authClient } from '~/lib/auth-client'
import { getMe, moveTask as moveTaskApi } from '~/lib/api-client'
import {
  getWeekStart,
  shiftWeek,
  todayString,
  formatWeekRange,
} from '~/lib/date-utils'
import {
  useWeekTasks,
  useCreateTask,
  useUpdateTask,
  useToggleComplete,
  useDeleteTask,
  useMoveTask,
} from '~/hooks/use-tasks'
import { useDelegateAgents, useDelegateTask } from '~/hooks/use-delegate'
import { useTodoEvents } from '~/hooks/use-todo-events'
import { compareRanks, rankBetween } from '~/services/lexorank'
import type { TaskDTO } from '~/types/todo'

export const Route = createFileRoute('/')({
  component: IndexPage,
})

function IndexPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { toast } = useToast()

  const { data: session, isPending: sessionPending } =
    authClient.useSession()

  const { data: me } = useQuery({
    queryKey: ['me'],
    queryFn: getMe,
    enabled: !!session,
    retry: false,
  })

  // Week navigation state — defaults to the current week.
  const [weekStart, setWeekStart] = useState(() =>
    getWeekStart(todayString()),
  )

  // Task detail drawer state.
  const [selectedTask, setSelectedTask] = useState<TaskDTO | null>(null)

  // Data + mutations.
  const { data: tasks = [], isLoading } = useWeekTasks(weekStart, !!session)
  const createMutation = useCreateTask(weekStart)
  const updateMutation = useUpdateTask(weekStart)
  const toggleMutation = useToggleComplete(weekStart)
  const deleteMutation = useDeleteTask(weekStart)
  const moveMutation = useMoveTask(weekStart)

  // Delegate agents + task delegation.
  const { data: delegateAgents = [] } = useDelegateAgents(!!session)
  const delegateMutation = useDelegateTask()

  // SSE — live updates from MCP/other tabs.
  useTodoEvents(!!session)

  // Redirect to login when unauthenticated.
  useEffect(() => {
    if (!sessionPending && !session) {
      navigate({ to: '/login' })
    }
  }, [sessionPending, session, navigate])

  // Keyboard shortcuts: Left/Right for week nav, T for today.
  // Ignored when focus is inside an input/textarea/select.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target) {
        const tag = target.tagName
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return
        }
      }
      if (e.key === 'ArrowLeft') {
        setWeekStart((w) => shiftWeek(w, -1))
      } else if (e.key === 'ArrowRight') {
        setWeekStart((w) => shiftWeek(w, 1))
      } else if (e.key === 't' || e.key === 'T') {
        setWeekStart(getWeekStart(todayString()))
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Keep the selected task in sync with cache updates (e.g. after save).
  useEffect(() => {
    if (selectedTask) {
      const fresh = tasks.find((t) => t.id === selectedTask.id)
      if (fresh && fresh !== selectedTask) {
        setSelectedTask(fresh)
      }
      if (!fresh && !tasks.some((t) => t.id === selectedTask.id)) {
        // Task was deleted or moved out of this week.
        setSelectedTask(null)
      }
    }
  }, [tasks])

  const goToday = useCallback(() => {
    setWeekStart(getWeekStart(todayString()))
  }, [])

  const goPrevWeek = useCallback(() => {
    setWeekStart((w) => shiftWeek(w, -1))
  }, [])

  const goNextWeek = useCallback(() => {
    setWeekStart((w) => shiftWeek(w, 1))
  }, [])

  // -------------------------------------------------------------------------
  // Mutation handlers
  // -------------------------------------------------------------------------

  const handleAddTask = (date: string, title: string) => {
    createMutation.mutate(
      { title, scheduled_date: date },
      {
        onError: (err) =>
          toast(err instanceof Error ? err.message : 'Failed to create task', 'error'),
      },
    )
  }

  const handleToggleTask = (task: TaskDTO) => {
    toggleMutation.mutate(
      { taskId: task.id, completed: !task.completed },
      {
        onError: (err) =>
          toast(err instanceof Error ? err.message : 'Failed to update task', 'error'),
      },
    )
  }

  const handleOpenTask = (task: TaskDTO) => {
    setSelectedTask(task)
  }

  const handleSaveTask = (
    taskId: string,
    patch: {
      title?: string
      notes?: string
      recurrence_rule?: 'daily' | 'weekdays' | 'weekly' | 'monthly' | null
    },
  ) => {
    updateMutation.mutate(
      { taskId, patch },
      {
        onError: (err) =>
          toast(err instanceof Error ? err.message : 'Failed to save task', 'error'),
      },
    )
  }

  const handleDateChange = (taskId: string, newDate: string) => {
    const task = tasks.find((t) => t.id === taskId)
    if (!task) return
    moveMutation.mutate(
      {
        taskId,
        fromDate: task.scheduledDate,
        toDate: newDate,
        overTaskId: null,
      },
      {
        onError: (err) =>
          toast(err instanceof Error ? err.message : 'Failed to move task', 'error'),
      },
    )
  }

  const handleToggleComplete = (taskId: string, completed: boolean) => {
    toggleMutation.mutate(
      { taskId, completed },
      {
        onError: (err) =>
          toast(err instanceof Error ? err.message : 'Failed to update task', 'error'),
      },
    )
  }

  const handleDeleteTask = (taskId: string) => {
    deleteMutation.mutate(taskId, {
      onSuccess: () => toast('Task deleted', 'destructive'),
      onError: (err) =>
        toast(err instanceof Error ? err.message : 'Failed to delete task', 'error'),
    })
  }

  const handleMoveTask = (vars: {
    taskId: string
    fromDate: string
    toDate: string
    overTaskId: string | null
  }) => {
    moveMutation.mutate(vars, {
      onError: (err) =>
        toast(err instanceof Error ? err.message : 'Failed to move task', 'error'),
    })
  }

  // Mobile quick-action: move to a specific date.
  const handleMoveToDate = (taskId: string, newDate: string) => {
    const task = tasks.find((t) => t.id === taskId)
    if (!task) return
    moveMutation.mutate(
      {
        taskId,
        fromDate: task.scheduledDate,
        toDate: newDate,
        overTaskId: null,
      },
      {
        onError: (err) =>
          toast(err instanceof Error ? err.message : 'Failed to move task', 'error'),
      },
    )
  }

  // Mobile quick-action: move up/down within the same day.
  const handleMoveRelative = (
    taskId: string,
    direction: 'up' | 'down',
    date: string,
  ) => {
    const dayTasks = tasks
      .filter((t) => t.scheduledDate === date)
      .sort((a, b) => compareRanks(a.position, b.position))
    const idx = dayTasks.findIndex((t) => t.id === taskId)
    if (idx === -1) return

    const swapIdx = direction === 'up' ? idx - 1 : idx + 1
    if (swapIdx < 0 || swapIdx >= dayTasks.length) return

    const task = dayTasks[idx]
    const swapTask = dayTasks[swapIdx]

    // Single atomic move: compute a rank between the swap task and its
    // outer neighbour, then persist with one request.
    const position =
      direction === 'down'
        ? rankBetween(
            swapTask.position,
            dayTasks[swapIdx + 1]?.position ?? null,
          )
        : rankBetween(
            dayTasks[swapIdx - 1]?.position ?? null,
            swapTask.position,
          )

    moveTaskApi(taskId, {
      scheduled_date: date,
      position,
    })
      .then(() => {
        queryClient.invalidateQueries({ queryKey: ['tasks'] })
      })
      .catch((err) =>
        toast(
          err instanceof Error ? err.message : 'Failed to reorder task',
          'error',
        ),
      )
  }

  // Delegate a task to an agent (quick-delegate, mobile menu, drawer, retry).
  const handleDelegate = (
    task: TaskDTO,
    agentId: string,
    instructions?: string,
  ) => {
    delegateMutation.mutate(
      { taskId: task.id, agentId, instructions },
      {
        onSuccess: (result) => {
          if (result.dispatchError) {
            toast(result.dispatchError, 'error')
          } else {
            toast(
              `Delegated to ${result.task.delegateAgentName ?? 'agent'}`,
              'success',
            )
          }
        },
        onError: (err) =>
          toast(
            err instanceof Error ? err.message : 'Failed to delegate task',
            'error',
          ),
      },
    )
  }

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  if (sessionPending || (!session && typeof window !== 'undefined')) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)]">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--color-border-strong)] border-t-[var(--color-fg)]" />
      </div>
    )
  }

  if (!session) return null

  const user = me ?? null

  // Desktop week navigation (center of navbar).
  const weekNav = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={goPrevWeek}
        className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
        aria-label="Previous week"
      >
        <ChevronLeft size={18} />
      </button>
      <button
        type="button"
        onClick={goToday}
        className="h-9 rounded-lg border border-[var(--color-border)] px-3 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
      >
        Today
      </button>
      <button
        type="button"
        onClick={goNextWeek}
        className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--color-fg-muted)] hover:bg-[var(--color-surface-raised)] hover:text-[var(--color-fg)] transition-colors"
        aria-label="Next week"
      >
        <ChevronRight size={18} />
      </button>
      <span className="ml-3 text-sm font-medium text-[var(--color-fg-muted)] tabular-nums hidden lg:inline">
        {formatWeekRange(weekStart)}
      </span>
    </div>
  )

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[var(--color-bg)]">
      {/* Desktop header with week nav */}
      <div className="hidden md:block">
        <Navbar user={user}>{weekNav}</Navbar>
      </div>

      {/* Mobile header (compact) */}
      <div className="md:hidden">
        <Navbar user={user} />
      </div>

      {/* Main content */}
      {isLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--color-border-strong)] border-t-[var(--color-fg)]" />
        </div>
      ) : (
        <>
          {/* Desktop: 7-column DnD week view */}
          <main className="hidden md:flex flex-1 min-h-0 flex-col">
            <WeekView
              weekStart={weekStart}
              tasks={tasks}
              onOpenTask={handleOpenTask}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onMoveTask={handleMoveTask}
              agents={delegateAgents}
              onDelegate={handleDelegate}
            />
          </main>

          {/* Mobile: vertical scroll */}
          <main className="md:hidden flex flex-1 min-h-0 flex-col">
            <MobileWeekView
              weekStart={weekStart}
              tasks={tasks}
              onWeekChange={setWeekStart}
              onOpenTask={handleOpenTask}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onMoveToDate={handleMoveToDate}
              onMoveRelative={handleMoveRelative}
              onDeleteTask={handleDeleteTask}
              agents={delegateAgents}
              onDelegate={handleDelegate}
            />
          </main>
        </>
      )}

      {/* Task detail drawer */}
      <TaskDrawer
        task={selectedTask}
        onClose={() => setSelectedTask(null)}
        onSave={handleSaveTask}
        onDateChange={handleDateChange}
        onToggleComplete={handleToggleComplete}
        onDelete={handleDeleteTask}
        isSaving={updateMutation.isPending}
        agents={delegateAgents}
        onDelegate={handleDelegate}
        isDelegatePending={delegateMutation.isPending}
      />
    </div>
  )
}
