/**
 * Winkfold avatar URL builder.
 *
 * Avatars are generated externally by the Winkfold service. The seed
 * (usually the user's id) and the style pack determine the rendered avatar.
 * The palette is monochrome by design.
 */

/** Valid Winkfold style packs. */
export const WINKFOLD_STYLES = [
  'all',
  'doodles',
  'blocks',
  'profiles',
  'bloom',
  'stamps',
  'pixels',
  'blots',
] as const

export type WinkfoldStyle = (typeof WINKFOLD_STYLES)[number]

/** Default style pack when `WINKFOLD_STYLE` is unset or invalid. */
export const DEFAULT_WINKFOLD_STYLE: WinkfoldStyle = 'stamps'

/** Base URL of the Winkfold avatar service. */
const WINKFOLD_BASE_URL = 'https://winkfold.akoder.xyz/api/avatar'

/**
 * Validate a style string against the known Winkfold packs.
 * Returns the default style when the input is not a valid pack.
 */
export function parseWinkfoldStyle(
  style: string | undefined | null,
): WinkfoldStyle {
  if (!style) return DEFAULT_WINKFOLD_STYLE
  const normalized = style.trim().toLowerCase()
  return (WINKFOLD_STYLES as readonly string[]).includes(normalized)
    ? (normalized as WinkfoldStyle)
    : DEFAULT_WINKFOLD_STYLE
}

/**
 * Build a Winkfold avatar URL for a given seed and style pack.
 *
 * @param seed - Unique string that determines the avatar (user id, email, …).
 * @param pack - Winkfold style pack. Defaults to `DEFAULT_WINKFOLD_STYLE`.
 * @returns Fully-qualified avatar URL with URL-encoded query params.
 */
export function buildAvatarUrl(
  seed: string,
  pack: WinkfoldStyle = DEFAULT_WINKFOLD_STYLE,
): string {
  const name = encodeURIComponent(seed)
  const style = encodeURIComponent(pack)
  return `${WINKFOLD_BASE_URL}?name=${name}&pack=${style}`
}

/**
 * Resolve the avatar URL for a user.
 * Falls back to the user id, then email, when no explicit seed is set.
 */
export function avatarUrlForUser(
  user: { id: string; email: string },
  pack: WinkfoldStyle = DEFAULT_WINKFOLD_STYLE,
): string {
  const seed = user.id ?? user.email
  return buildAvatarUrl(seed, pack)
}
