import { eq } from 'drizzle-orm'
import { auth } from '~/lib/auth'
import { db } from '~/db'
import { user as userTable } from '~/db/schema'
import type { ResolvedUser } from '~/types/todo'

/**
 * Resolve an incoming HTTP request to its owning user.
 *
 * Two authentication mechanisms are supported, checked in order:
 * 1. `Authorization: Bearer <api_key>` — verified via the Better Auth API key
 *    plugin. The key's `referenceId` identifies the owning user.
 * 2. Session cookie — resolved via `auth.api.getSession`.
 *
 * If a `Bearer` header is present and invalid, reject immediately (return
 * `null`) — never fall back to a browser session cookie.
 *
 * @param request - The incoming Fetch API request.
 * @returns The resolved user, or null when unauthenticated.
 */
export async function resolveRequestUser(
  request: Request,
): Promise<ResolvedUser | null> {
  // 1. Bearer API key (scheme matched case-insensitively per RFC 7235)
  const authHeader = request.headers.get('authorization')
  if (authHeader && /^bearer(?:\s+|$)/i.test(authHeader)) {
    const key = authHeader.replace(/^bearer(?:\s+|$)/i, '').trim()
    if (key) {
      // A Bearer header was explicitly presented. If it is invalid or
      // verification fails, reject immediately — do NOT fall back to the
      // browser session cookie. Falling back would let an attacker who
      // injects an invalid Bearer header still ride a victim's session.
      let result
      try {
        result = await auth.api.verifyApiKey({
          body: { key },
        })
      } catch {
        return null
      }
      if (!result.valid || !result.key?.referenceId) {
        return null
      }
      const rows = await db
        .select({
          id: userTable.id,
          name: userTable.name,
          email: userTable.email,
          role: userTable.role,
          image: userTable.image,
        })
        .from(userTable)
        .where(eq(userTable.id, result.key.referenceId))
        .limit(1)
      const user = rows[0]
      if (!user) return null
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        image: user.image,
      }
    }
    // Bearer scheme present but empty key — reject, do not fall through.
    return null
  }

  // 2. Session cookie (only when no Authorization header was presented)
  const session = await auth.api.getSession({
    headers: request.headers,
  })
  if (session?.user) {
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: (session.user.role as 'admin' | 'user') ?? 'user',
      image: (session.user.image as string | null) ?? null,
    }
  }

  return null
}
