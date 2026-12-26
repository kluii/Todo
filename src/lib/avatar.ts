/**
 * Avatar URL builder — local deterministic identicons.
 *
 * Generated avatars are produced in-process by `minidenticons`: the seed
 * (usually the user's id) deterministically maps to an SVG identicon,
 * returned as a `data:image/svg+xml;utf8,` URI. No external service is
 * involved, so avatars render offline and user ids never leave the
 * instance. Custom uploaded PFPs (`data:image/...`) and Klui Auth SSO
 * avatar URLs (`https://<issuer>/api/avatar/<sub>`) are preserved as-is.
 */

import { minidenticon } from 'minidenticons'

/** Saturation and lightness passed to `minidenticon` for generated avatars. */
const SATURATION = 65
const LIGHTNESS = 50

/**
 * Build a deterministic identicon avatar data URI for a given seed.
 *
 * @param seed - Unique string that determines the avatar (user id, email, …).
 * @returns `data:image/svg+xml;utf8,` URI of the generated SVG identicon.
 */
export function buildAvatarUrl(seed: string): string {
  const svg = minidenticon(seed, SATURATION, LIGHTNESS)
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

/**
 * Resolve the generated avatar URL for a user.
 * Falls back to the user id, then email, when no explicit seed is set.
 */
export function avatarUrlForUser(user: {
  id: string
  email: string
}): string {
  const seed = user.id ?? user.email
  return buildAvatarUrl(seed)
}

/**
 * Resolve the avatar URL to render for a user.
 *
 * Custom uploaded PFPs (`data:image/...`) and trusted HTTPS avatar URLs
 * (Klui Auth SSO, `https://<issuer>/api/avatar/...`) are returned
 * unchanged. Anything else falls back to a local deterministic
 * minidenticon seeded by the user id, then email.
 */
export function resolveAvatarUrl(user: {
  id: string
  email: string
  image?: string | null
}): string {
  const image = user.image
  if (
    image &&
    (image.startsWith('data:image/') || image.startsWith('https://'))
  ) {
    return image
  }
  return avatarUrlForUser(user)
}
