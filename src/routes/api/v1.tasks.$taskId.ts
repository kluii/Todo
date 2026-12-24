import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import * as tasksService from '~/services/tasks.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/v1/tasks/$taskId` — get, update, or delete a single task.
 *
 * GET    -> `{ task: TaskDTO }`
 * PATCH  -> body `{ title?, notes?, recurrence_rule?, completed? }` -> `{ task: TaskDTO }`
 * DELETE -> `{ ok: true }`
 */

const patchTaskSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  notes: z.string().optional(),
  recurrence_rule: z
    .enum(['daily', 'weekdays', 'weekly', 'monthly'])
    .nullable()
    .optional(),
  completed: z.boolean().optional(),
})

export const Route = createFileRoute('/api/v1/tasks/$taskId')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const task = await tasksService.getTask(params.taskId, auth.user.id)
          return Response.json({ task })
        } catch (err) {
          return errorResponse(err)
        }
      },

      PATCH: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, patchTaskSchema)
        if ('response' in body) return body.response

        try {
          // Handle completion state change separately (may spawn recurrence).
          if (body.data.completed !== undefined) {
            const task = await tasksService.completeTask(
              params.taskId,
              auth.user.id,
              body.data.completed,
            )
            // Also apply any other field updates.
            if (
              body.data.title !== undefined ||
              body.data.notes !== undefined ||
              body.data.recurrence_rule !== undefined
            ) {
              const updated = await tasksService.updateTask(
                params.taskId,
                auth.user.id,
                {
                  title: body.data.title,
                  notes: body.data.notes,
                  recurrenceRule: body.data.recurrence_rule,
                },
              )
              return Response.json({ task: updated })
            }
            return Response.json({ task })
          }

          const task = await tasksService.updateTask(
            params.taskId,
            auth.user.id,
            {
              title: body.data.title,
              notes: body.data.notes,
              recurrenceRule: body.data.recurrence_rule,
            },
          )
          return Response.json({ task })
        } catch (err) {
          return errorResponse(err)
        }
      },

      DELETE: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          await tasksService.deleteTask(params.taskId, auth.user.id)
          return Response.json({ ok: true })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
