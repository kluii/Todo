import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { delegateTask } from '~/services/delegate/delegate.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/v1/tasks/$taskId/delegate` — delegate a task to an agent.
 *
 * POST -> body `{ agentId, instructions? }` -> `{ task: TaskDTO, dispatchError? }`
 *
 * Authenticated via session cookie or Bearer API key.
 * baseUrl is derived from BETTER_AUTH_URL or X-Forwarded-Proto/Host headers.
 */

const taskIdSchema = z.string().uuid()

const delegateTaskSchema = z.object({
  agentId: z.string().uuid(),
  instructions: z.string().max(10_000).optional(),
})

/** Derive the public base URL from env or request headers. */
function deriveBaseUrl(request: Request): string {
  if (process.env.BETTER_AUTH_URL) {
    return process.env.BETTER_AUTH_URL.replace(/\/+$/, '')
  }
  const rawProto = request.headers.get('x-forwarded-proto')
  const fallbackProto = new URL(request.url).protocol.replace(':', '')
  // Strictly validate: only 'http' or 'https' accepted, else fall back.
  const proto =
    rawProto === 'http' || rawProto === 'https' ? rawProto : fallbackProto
  const host =
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    new URL(request.url).host
  return `${proto}://${host}`
}

export const Route = createFileRoute('/api/v1/tasks/$taskId/delegate')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response

        const taskIdResult = taskIdSchema.safeParse(params.taskId)
        if (!taskIdResult.success) {
          return Response.json(
            { error: 'Invalid task ID (expected UUID)' },
            { status: 400 },
          )
        }

        const body = await parseBody(request, delegateTaskSchema)
        if ('response' in body) return body.response

        try {
          const baseUrl = deriveBaseUrl(request)
          const result = await delegateTask(
            auth.user.id,
            params.taskId,
            body.data.agentId,
            body.data.instructions ?? null,
            baseUrl,
          )
          return Response.json(result)
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
