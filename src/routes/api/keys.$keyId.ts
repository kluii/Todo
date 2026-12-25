import { createFileRoute } from '@tanstack/react-router'
import { revokeUserApiKey } from '~/services/api-key.service'
import { errorResponse, requireSessionUser } from './-helpers'

/**
 * `/api/keys/$keyId` — revoke a specific API key.
 *
 * DELETE -> `{ ok: true }`
 *
 * Session-cookie auth ONLY. Bearer tokens receive HTTP 403.
 */
export const Route = createFileRoute('/api/keys/$keyId')({
  server: {
    handlers: {
      DELETE: async ({ request, params }) => {
        const auth = await requireSessionUser(request)
        if ('response' in auth) return auth.response
        try {
          await revokeUserApiKey(auth.user, params.keyId)
          return Response.json({ ok: true })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
