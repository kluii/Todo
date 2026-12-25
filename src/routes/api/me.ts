import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'
import { getMe, updateMe } from '~/services/user.service'
import { errorResponse, parseBody, requireUser } from './-helpers'

/**
 * `/api/me` — current user profile.
 *
 * GET   -> `{ user: UserDTO }`
 * PATCH -> body `{ name?: string }` -> `{ user: UserDTO }`
 */

const patchMeSchema = z.object({
  name: z.string().min(1).optional(),
})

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
      PATCH: async ({ request }) => {
        const auth = await requireUser(request)
        if ('response' in auth) return auth.response
        const body = await parseBody(request, patchMeSchema)
        if ('response' in body) return body.response
        try {
          const user = await updateMe(auth.user, body.data)
          return Response.json({ user })
        } catch (err) {
          return errorResponse(err)
        }
      },
    },
  },
})
