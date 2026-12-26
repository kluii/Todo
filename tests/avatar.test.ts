import { describe, it, expect } from 'vitest'
import { minidenticon } from 'minidenticons'
import {
  buildAvatarUrl,
  avatarUrlForUser,
  resolveAvatarUrl,
} from '~/lib/avatar'

const SVG_PREFIX = 'data:image/svg+xml;utf8,'

describe('avatar', () => {
  describe('buildAvatarUrl', () => {
    it('returns a data:image/svg+xml;utf8 URI', () => {
      expect(buildAvatarUrl('user-123').startsWith(SVG_PREFIX)).toBe(true)
    })

    it('matches minidenticon(seed, 65, 50) output', () => {
      const expected = `${SVG_PREFIX}${encodeURIComponent(minidenticon('user-123', 65, 50))}`
      expect(buildAvatarUrl('user-123')).toBe(expected)
    })

    it('is deterministic for the same seed', () => {
      expect(buildAvatarUrl('user-123')).toBe(buildAvatarUrl('user-123'))
    })

    it('produces different avatars for different seeds', () => {
      expect(buildAvatarUrl('user-123')).not.toBe(buildAvatarUrl('user-456'))
    })

    it('decodes to a valid SVG document', () => {
      const url = buildAvatarUrl('user-123')
      const svg = decodeURIComponent(url.slice(SVG_PREFIX.length))
      expect(svg.startsWith('<svg')).toBe(true)
      expect(svg.includes('</svg>')).toBe(true)
    })

    it('never references the old external Winkfold service', () => {
      expect(buildAvatarUrl('user-123')).not.toContain('winkfold.akoder.xyz')
    })
  })

  describe('avatarUrlForUser', () => {
    it('seeds the identicon from the user id', () => {
      expect(avatarUrlForUser({ id: 'user-123', email: 'a@b.c' })).toBe(
        buildAvatarUrl('user-123'),
      )
    })
  })

  describe('resolveAvatarUrl', () => {
    it('preserves custom uploaded PFP data URLs', () => {
      const dataUrl = 'data:image/png;base64,iVBORw0KGgo='
      expect(
        resolveAvatarUrl({ id: 'user-123', email: 'a@b.c', image: dataUrl }),
      ).toBe(dataUrl)
    })

    it('preserves Klui Auth SSO HTTPS avatar URLs', () => {
      const ssoUrl = 'https://auth.klui.fr/api/avatar/user-123'
      expect(
        resolveAvatarUrl({ id: 'user-123', email: 'a@b.c', image: ssoUrl }),
      ).toBe(ssoUrl)
    })

    it('generates a minidenticon when image is null', () => {
      expect(
        resolveAvatarUrl({ id: 'user-123', email: 'a@b.c', image: null }),
      ).toBe(buildAvatarUrl('user-123'))
    })

    it('generates a minidenticon when image is undefined', () => {
      expect(resolveAvatarUrl({ id: 'user-123', email: 'a@b.c' })).toBe(
        buildAvatarUrl('user-123'),
      )
    })

    it('generates a minidenticon for non-HTTPS external URLs', () => {
      expect(
        resolveAvatarUrl({
          id: 'user-123',
          email: 'a@b.c',
          image: 'http://evil.com/avatar.png',
        }),
      ).toBe(buildAvatarUrl('user-123'))
    })
  })
})
