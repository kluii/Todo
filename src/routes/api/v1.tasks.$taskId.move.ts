import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import * as tasksService from '~/services/tasks.service'
import { isValidDateString } from '~/services/recurrence'
import { isValidRank } from '~/services/lexorank'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/v1/tasks/$taskId/move` — move a task to a new date and/or position.
 *
 * PATCH -> body `{ scheduled_date?, position?, after_task_id?, before_task_id? }`
 *       -> `{ task: TaskDTO }`
 */

const taskIdSchema = z.string().uuid()

const moveTaskSchema = z.object({
  scheduled_date: z
    .string()
    .refine(isValidDateString, { message: 'Expected YYYY-MM-DD format' })
    .optional(),
  position: z
    .string()
    .refine(isValidRank, { message: 'Invalid lexical rank format' })
    .optional(),
  after_task_id: z.string().uuid().optional(),
  before_task_id: z.string().uuid().optional(),
})

export const Route = createFileRoute('/api/v1/tasks/$taskId/move')({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response

        const taskIdResult = taskIdSchema.safeParse(params.taskId)
        if (!taskIdResult.success) {
          return Response.json(
            { error: 'Invalid task ID (expected UUID)' },
            { status: 400 },
          )
        }

        const body = await parseBody(request, moveTaskSchema)
        if ('response' in body) return body.response

        try {
          const task = await tasksService.moveTask(
            params.taskId,
            auth.user.id,
            {
              scheduledDate: body.data.scheduled_date,
              position: body.data.position,
              afterTaskId: body.data.after_task_id,
              beforeTaskId: body.data.before_task_id,
            },
          )
          return Response.json({ task })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
