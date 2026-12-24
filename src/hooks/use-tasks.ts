/**
 * TanStack Query hooks for tasks.
 *
 * Query key strategy: `['tasks', weekStart]` — one cache entry per displayed
 * week (Monday date string). Mutations apply optimistic updates to the
 * relevant week cache synchronously, then invalidate all `['tasks']`
 * queries on settle so cross-week moves and recurrence spawns converge.
 *
 * The move mutation follows the DnD invariants from AGENT.md:
 * synchronous `setQueryData` in `onMutate` BEFORE `await cancelPromise`.
 */

import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  createTask,
  deleteTask,
  listTasks,
  moveTask,
  updateTask,
} from '~/lib/api-client'
import { getWeekDays } from '~/lib/date-utils'
import { computeCrossDayRank, computeMoveRank } from '~/hooks/dnd-utils'
import type { RecurrenceRule, TaskDTO } from '~/types/todo'

// ---------------------------------------------------------------------------
// Query
// ---------------------------------------------------------------------------

/** Query key for a week's tasks. */
export function tasksKey(weekStart: string) {
  return ['tasks', weekStart] as const
}

/**
 * Fetch all tasks for the week containing `weekStart` (Monday).
 */
export function useWeekTasks(weekStart: string) {
  const days = getWeekDays(weekStart)
  return useQuery({
    queryKey: tasksKey(weekStart),
    queryFn: () => listTasks(days[0], days[6]),
  })
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export function useCreateTask(weekStart: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: {
      title: string
      scheduled_date: string
      notes?: string
      recurrence_rule?: RecurrenceRule | null
    }) => createTask(input),
    onMutate: async (input) => {
      const key = tasksKey(weekStart)
      const cancelPromise = queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<TaskDTO[]>(key)

      // Synchronous optimistic add — before awaiting cancelPromise.
      const optimistic: TaskDTO = {
        id: `optimistic-${Date.now()}`,
        userId: '',
        title: input.title,
        notes: input.notes ?? '',
        completed: false,
        completedAt: null,
        scheduledDate: input.scheduled_date,
        position: 'optimistic',
        recurrenceRule: input.recurrence_rule ?? null,
        createdViaMcp: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      queryClient.setQueryData<TaskDTO[]>(key, (old) =>
        old ? [...old, optimistic] : [optimistic],
      )

      await cancelPromise
      return { previous, optimisticId: optimistic.id }
    },
    onError: (_err, _input, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(tasksKey(weekStart), ctx.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}

// ---------------------------------------------------------------------------
// Update (title, notes, recurrence)
// ---------------------------------------------------------------------------

export function useUpdateTask(weekStart: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      taskId,
      patch,
    }: {
      taskId: string
      patch: {
        title?: string
        notes?: string
        recurrence_rule?: RecurrenceRule | null
      }
    }) => updateTask(taskId, patch),
    onMutate: async ({ taskId, patch }) => {
      const key = tasksKey(weekStart)
      const cancelPromise = queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<TaskDTO[]>(key)

      queryClient.setQueryData<TaskDTO[]>(key, (old) =>
        old?.map((t) =>
          t.id === taskId
            ? {
                ...t,
                ...(patch.title !== undefined ? { title: patch.title } : {}),
                ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
                ...(patch.recurrence_rule !== undefined
                  ? { recurrenceRule: patch.recurrence_rule }
                  : {}),
              }
            : t,
        ),
      )

      await cancelPromise
      return { previous }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(tasksKey(weekStart), ctx.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}

// ---------------------------------------------------------------------------
// Toggle complete
// ---------------------------------------------------------------------------

export function useToggleComplete(weekStart: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      taskId,
      completed,
    }: {
      taskId: string
      completed: boolean
    }) => updateTask(taskId, { completed }),
    onMutate: async ({ taskId, completed }) => {
      const key = tasksKey(weekStart)
      const cancelPromise = queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<TaskDTO[]>(key)

      queryClient.setQueryData<TaskDTO[]>(key, (old) =>
        old?.map((t) =>
          t.id === taskId
            ? {
                ...t,
                completed,
                completedAt: completed ? new Date().toISOString() : null,
              }
            : t,
        ),
      )

      await cancelPromise
      return { previous }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(tasksKey(weekStart), ctx.previous)
      }
    },
    onSettled: () => {
      // Completing a recurring task spawns a new occurrence — invalidate
      // all weeks so the spawned task appears wherever it lands.
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export function useDeleteTask(weekStart: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (taskId: string) => deleteTask(taskId),
    onMutate: async (taskId) => {
      const key = tasksKey(weekStart)
      const cancelPromise = queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<TaskDTO[]>(key)

      queryClient.setQueryData<TaskDTO[]>(key, (old) =>
        old?.filter((t) => t.id !== taskId),
      )

      await cancelPromise
      return { previous }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(tasksKey(weekStart), ctx.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}

// ---------------------------------------------------------------------------
// Move (DnD) — follows AGENT.md invariants
// ---------------------------------------------------------------------------

export interface MoveTaskVars {
  taskId: string
  /** Original day (YYYY-MM-DD) captured at drag start. */
  fromDate: string
  /** Target day (YYYY-MM-DD). */
  toDate: string
  /** Task hovered over in the target day, or null for end of list. */
  overTaskId: string | null
}

/**
 * Move mutation for drag-and-drop. Computes the new lexorank position
 * client-side, applies the optimistic cache update synchronously, then
 * calls `PATCH /api/v1/tasks/:id/move`.
 */
export function useMoveTask(weekStart: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: async (vars: MoveTaskVars) => {
      // Read current cache to compute the rank — done inside mutationFn
      // so it sees the post-optimistic state.
      const current =
        queryClient.getQueryData<TaskDTO[]>(tasksKey(weekStart)) ?? []
      const targetDayTasks = current
        .filter((t) => t.scheduledDate === vars.toDate && t.id !== vars.taskId)
        .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))

      const position =
        vars.fromDate === vars.toDate
          ? computeMoveRank(
              current.filter((t) => t.scheduledDate === vars.toDate),
              vars.taskId,
              vars.overTaskId,
            )
          : computeCrossDayRank(targetDayTasks, vars.overTaskId)

      return moveTask(vars.taskId, {
        scheduled_date: vars.toDate,
        position,
      })
    },
    onMutate: async (vars) => {
      const key = tasksKey(weekStart)
      // Invariant: start cancelQueries, apply setQueryData SYNCHRONOUSLY,
      // then await the cancel promise and re-assert.
      const cancelPromise = queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<TaskDTO[]>(key)

      const current = previous ?? []
      const moving = current.find((t) => t.id === vars.taskId)
      if (!moving) {
        await cancelPromise
        return { previous }
      }

      // Compute the optimistic rank from the pre-move state.
      const targetDayTasks = current
        .filter((t) => t.scheduledDate === vars.toDate && t.id !== vars.taskId)
        .sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0))

      const newPosition =
        vars.fromDate === vars.toDate
          ? computeMoveRank(
              current.filter((t) => t.scheduledDate === vars.toDate),
              vars.taskId,
              vars.overTaskId,
            )
          : computeCrossDayRank(targetDayTasks, vars.overTaskId)

      // Synchronous optimistic update — before awaiting cancelPromise.
      queryClient.setQueryData<TaskDTO[]>(key, (old) =>
        old?.map((t) =>
          t.id === vars.taskId
            ? { ...t, scheduledDate: vars.toDate, position: newPosition }
            : t,
        ),
      )

      await cancelPromise
      // Re-assert after cancellation resolves.
      queryClient.setQueryData<TaskDTO[]>(key, (old) =>
        old?.map((t) =>
          t.id === vars.taskId
            ? { ...t, scheduledDate: vars.toDate, position: newPosition }
            : t,
        ),
      )

      return { previous }
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(tasksKey(weekStart), ctx.previous)
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] })
    },
  })
}
