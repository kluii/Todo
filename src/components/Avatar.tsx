/**
 * Avatar component — renders a custom uploaded profile picture when
 * available, otherwise a Winkfold-generated avatar with monochrome
 * styling and a graceful fallback to initials when the image fails.
 *
 * The Winkfold style pack is fetched from `GET /api/config` and cached
 * via TanStack Query. Generated avatars are rendered in grayscale.
 * Custom uploaded PFPs render in full color without grayscale.
 */

import { useState, useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { avatarUrlForUser, type WinkfoldStyle } from '~/lib/avatar'
import { getConfig } from '~/lib/api-client'

interface AvatarProps {
  /** User id — used as fallback seed. */
  userId: string
  /** Display name — used for initials fallback. */
  name: string
  /** Email — used as fallback seed. */
  email?: string
  /** Custom uploaded profile picture (data URL). Overrides Winkfold. */
  image?: string | null
  /** Size in pixels (width and height). */
  size?: number
  /** Additional CSS classes. */
  className?: string
}

/** Hook to get the active Winkfold style from server config. */
export function useWinkfoldStyle(): WinkfoldStyle {
  const { data } = useQuery({
    queryKey: ['config'],
    queryFn: getConfig,
    staleTime: Infinity,
  })
  return (data?.winkfoldStyle as WinkfoldStyle) ?? 'stamps'
}

/**
 * Render a user avatar. Custom PFP when provided, else Winkfold.
 * Falls back to initials on image error.
 */
export function Avatar({
  userId,
  name,
  email,
  image,
  size = 32,
  className = '',
}: AvatarProps) {
  const style = useWinkfoldStyle()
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

  // Custom uploaded PFP — render in full color, no grayscale.
  if (image) {
    return (
      <img
        src={image}
        alt={name}
        width={size}
        height={size}
        onError={() => setErrored(true)}
        className={`rounded-full border border-[var(--color-border-strong)] object-cover shrink-0 ${className}`}
        style={{ width: size, height: size }}
      />
    )
  }

  // Generated Winkfold avatar — monochrome grayscale styling.
  const url = avatarUrlForUser({ id: userId, email: email ?? '' }, style)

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
