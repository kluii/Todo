import { createFileRoute } from '@tanstack/react-router'
import { listDelegateProviders } from '~/services/delegate/providers'
import { errorResponse, requireUser } from './-helpers'

/**
 * `/api/v1/delegate/providers` — list available delegate providers.
 *
 * GET -> `{ providers: [{ id, label, description }] }`
 */
export const Route = createFileRoute('/api/v1/delegate/providers')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const providers = listDelegateProviders()
          return Response.json({ providers })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
