/**
 * Avatar component — renders a custom uploaded profile picture or a
 * Klui Auth SSO avatar when available, otherwise a locally generated
 * minidenticon with monochrome styling and a graceful fallback to
 * initials when the image fails.
 *
 * Generated avatars are deterministic SVG identicons (see `~/lib/avatar`)
 * rendered in grayscale. Custom uploaded PFPs and SSO avatar URLs render
 * in full color without grayscale.
 */

import { useState, useEffect } from 'react'
import { resolveAvatarUrl } from '~/lib/avatar'

interface AvatarProps {
  /** User id — used as fallback seed. */
  userId: string
  /** Display name — used for initials fallback. */
  name: string
  /** Email — used as fallback seed. */
  email?: string
  /** Custom uploaded PFP (data URL) or SSO avatar URL. Overrides the generated identicon. */
  image?: string | null
  /** Size in pixels (width and height). */
  size?: number
  /** Additional CSS classes. */
  className?: string
}

/**
 * Render a user avatar. Custom PFP or SSO avatar when provided, else a
 * generated minidenticon. Falls back to initials on image error.
 */
export function Avatar({
  userId,
  name,
  email,
  image,
  size = 32,
  className = '',
}: AvatarProps) {
  const [errored, setErrored] = useState(false)

  // A new image/user must retry rendering instead of staying stuck
  // on the initials fallback from a previous failure.
  useEffect(() => {
    setErrored(false)
  }, [image, userId])

  const initials = name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  if (errored) {
    return (
      <div
        className={`flex items-center justify-center rounded-full bg-[var(--color-surface-raised)] border border-[var(--color-border-strong)] text-[var(--color-fg-muted)] font-medium select-none ${className}`}
        style={{ width: size, height: size, fontSize: size * 0.4 }}
        aria-label={name}
      >
        {initials}
      </div>
    )
  }

  const url = resolveAvatarUrl({ id: userId, email: email ?? '', image })

  // Custom uploaded PFP or SSO avatar — render in full color, no grayscale.
  if (image) {
    return (
      <img
        src={url}
        alt={name}
        width={size}
        height={size}
        onError={() => setErrored(true)}
        className={`rounded-full border border-[var(--color-border-strong)] object-cover shrink-0 ${className}`}
        style={{ width: size, height: size }}
      />
    )
  }

  // Generated minidenticon — monochrome grayscale styling.
  return (
    <img
      src={url}
      alt={name}
      width={size}
      height={size}
      onError={() => setErrored(true)}
      className={`rounded-full border border-[var(--color-border-strong)] grayscale contrast-125 shrink-0 ${className}`}
      style={{ width: size, height: size }}
    />
  )
}
