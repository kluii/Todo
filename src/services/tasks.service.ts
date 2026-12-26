import { eq, and, gte, lte, asc, desc } from 'drizzle-orm'
import { db } from '~/db'
import { tasks } from '~/db/schema'
import {
  initialRank,
  isValidRank,
  rankAfter,
  rankBetween,
} from '~/services/lexorank'
import { nextOccurrence, isValidDateString } from '~/services/recurrence'
import { publishUserEvent } from '~/services/events.service'
import type {
  DelegationStatus,
  RecurrenceRule,
  ResolvedUser,
  TaskDTO,
} from '~/types/todo'
import { badRequest, notFound } from './errors'

/**
 * Task service — manages personal todo tasks.
 *
 * Every query and mutation is strictly scoped to the authenticated `user_id`.
 * No cross-user access is possible: all WHERE clauses include `userId`.
 *
 * Recurring tasks: when `completeTask` transitions a task from
 * `completed=false` to `completed=true` and the task has a `recurrenceRule`,
 * a new task is spawned on the next valid occurrence date.
 */

/** A database client or transaction — anything that can query tables. */
type DbOrTx = Pick<typeof db, 'select' | 'insert' | 'update' | 'delete'>

/** Convert a database row to a TaskDTO. */
export function toTaskDTO(row: typeof tasks.$inferSelect): TaskDTO {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    notes: row.notes,
    completed: row.completed,
    completedAt: row.completedAt?.toISOString() ?? null,
    scheduledDate: row.scheduledDate,
    position: row.position,
    recurrenceRule: row.recurrenceRule as RecurrenceRule | null,
    createdViaMcp: row.createdViaMcp,
    delegateAgentId: row.delegateAgentId,
    delegateAgentName: row.delegateAgentName,
    delegationStatus: row.delegationStatus as DelegationStatus | null,
    delegationInstructions: row.delegationInstructions,
    delegationSummary: row.delegationSummary,
    delegatedAt: row.delegatedAt?.toISOString() ?? null,
    delegationCompletedAt: row.delegationCompletedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** Fetch a single task owned by `userId`. Throws 404 when not found. */
async function getOwnedTask(
  dbOrTx: DbOrTx,
  taskId: string,
  userId: string,
): Promise<typeof tasks.$inferSelect> {
  const rows = await dbOrTx
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
    .limit(1)
  const row = rows[0]
  if (!row) throw notFound('Task not found')
  return row
}

/** Compute the next position rank at the end of a given day's list. */
async function nextPositionForDate(
  dbOrTx: DbOrTx,
  userId: string,
  scheduledDate: string,
): Promise<string> {
  const rows = await dbOrTx
    .select({ position: tasks.position })
    .from(tasks)
    .where(
      and(eq(tasks.userId, userId), eq(tasks.scheduledDate, scheduledDate)),
    )
    .orderBy(desc(tasks.position))
    .limit(1)

  const last = rows[0]
  if (!last) return initialRank()
  return rankAfter(last.position)
}

/**
 * List tasks for a user within a date range [from, to] (inclusive).
 *
 * @param userId - The owning user.
 * @param from - Start date (YYYY-MM-DD).
 * @param to - End date (YYYY-MM-DD).
 * @param completed - Optional filter: true = only completed, false = only active.
 */
export async function listTasksByRange(
  userId: string,
  from: string,
  to: string,
  completed?: boolean,
): Promise<TaskDTO[]> {
  if (!isValidDateString(from)) throw badRequest('Invalid from date (expected YYYY-MM-DD)')
  if (!isValidDateString(to)) throw badRequest('Invalid to date (expected YYYY-MM-DD)')

  const conditions = [
    eq(tasks.userId, userId),
    gte(tasks.scheduledDate, from),
    lte(tasks.scheduledDate, to),
  ]
  if (completed !== undefined) {
    conditions.push(eq(tasks.completed, completed))
  }

  const rows = await db
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(asc(tasks.scheduledDate), asc(tasks.position))

  return rows.map(toTaskDTO)
}

/**
 * Get a single task by ID, scoped to the owning user.
 */
export async function getTask(
  taskId: string,
  userId: string,
): Promise<TaskDTO> {
  const row = await getOwnedTask(db, taskId, userId)
  return toTaskDTO(row)
}


export interface CreateTaskInput {
  title: string
  scheduledDate: string
  notes?: string
  recurrenceRule?: RecurrenceRule | null
  position?: string
  createdViaMcp?: boolean
}

/**
 * Create a new task for a user.
 *
 * @param userId - The owning user.
 * @param input - Task fields.
 * @returns The created task DTO.
 */
export async function createTask(
  userId: string,
  input: CreateTaskInput,
): Promise<TaskDTO> {
  const title = input.title?.trim()
  if (!title) throw badRequest('Title is required')
  if (title.length > 500) throw badRequest('Title must be 500 characters or fewer')

  if (!isValidDateString(input.scheduledDate)) {
    throw badRequest('Invalid scheduled_date (expected YYYY-MM-DD)')
  }

  let position: string
  if (input.position !== undefined) {
    if (!isValidRank(input.position)) {
      throw badRequest('Invalid position rank')
    }
    position = input.position
  } else {
    position = await nextPositionForDate(db, userId, input.scheduledDate)
  }

  const now = new Date()
  const rows = await db
    .insert(tasks)
    .values({
      userId,
      title,
      notes: input.notes ?? '',
      scheduledDate: input.scheduledDate,
      position,
      recurrenceRule: input.recurrenceRule ?? null,
      createdViaMcp: input.createdViaMcp ?? false,
      createdAt: now,
      updatedAt: now,
    })
    .returning()

  const task = toTaskDTO(rows[0])

  await publishUserEvent(userId, {
    type: 'task.created',
    at: now.toISOString(),
    data: { taskId: task.id, scheduledDate: task.scheduledDate },
  })

  return task
}


export interface UpdateTaskInput {
  title?: string
  notes?: string
  recurrenceRule?: RecurrenceRule | null
}

/**
 * Update a task's title, notes, or recurrence rule.
 * Does NOT change completion state or scheduled date — use `completeTask`
 * and `moveTask` for those.
 */
export async function updateTask(
  taskId: string,
  userId: string,
  input: UpdateTaskInput,
): Promise<TaskDTO> {
  const existing = await getOwnedTask(db, taskId, userId)

  const updates: Partial<typeof tasks.$inferInsert> = {
    updatedAt: new Date(),
  }

  if (input.title !== undefined) {
    const title = input.title.trim()
    if (!title) throw badRequest('Title cannot be empty')
    if (title.length > 500) throw badRequest('Title must be 500 characters or fewer')
    updates.title = title
  }

  if (input.notes !== undefined) {
    updates.notes = input.notes
  }

  if (input.recurrenceRule !== undefined) {
    updates.recurrenceRule = input.recurrenceRule
  }

  const rows = await db
    .update(tasks)
    .set(updates)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
    .returning()

  const task = toTaskDTO(rows[0])

  await publishUserEvent(userId, {
    type: 'task.updated',
    at: new Date().toISOString(),
    data: { taskId: task.id, scheduledDate: task.scheduledDate },
  })

  return task
}

/**
 * Set a task's completion state.
 *
 * When transitioning `false -> true` on a recurring task, a new task is
 * spawned on the next valid occurrence date with the same title, notes,
 * and recurrence rule. The operation is idempotent: completing an already-
 * completed task does not spawn a duplicate.
 *
 * The conditional UPDATE (`WHERE completed = <prior state>`) and the
 * recurring spawn run inside a single DB transaction. If a concurrent
 * request already flipped the state, the UPDATE matches zero rows and we
 * return the current state without spawning a duplicate occurrence.
 *
 * @param taskId - The task to update.
 * @param userId - The owning user.
 * @param completed - The new completion state.
 * @returns The updated task DTO.
 */
export async function completeTask(
  taskId: string,
  userId: string,
  completed: boolean,
): Promise<TaskDTO> {
  const now = new Date()

  const result = await db.transaction(async (tx) => {
    const existing = await getOwnedTask(tx, taskId, userId)

    // Idempotency: if the state is already what we want, do nothing.
    if (existing.completed === completed) {
      return {
        task: toTaskDTO(existing),
        spawned: null as TaskDTO | null,
        changed: false,
      }
    }

    // Conditional UPDATE: only succeed if the row is still in the prior
    // state. A concurrent request that already flipped it matches zero rows.
    const rows = await tx
      .update(tasks)
      .set({
        completed,
        completedAt: completed ? now : null,
        updatedAt: now,
      })
      .where(
        and(
          eq(tasks.id, taskId),
          eq(tasks.userId, userId),
          eq(tasks.completed, !completed),
        ),
      )
      .returning()

    if (rows.length === 0) {
      // Lost the race — re-read current state and return without spawning.
      const current = await getOwnedTask(tx, taskId, userId)
      return {
        task: toTaskDTO(current),
        spawned: null as TaskDTO | null,
        changed: false,
      }
    }

    const task = toTaskDTO(rows[0])
    let spawned: TaskDTO | null = null

    // Spawn the next occurrence when completing a recurring task.
    if (completed && existing.recurrenceRule) {
      const nextDate = nextOccurrence(
        existing.scheduledDate,
        existing.recurrenceRule as RecurrenceRule,
      )
      const nextPosition = await nextPositionForDate(tx, userId, nextDate)

      const inserted = await tx
        .insert(tasks)
        .values({
          userId,
          title: existing.title,
          notes: existing.notes,
          scheduledDate: nextDate,
          position: nextPosition,
          recurrenceRule: existing.recurrenceRule,
          createdViaMcp: existing.createdViaMcp,
          createdAt: now,
          updatedAt: now,
        })
        .returning()

      spawned = toTaskDTO(inserted[0])
    }

    return { task, spawned, changed: true }
  })

  if (result.changed) {
    await publishUserEvent(userId, {
      type: completed ? 'task.completed' : 'task.uncompleted',
      at: now.toISOString(),
      data: { taskId: result.task.id, scheduledDate: result.task.scheduledDate },
    })

    if (result.spawned) {
      await publishUserEvent(userId, {
        type: 'task.created',
        at: now.toISOString(),
        data: {
          taskId: result.spawned.id,
          scheduledDate: result.spawned.scheduledDate,
          spawnedFrom: result.task.id,
        },
      })
    }
  }

  return result.task
}


export interface MoveTaskInput {
  scheduledDate?: string
  position?: string
  /** Place after this task ID (exclusive). */
  afterTaskId?: string
  /** Place before this task ID (exclusive). */
  beforeTaskId?: string
}

/**
 * Move a task to a new date and/or position.
 *
 * Position can be set explicitly (validated against the lexorank regex) or
 * computed relative to `afterTaskId` / `beforeTaskId` on the target date.
 */
export async function moveTask(
  taskId: string,
  userId: string,
  input: MoveTaskInput,
): Promise<TaskDTO> {
  const existing = await getOwnedTask(db, taskId, userId)

  const targetDate = input.scheduledDate ?? existing.scheduledDate
  if (!isValidDateString(targetDate)) {
    throw badRequest('Invalid scheduled_date (expected YYYY-MM-DD)')
  }

  let position: string

  if (input.position !== undefined) {
    if (!isValidRank(input.position)) {
      throw badRequest('Invalid position rank')
    }
    position = input.position
  } else if (input.afterTaskId || input.beforeTaskId) {
    // Compute rank relative to sibling tasks on the target date.
    const afterRow = input.afterTaskId
      ? await getOwnedTask(db, input.afterTaskId, userId)
      : null
    const beforeRow = input.beforeTaskId
      ? await getOwnedTask(db, input.beforeTaskId, userId)
      : null

    position = rankBetween(
      afterRow?.position ?? null,
      beforeRow?.position ?? null,
    )
  } else if (input.scheduledDate && input.scheduledDate !== existing.scheduledDate) {
    // Moving to a different day with no position info — append to end.
    position = await nextPositionForDate(db, userId, targetDate)
  } else {
    // No change requested.
    position = existing.position
  }

  const now = new Date()
  const rows = await db
    .update(tasks)
    .set({
      scheduledDate: targetDate,
      position,
      updatedAt: now,
    })
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
    .returning()

  const task = toTaskDTO(rows[0])

  await publishUserEvent(userId, {
    type: 'task.moved',
    at: now.toISOString(),
    data: {
      taskId: task.id,
      scheduledDate: task.scheduledDate,
      fromDate: existing.scheduledDate,
    },
  })

  return task
}

/**
 * Delete a task.
 *
 * @param taskId - The task to delete.
 * @param userId - The owning user.
 */
export async function deleteTask(
  taskId: string,
  userId: string,
): Promise<void> {
  const existing = await getOwnedTask(db, taskId, userId)

  await db
    .delete(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))

  await publishUserEvent(userId, {
    type: 'task.deleted',
    at: new Date().toISOString(),
    data: { taskId: existing.id, scheduledDate: existing.scheduledDate },
  })
}
