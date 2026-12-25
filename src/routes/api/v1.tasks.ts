import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import * as tasksService from '~/services/tasks.service'
import { isValidDateString } from '~/services/recurrence'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/v1/tasks` — list and create tasks.
 *
 * GET  -> `?from=YYYY-MM-DD&to=YYYY-MM-DD&completed=true|false` -> `{ tasks: TaskDTO[] }`
 * POST -> body `{ title, scheduled_date, notes?, recurrence_rule? }` -> `201 { task: TaskDTO }`
 */

const dateString = z
  .string()
  .refine(isValidDateString, { message: 'Expected YYYY-MM-DD format' })

const createTaskSchema = z.object({
  title: z.string().min(1).max(500),
  scheduled_date: dateString,
  notes: z.string().optional(),
  recurrence_rule: z
    .enum(['daily', 'weekdays', 'weekly', 'monthly'])
    .nullable()
    .optional(),
})

export const Route = createFileRoute('/api/v1/tasks')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response

        const url = new URL(request.url)
        const from = url.searchParams.get('from')
        const to = url.searchParams.get('to')
        const completedParam = url.searchParams.get('completed')

        if (!from || !to) {
          return Response.json(
            { error: 'Both from and to query parameters are required (YYYY-MM-DD)' },
            { status: 400 },
          )
        }

        let completed: boolean | undefined
        if (completedParam === 'true') completed = true
        else if (completedParam === 'false') completed = false
        else if (completedParam !== null) {
          return Response.json(
            { error: 'completed must be true or false' },
            { status: 400 },
          )
        }

        try {
          const tasks = await tasksService.listTasksByRange(
            auth.user.id,
            from,
            to,
            completed,
          )
          return Response.json({ tasks })
        } catch (err) {
          return errorResponse(err)
        }
      },

      POST: async ({ request }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, createTaskSchema)
        if ('response' in body) return body.response

        try {
          const task = await tasksService.createTask(auth.user.id, {
            title: body.data.title,
            scheduledDate: body.data.scheduled_date,
            notes: body.data.notes,
            recurrenceRule: body.data.recurrence_rule ?? null,
          })
          return Response.json({ task }, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
