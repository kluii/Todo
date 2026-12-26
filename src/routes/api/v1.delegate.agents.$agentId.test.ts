import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { testAgent } from '~/services/delegate/delegate.service'
import { errorResponse, requireSessionUser } from './-helpers'

/**
 * `/api/v1/delegate/agents/$agentId/test` — send a test ping to an agent.
 *
 * POST -> `{ ok, statusCode?, latencyMs, error? }`
 *
 * Session-cookie auth ONLY. Bearer tokens receive HTTP 403.
 */

const agentIdSchema = z.string().uuid()

export const Route = createFileRoute('/api/v1/delegate/agents/$agentId/test')({
  server: {
    handlers: {
      POST: async ({ request, params }) => {
        const auth = await requireSessionUser(request)
        if ('response' in auth) return auth.response
        const result = agentIdSchema.safeParse(params.agentId)
        if (!result.success) {
          return Response.json(
            { error: 'Invalid agent ID (expected UUID)' },
            { status: 400 },
          )
        }
        try {
          const testResult = await testAgent(auth.user.id, params.agentId)
          return Response.json(testResult)
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
