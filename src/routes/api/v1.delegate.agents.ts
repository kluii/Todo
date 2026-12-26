import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import {
  createAgent,
  listAgents,
} from '~/services/delegate/delegate.service'
import { errorResponse, parseBody, requireSessionUser } from './-helpers'

/**
 * `/api/v1/delegate/agents` — list and create delegate agents.
 *
 * GET  -> `{ agents: DelegateAgentDTO[] }`
 * POST -> body `{ provider, name, webhookUrl, signingSecret }` -> `201 { agent }`
 *
 * Session-cookie auth ONLY. Bearer tokens receive HTTP 403 (agents must
 * not be able to read or modify webhook secrets).
 */

const createAgentSchema = z.object({
  provider: z.string().min(1),
  name: z.string().min(1).max(100),
  webhookUrl: z.string().min(1),
  signingSecret: z.string().min(8),
})

export const Route = createFileRoute('/api/v1/delegate/agents')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await requireSessionUser(request)
        if ('response' in auth) return auth.response
        try {
          const agents = await listAgents(auth.user.id)
          return Response.json({ agents })
        } catch (err) {
          return errorResponse(err)
        }
      },
      POST: async ({ request }) => {
        const auth = await requireSessionUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, createAgentSchema)
        if ('response' in body) return body.response
        try {
          const agent = await createAgent(auth.user.id, body.data)
          return Response.json({ agent }, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
