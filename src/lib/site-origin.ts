/**
 * Resolve the public site origin for absolute OG/Twitter image URLs.
 *
 * Priority: explicit env URL (APP_URL or BETTER_AUTH_URL) wins, then the
 * incoming request origin (honoring X-Forwarded-Proto/Host). Returns null
 * when neither is available so callers can fall back to relative URLs.
 */
export function resolveSiteOrigin(
  envUrl: string | undefined,
  requestOrigin: string | null,
): string | null {
  if (envUrl) return envUrl.replace(/\/+$/, '')
  return requestOrigin
}
