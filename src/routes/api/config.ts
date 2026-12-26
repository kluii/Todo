import { createFileRoute } from '@tanstack/react-router'
import { sql as drizzleSql } from 'drizzle-orm'
import { db } from '~/db'
import { getKluiAuthConfig } from '~/lib/klui-auth'
import type { PublicConfigDTO } from '~/types/todo'

/**
 * Public runtime configuration.
 *
 * Returns whether signups are allowed and whether any users exist yet.
 * The UI uses this to decide whether to show the Sign Up link.
 *
 * No authentication required — this is intentionally public.
 */
export const Route = createFileRoute('/api/config')({
  server: {
    handlers: {
      GET: async () => {
        const allowSignup = (process.env.ALLOW_SIGNUP ?? 'true') !== 'false'

        let hasUsers = false
        try {
          const result = await db.execute<{ count: number }>(
            drizzleSql`SELECT count(*)::int AS count FROM "user"`,
          )
          const row = Array.isArray(result)
            ? result[0]
            : (result as unknown as { rows: { count: number }[] }).rows?.[0]
          hasUsers = Number(row?.count ?? 0) > 0
        } catch {
          // DB not reachable yet — report hasUsers: false so the UI can
          // still render the setup screen.
          hasUsers = false
        }

        const kluiAuth = getKluiAuthConfig(process.env)

        const body: PublicConfigDTO = {
          // First user must always be able to sign up (becomes admin),
          // even when ALLOW_SIGNUP=false. After that, the env var decides.
          allowSignup: !hasUsers ? true : allowSignup,
          hasUsers,
          kluiAuthEnabled: kluiAuth.enabled,
          kluiAuthIssuer: kluiAuth.issuer,
        }

        return Response.json(body)
      },
    },
  },
})
