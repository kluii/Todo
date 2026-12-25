import { describe, it, expect } from 'vitest'
import {
  getKluiAuthConfig,
  buildDiscoveryUrl,
  mapKluiAuthProfile,
  buildEndSessionUrl,
  isKluiAuthAvatarUrl,
} from '~/lib/klui-auth'

describe('klui-auth', () => {
  describe('getKluiAuthConfig', () => {
    it('returns disabled when all env vars are missing', () => {
      const result = getKluiAuthConfig({})
      expect(result.enabled).toBe(false)
      expect(result.issuer).toBeNull()
      expect(result.clientId).toBeNull()
      expect(result.clientSecret).toBeNull()
    })

    it('returns disabled when only issuer is set', () => {
      const result = getKluiAuthConfig({
        KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
      })
      expect(result.enabled).toBe(false)
      expect(result.issuer).toBeNull()
    })

    it('returns disabled when issuer and clientId are set but secret is missing', () => {
      const result = getKluiAuthConfig({
        KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
        KLUI_AUTH_CLIENT_ID: 'my-client-id',
      })
      expect(result.enabled).toBe(false)
    })

    it('returns disabled when any value is empty string', () => {
      const result = getKluiAuthConfig({
        KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
        KLUI_AUTH_CLIENT_ID: 'my-client-id',
        KLUI_AUTH_CLIENT_SECRET: '',
      })
      expect(result.enabled).toBe(false)
    })

    it('returns disabled when any value is whitespace-only', () => {
      const result = getKluiAuthConfig({
        KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
        KLUI_AUTH_CLIENT_ID: 'my-client-id',
        KLUI_AUTH_CLIENT_SECRET: '   ',
      })
      expect(result.enabled).toBe(false)
    })

    it('returns enabled when all three vars are non-empty', () => {
      const result = getKluiAuthConfig({
        KLUI_AUTH_ISSUER: 'https://auth.klui.fr',
        KLUI_AUTH_CLIENT_ID: 'my-client-id',
        KLUI_AUTH_CLIENT_SECRET: 'my-client-secret',
      })
      expect(result.enabled).toBe(true)
      expect(result.issuer).toBe('https://auth.klui.fr')
      expect(result.clientId).toBe('my-client-id')
      expect(result.clientSecret).toBe('my-client-secret')
    })

    it('strips trailing slash from issuer', () => {
      const result = getKluiAuthConfig({
        KLUI_AUTH_ISSUER: 'https://auth.klui.fr/',
        KLUI_AUTH_CLIENT_ID: 'id',
        KLUI_AUTH_CLIENT_SECRET: 'secret',
      })
      expect(result.enabled).toBe(true)
      expect(result.issuer).toBe('https://auth.klui.fr')
    })

    it('trims whitespace from all values', () => {
      const result = getKluiAuthConfig({
        KLUI_AUTH_ISSUER: '  https://auth.klui.fr  ',
        KLUI_AUTH_CLIENT_ID: '  id  ',
        KLUI_AUTH_CLIENT_SECRET: '  secret  ',
      })
      expect(result.enabled).toBe(true)
      expect(result.issuer).toBe('https://auth.klui.fr')
      expect(result.clientId).toBe('id')
      expect(result.clientSecret).toBe('secret')
    })
  })

  describe('buildDiscoveryUrl', () => {
    it('builds discovery URL from issuer', () => {
      expect(buildDiscoveryUrl('https://auth.klui.fr')).toBe(
        'https://auth.klui.fr/.well-known/openid-configuration',
      )
    })

    it('strips trailing slash before appending path', () => {
      expect(buildDiscoveryUrl('https://auth.klui.fr/')).toBe(
        'https://auth.klui.fr/.well-known/openid-configuration',
      )
    })

    it('returns null for empty issuer', () => {
      expect(buildDiscoveryUrl('')).toBeNull()
      expect(buildDiscoveryUrl('   ')).toBeNull()
    })
  })

  describe('mapKluiAuthProfile', () => {
    const issuer = 'https://auth.klui.fr'

    it('maps all standard fields', () => {
      const result = mapKluiAuthProfile(
        {
          sub: 'user-123',
          name: 'Ada Lovelace',
          email: 'ada@example.com',
          email_verified: true,
          picture: 'https://auth.klui.fr/avatar.png',
        },
        issuer,
      )
      expect(result.name).toBe('Ada Lovelace')
      expect(result.email).toBe('ada@example.com')
      expect(result.emailVerified).toBe(true)
      expect(result.image).toBe('https://auth.klui.fr/avatar.png')
    })

    it('returns null email when missing', () => {
      const result = mapKluiAuthProfile({ sub: 'u1' }, issuer)
      expect(result.email).toBeNull()
    })

    it('falls back to issuer-based avatar URL when picture is missing', () => {
      const result = mapKluiAuthProfile(
        {
          sub: 'user-123',
          name: 'Ada',
          email: 'ada@example.com',
        },
        issuer,
      )
      expect(result.image).toBe('https://auth.klui.fr/api/avatar/user-123')
    })

    it('strips trailing slash from issuer in avatar fallback', () => {
      const result = mapKluiAuthProfile(
        { sub: 'user-123' },
        'https://auth.klui.fr/',
      )
      expect(result.image).toBe('https://auth.klui.fr/api/avatar/user-123')
    })

    it('handles email_verified false', () => {
      const result = mapKluiAuthProfile(
        { sub: 'u1', email_verified: false },
        issuer,
      )
      expect(result.emailVerified).toBeUndefined()
    })

    it('handles missing email_verified as undefined', () => {
      const result = mapKluiAuthProfile({ sub: 'u1' }, issuer)
      expect(result.emailVerified).toBeUndefined()
    })

    it('returns undefined image when sub is missing and no picture', () => {
      const result = mapKluiAuthProfile({}, issuer)
      expect(result.image).toBeUndefined()
    })

    it('prefers picture over fallback', () => {
      const result = mapKluiAuthProfile(
        { sub: 'u1', picture: 'https://cdn.example.com/pic.png' },
        issuer,
      )
      expect(result.image).toBe('https://cdn.example.com/pic.png')
    })
  })

  describe('buildEndSessionUrl', () => {
    it('builds end-session URL with encoded redirect', () => {
      const url = buildEndSessionUrl(
        'https://auth.klui.fr',
        'https://todo.klui.fr/login',
      )
      expect(url).toBe(
        'https://auth.klui.fr/api/auth/oauth2/end-session?post_logout_redirect_uri=' +
          encodeURIComponent('https://todo.klui.fr/login'),
      )
    })

    it('strips trailing slash from issuer', () => {
      const url = buildEndSessionUrl(
        'https://auth.klui.fr/',
        'https://todo.klui.fr/login',
      )
      expect(url).toContain(
        'https://auth.klui.fr/api/auth/oauth2/end-session',
      )
      expect(url).not.toContain('//api/auth')
    })

    it('encodes special characters in redirect URI', () => {
      const url = buildEndSessionUrl(
        'https://auth.klui.fr',
        'https://todo.klui.fr/login?foo=bar&baz=1',
      )
      expect(url).toContain(
        encodeURIComponent('https://todo.klui.fr/login?foo=bar&baz=1'),
      )
    })
  })

  describe('isKluiAuthAvatarUrl', () => {
    const issuer = 'https://auth.klui.fr'

    it('returns true for issuer avatar URLs', () => {
      expect(
        isKluiAuthAvatarUrl('https://auth.klui.fr/api/avatar/user-123', issuer),
      ).toBe(true)
    })

    it('returns true when issuer has trailing slash', () => {
      expect(
        isKluiAuthAvatarUrl(
          'https://auth.klui.fr/api/avatar/user-123',
          'https://auth.klui.fr/',
        ),
      ).toBe(true)
    })

    it('returns false for non-issuer HTTPS URLs', () => {
      expect(
        isKluiAuthAvatarUrl('https://evil.com/api/avatar/user-123', issuer),
      ).toBe(false)
      expect(
        isKluiAuthAvatarUrl('https://auth.klui.fr/other/path', issuer),
      ).toBe(false)
    })

    it('returns false for data URLs', () => {
      expect(
        isKluiAuthAvatarUrl('data:image/png;base64,xxxx', issuer),
      ).toBe(false)
    })

    it('returns false when issuer is null', () => {
      expect(
        isKluiAuthAvatarUrl('https://auth.klui.fr/api/avatar/user-123', null),
      ).toBe(false)
    })

    it('returns false when issuer is empty', () => {
      expect(
        isKluiAuthAvatarUrl('https://auth.klui.fr/api/avatar/user-123', ''),
      ).toBe(false)
    })

    it('returns false for partial domain matches', () => {
      expect(
        isKluiAuthAvatarUrl('https://auth.klui.fr.evil.com/api/avatar/u1', issuer),
      ).toBe(false)
    })
  })
})
