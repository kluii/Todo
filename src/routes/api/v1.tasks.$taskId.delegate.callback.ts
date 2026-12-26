import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { handleDelegationCallback } from '~/services/delegate/delegate.service'
import { errorResponse, parseBody } from './-helpers'

/**
 * `/api/v1/tasks/$taskId/delegate/callback` — receive delegation status
 * callbacks from an external agent.
 *
 * POST -> body `{ status: 'running'|'done'|'failed', summary? }` -> `{ task }`
 *
 * NO session required. Authenticated strictly via
 * `Authorization: Bearer <callback_token>`.
 */

const taskIdSchema = z.string().uuid()

const callbackSchema = z.object({
  status: z.enum(['running', 'done', 'failed']),
  summary: z.string().max(10_000).optional(),
})

/** Extract the Bearer token from the Authorization header. */
function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization')
  if (!header) return null
  const match = header.match(/^bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

export const Route = createFileRoute('/api/v1/tasks/$taskId/delegate/callback')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const taskIdResult = taskIdSchema.safeParse(params.taskId)
        if (!taskIdResult.success) {
          return Response.json(
            { error: 'Invalid task ID (expected UUID)' },
            { status: 400 },
          )
        }

        const token = extractBearerToken(request)
        if (!token) {
          return Response.json(
            { error: 'Missing Bearer token' },
            { status: 401 },
          )
        }

        const body = await parseBody(request, callbackSchema)
        if ('response' in body) return body.response

        try {
          const task = await handleDelegationCallback(
            params.taskId,
            token,
            body.data,
          )
          return Response.json({ task })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
