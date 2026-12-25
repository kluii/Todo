import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { createUserApiKey, listUserApiKeys } from '~/services/api-key.service'
import { errorResponse, parseBody, requireSessionUser } from './-helpers'

/**
 * `/api/keys` — manage the caller's API keys.
 *
 * GET  -> `{ keys: ApiKeySummary[] }`
 * POST -> body `{ name: string }` -> `201 { key: ApiKeySummary & { secret: string } }`
 *
 * Session-cookie auth ONLY. Bearer tokens receive HTTP 403.
 */

const createKeySchema = z.object({
  name: z.string().min(1).max(32),
})

export const Route = createFileRoute('/api/keys')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await requireSessionUser(request)
        if ('response' in auth) return auth.response
        try {
          const keys = await listUserApiKeys(auth.user)
          return Response.json({ keys })
        } catch (err) {
          return errorResponse(err)
        }
      },
      POST: async ({ request }) => {
        const auth = await requireSessionUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, createKeySchema)
        if ('response' in body) return body.response
        try {
          const key = await createUserApiKey(auth.user, body.data)
          return Response.json({ key }, { status: 201 })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
