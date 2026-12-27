import { describe, expect, it } from 'vitest'
import { resolveSiteOrigin } from '~/lib/site-origin'

describe('resolveSiteOrigin', () => {
  it('prefers env URL over request origin', () => {
    expect(
      resolveSiteOrigin('https://todo.klui.fr', 'http://localhost:3003'),
    ).toBe('https://todo.klui.fr')
  })

  it('strips trailing slashes from env URL', () => {
    expect(resolveSiteOrigin('https://todo.klui.fr/', null)).toBe(
      'https://todo.klui.fr',
    )
    expect(resolveSiteOrigin('https://todo.klui.fr///', null)).toBe(
      'https://todo.klui.fr',
    )
  })

  it('falls back to request origin when env URL is absent', () => {
    expect(resolveSiteOrigin(undefined, 'https://todo.klui.fr')).toBe(
      'https://todo.klui.fr',
    )
  })

  it('returns null when neither env URL nor request origin is available', () => {
    expect(resolveSiteOrigin(undefined, null)).toBeNull()
  })

  it('returns null when env URL is empty string and no request origin', () => {
    expect(resolveSiteOrigin('', null)).toBeNull()
  })
})
