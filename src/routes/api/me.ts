import { createFileRoute } from '@tanstack/react-router'
import { getMe } from '~/services/user.service'
import { errorResponse, requireUser } from './-helpers'

/**
 * `/api/me` — current user profile.
 *
 * GET -> `{ user: UserDTO }`
 */
export const Route = createFileRoute('/api/me')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        try {
          const user = await getMe(auth.user)
          return Response.json({ user })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
