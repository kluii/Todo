/**
 * Klui Auth OIDC SSO — shared helpers.
 *
 * Pure functions for env detection, discovery URL construction, profile
 * mapping, and end-session URL building. No side effects, no imports from
 * better-auth — safe to unit test in isolation.
 */

/** Raw OIDC profile returned by Klui Auth's userinfo endpoint. */
export interface KluiAuthProfile {
  sub?: string | number | null
  name?: string | null
  email?: string | null
  email_verified?: boolean
  picture?: string | null
  [key: string]: unknown
}

/** Mapped user fields returned by `mapKluiAuthProfile`. */
export interface KluiAuthMappedUser {
  name: string | undefined
  email: string | null | undefined
  emailVerified: boolean | undefined
  image: string | undefined
  [key: string]: unknown
}

/**
 * Read the Klui Auth OIDC configuration from the environment.
 *
 * SSO is enabled if and only if all three vars are non-empty after
 * trimming. The issuer is normalized (trimmed, trailing slash stripped).
 */
export function getKluiAuthConfig(env: {
  KLUI_AUTH_ISSUER?: string
  KLUI_AUTH_CLIENT_ID?: string
  KLUI_AUTH_CLIENT_SECRET?: string
}): {
  enabled: boolean
  issuer: string | null
  clientId: string | null
  clientSecret: string | null
} {
  const issuer = (env.KLUI_AUTH_ISSUER ?? '').trim().replace(/\/+$/, '')
  const clientId = (env.KLUI_AUTH_CLIENT_ID ?? '').trim()
  const clientSecret = (env.KLUI_AUTH_CLIENT_SECRET ?? '').trim()

  const enabled = issuer !== '' && clientId !== '' && clientSecret !== ''

  return {
    enabled,
    issuer: enabled ? issuer : null,
    clientId: enabled ? clientId : null,
    clientSecret: enabled ? clientSecret : null,
  }
}

/**
 * Build the OIDC discovery URL from a normalized issuer.
 * Returns null when the issuer is empty.
 */
export function buildDiscoveryUrl(issuer: string): string | null {
  const trimmed = issuer.trim().replace(/\/+$/, '')
  if (!trimmed) return null
  return `${trimmed}/.well-known/openid-configuration`
}

/**
 * Map a Klui Auth OIDC profile to Better Auth user fields.
 *
 * Avatar fallback: when the provider sends no `picture`, derive a stable
 * URL from the issuer and the subject (`${issuer}/api/avatar/${sub}`) so
 * the avatar is deterministic across logins.
 */
export function mapKluiAuthProfile(
  profile: KluiAuthProfile,
  issuer: string,
): KluiAuthMappedUser {
  const normalizedIssuer = issuer.trim().replace(/\/+$/, '')
  const sub = profile.sub != null ? String(profile.sub) : ''
  return {
    name: (profile.name as string | null | undefined) ?? undefined,
    email: (profile.email as string | null | undefined) ?? null,
    emailVerified:
      profile.email_verified === true ? true : undefined,
    image:
      (profile.picture as string | null | undefined) ??
      (sub ? `${normalizedIssuer}/api/avatar/${sub}` : undefined),
  }
}

/**
 * Check whether an avatar URL is a trusted Klui Auth avatar.
 *
 * When SSO is enabled, avatars come from the identity provider as HTTPS
 * URLs under `${issuer}/api/avatar/`. These must bypass the local data-URL
 * validation in `databaseHooks`.
 */
export function isKluiAuthAvatarUrl(
  url: string,
  issuer: string | null,
): boolean {
  if (!issuer) return false
  const normalizedIssuer = issuer.trim().replace(/\/+$/, '')
  if (!normalizedIssuer) return false
  return url.startsWith(`${normalizedIssuer}/api/avatar/`)
}

/**
 * Build the Klui Auth end-session (global logout) URL.
 *
 * After local sign-out, the browser is redirected here so the SSO session
 * at Klui Auth is also terminated, then sent back to `postLogoutRedirect`.
 * Klui Auth runs Better Auth, which serves its OIDC endpoints under
 * `/api/auth/oauth2/`.
 */
export function buildEndSessionUrl(
  issuer: string,
  postLogoutRedirect: string,
): string {
  const normalizedIssuer = issuer.trim().replace(/\/+$/, '')
  return `${normalizedIssuer}/api/auth/oauth2/end-session?post_logout_redirect_uri=${encodeURIComponent(postLogoutRedirect)}`
}
