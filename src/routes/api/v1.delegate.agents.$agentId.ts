import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import {
  deleteAgent,
  updateAgent,
} from '~/services/delegate/delegate.service'
import { errorResponse, parseBody, requireSessionUser } from './-helpers'

/**
 * `/api/v1/delegate/agents/$agentId` — update or delete a delegate agent.
 *
 * PATCH  -> body `{ name?, webhookUrl?, signingSecret? }` -> `{ agent }`
 * DELETE -> `{ ok: true }`
 *
 * Session-cookie auth ONLY. Bearer tokens receive HTTP 403.
 */

const agentIdSchema = z.string().uuid()

const patchAgentSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  webhookUrl: z.string().min(1).optional(),
  signingSecret: z.string().min(8).optional(),
})

/** Validate params.agentId as a UUID; returns a 400 Response on failure. */
function validateAgentId(agentId: string): Response | null {
  const result = agentIdSchema.safeParse(agentId)
  if (!result.success) {
    return Response.json(
      { error: 'Invalid agent ID (expected UUID)' },
      { status: 400 },
    )
  }
  return null
}

export const Route = createFileRoute('/api/v1/delegate/agents/$agentId')({
  server: {
    handlers: {
      PATCH: async ({ request, params }) => {
        const auth = await requireSessionUser(request)
        if ('response' in auth) return auth.response
        const invalid = validateAgentId(params.agentId)
        if (invalid) return invalid
        const body = await parseBody(request, patchAgentSchema)
        if ('response' in body) return body.response
        try {
          const agent = await updateAgent(
            auth.user.id,
            params.agentId,
            body.data,
          )
          return Response.json({ agent })
        } catch (err) {
          return errorResponse(err)
        }
      },
      DELETE: async ({ request, params }) => {
        const auth = await requireSessionUser(request)
        if ('response' in auth) return auth.response
        const invalid = validateAgentId(params.agentId)
        if (invalid) return invalid
        try {
          await deleteAgent(auth.user.id, params.agentId)
          return Response.json({ ok: true })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
