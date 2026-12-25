import { createFileRoute } from '@tanstack/react-router'
import { asc, eq } from 'drizzle-orm'
import { db } from '~/db'
import { tasks } from '~/db/schema'
import { getKluiAuthConfig } from '~/lib/klui-auth'
import { todayString } from '~/services/recurrence'
import { verifyWidgetRequest } from '~/lib/widget-auth'

/**
 * `GET /api/v1/widget` — read-only widget summary for Klui Hub.
 *
 * Authenticated by a Klui Hub-signed EdDSA JWT (see `src/lib/widget-auth.ts`),
 * not by session cookie or API key. Returns a compact summary of the user's
 * day: counts for today/overdue/completed-today plus up to 5 priority tasks.
 *
 * When the Klui Auth `sub` has no linked Todo account, returns
 * `{ linked: false, ... }` with zero counts and an empty task list — the
 * widget renders an empty state instead of an error.
 */

/** Shape of a single task entry in the widget response. */
export interface WidgetTaskEntry {
  id: string
  title: string
  dueDate: string
  completed: boolean
}

/** Shape of the successful widget response body. */
export interface WidgetResponseBody {
  linked: boolean
  todayCount: number
  overdueCount: number
  completedTodayCount: number
  tasks: WidgetTaskEntry[]
}

/** A minimal task row as read from the database for widget aggregation. */
export interface WidgetTaskRow {
  id: string
  title: string
  completed: boolean
  completedAt: Date | null
  scheduledDate: string
  position: string
}

/**
 * Build the widget response body from a user's task rows.
 *
 * Pure function — exported for unit testing. Ordering: overdue tasks first
 * (oldest due date first), then today's tasks (by position), then future
 * tasks. Only incomplete tasks appear in `tasks`; completed-today count
 * uses `completedAt` when set, falling back to `scheduledDate == today`.
 *
 * @param rows - All task rows for the user (any date range).
 * @param today - Today's date as YYYY-MM-DD.
 * @param limit - Max number of incomplete tasks to include (default 5).
 */
export function buildWidgetResponse(
  rows: WidgetTaskRow[],
  today: string,
  limit = 5,
): WidgetResponseBody {
  const incomplete = rows.filter((r) => !r.completed)

  const todayCount = incomplete.filter((r) => r.scheduledDate === today).length
  const overdueCount = incomplete.filter((r) => r.scheduledDate < today).length

  const completedTodayCount = rows.filter((r) => {
    if (!r.completed) return false
    if (r.completedAt) {
      const completedDate = r.completedAt.toISOString().slice(0, 10)
      return completedDate === today
    }
    return r.scheduledDate === today
  }).length

  // Order: overdue first (oldest first), then today (by position),
  // then future (soonest first). Incomplete only.
  const sorted = [...incomplete].sort((a, b) => {
    const aOverdue = a.scheduledDate < today
    const bOverdue = b.scheduledDate < today
    if (aOverdue !== bOverdue) return aOverdue ? -1 : 1
    if (aOverdue) {
      // Both overdue: oldest due date first, then position.
      if (a.scheduledDate !== b.scheduledDate) {
        return a.scheduledDate < b.scheduledDate ? -1 : 1
      }
      return a.position < b.position ? -1 : a.position > b.position ? 1 : 0
    }
    const aToday = a.scheduledDate === today
    const bToday = b.scheduledDate === today
    if (aToday !== bToday) return aToday ? -1 : 1
    if (aToday) {
      return a.position < b.position ? -1 : a.position > b.position ? 1 : 0
    }
    // Both future: soonest first, then position.
    if (a.scheduledDate !== b.scheduledDate) {
      return a.scheduledDate < b.scheduledDate ? -1 : 1
    }
    return a.position < b.position ? -1 : a.position > b.position ? 1 : 0
  })

  return {
    linked: true,
    todayCount,
    overdueCount,
    completedTodayCount,
    tasks: sorted.slice(0, limit).map((r) => ({
      id: r.id,
      title: r.title,
      dueDate: r.scheduledDate,
      completed: r.completed,
    })),
  }
}

/** Empty response for a valid token whose sub has no linked Todo user. */
export function buildUnlinkedResponse(): WidgetResponseBody {
  return {
    linked: false,
    todayCount: 0,
    overdueCount: 0,
    completedTodayCount: 0,
    tasks: [],
  }
}

export const Route = createFileRoute('/api/v1/widget')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const config = getKluiAuthConfig(process.env)
        if (!config.enabled) {
          return Response.json(
            { error: 'SSO not enabled' },
            { status: 404 },
          )
        }

        const auth = await verifyWidgetRequest(request)
        if (!auth) {
          return Response.json(
            { error: 'Invalid or missing token' },
            { status: 401 },
          )
        }

        if (!auth.userId) {
          return Response.json(buildUnlinkedResponse(), {
            headers: { 'Cache-Control': 'no-store' },
          })
        }

        const today = todayString()

        const rows = await db
          .select({
            id: tasks.id,
            title: tasks.title,
            completed: tasks.completed,
            completedAt: tasks.completedAt,
            scheduledDate: tasks.scheduledDate,
            position: tasks.position,
          })
          .from(tasks)
          .where(eq(tasks.userId, auth.userId))
          .orderBy(asc(tasks.scheduledDate), asc(tasks.position))

        const body = buildWidgetResponse(rows, today)

        return Response.json(body, {
          headers: { 'Cache-Control': 'no-store' },
        })
      },
    },
  },
})
