/**
 * Klui Hub Widget authentication — JWT verification and user resolution.
 *
 * The widget endpoint (`GET /api/v1/widget`) is called server-to-server by
 * Klui Hub, which signs a short-lived EdDSA JWT with its own key. This module
 * verifies that token against Klui Auth's JWKS endpoint and resolves the
 * subject to a local Todo user via the Better Auth `account` table.
 *
 * No user is ever auto-created from a widget call: if the `sub` has no
 * linked `klui` account row, the result carries `userId: null` and the
 * route returns an empty `linked: false` payload.
 */

import { createRemoteJWKSet, jwtVerify } from 'jose'
import { and, eq } from 'drizzle-orm'
import { db } from '~/db'
import { account } from '~/db/schema'
import { getKluiAuthConfig } from '~/lib/klui-auth'

/** Verified identity extracted from a widget JWT payload. */
export interface WidgetIdentity {
  sub: string
  email?: string
}

/** Result of a successful widget token verification. */
export interface WidgetAuthResult {
  /** Local Todo user ID, or null when the Klui Auth sub is not linked. */
  userId: string | null
  identity: WidgetIdentity
}

/** Env shape required to enable widget auth (same as Klui Auth SSO). */
export interface WidgetAuthEnv {
  KLUI_AUTH_ISSUER?: string
  KLUI_AUTH_CLIENT_ID?: string
  KLUI_AUTH_CLIENT_SECRET?: string
}

/**
 * Verify the `Authorization: Bearer <token>` header on a widget request.
 *
 * Returns null when SSO is not configured, the header is missing/malformed,
 * or the JWT fails verification (bad signature, wrong issuer, wrong
 * audience, expired, wrong algorithm). Never throws.
 *
 * @param request - The incoming Fetch API request.
 * @param env - Environment variables (defaults to process.env).
 */
export async function verifyWidgetRequest(
  request: Request,
  env: WidgetAuthEnv = process.env,
): Promise<WidgetAuthResult | null> {
  const config = getKluiAuthConfig(env)
  if (!config.enabled || !config.issuer) return null

  const authHeader = request.headers.get('authorization')
  if (!authHeader || !/^bearer\s+/i.test(authHeader)) return null

  const token = authHeader.replace(/^bearer\s+/i, '').trim()
  if (!token) return null

  const issuer = config.issuer

  let payload
  try {
    const JWKS = createRemoteJWKSet(new URL(`${issuer}/api/auth/jwks`))
    const verified = await jwtVerify(token, JWKS, {
      issuer: `${issuer}/api/auth`,
      audience: 'klui-todo',
      algorithms: ['EdDSA'],
    })
    payload = verified.payload
  } catch {
    return null
  }

  const sub = payload.sub
  if (!sub || typeof sub !== 'string') return null

  const identity: WidgetIdentity = {
    sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  }

  // Resolve the local user via the Better Auth account link table.
  // providerId 'klui' is the genericOAuth provider ID configured in auth.ts.
  const rows = await db
    .select({ userId: account.userId })
    .from(account)
    .where(and(eq(account.providerId, 'klui'), eq(account.accountId, sub)))
    .limit(1)

  return {
    userId: rows[0]?.userId ?? null,
    identity,
  }
}
