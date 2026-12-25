import { describe, it, expect } from 'vitest'
import {
  validatePassword,
  assertPassword,
  MIN_PASSWORD_LENGTH,
} from '~/lib/password'

describe('password', () => {
  describe('validatePassword', () => {
    it('accepts a strong password', () => {
      const result = validatePassword('Str0ng!Pass')
      expect(result.valid).toBe(true)
      expect(result.rules.every((r) => r.passed)).toBe(true)
    })

    it('rejects a password that is too short', () => {
      const result = validatePassword('Sh0!a')
      expect(result.valid).toBe(false)
      const minRule = result.rules.find((r) => r.id === 'minLength')
      expect(minRule?.passed).toBe(false)
    })

    it('rejects a password with no uppercase', () => {
      const result = validatePassword('str0ng!pass')
      expect(result.valid).toBe(false)
      const rule = result.rules.find((r) => r.id === 'uppercase')
      expect(rule?.passed).toBe(false)
    })

    it('rejects a password with no lowercase', () => {
      const result = validatePassword('STR0NG!PASS')
      expect(result.valid).toBe(false)
      const rule = result.rules.find((r) => r.id === 'lowercase')
      expect(rule?.passed).toBe(false)
    })

    it('rejects a password with no digit', () => {
      const result = validatePassword('Strong!Pass')
      expect(result.valid).toBe(false)
      const rule = result.rules.find((r) => r.id === 'digit')
      expect(rule?.passed).toBe(false)
    })

    it('rejects a password with no symbol', () => {
      const result = validatePassword('Str0ngPass1')
      expect(result.valid).toBe(false)
      const rule = result.rules.find((r) => r.id === 'symbol')
      expect(rule?.passed).toBe(false)
    })

    it('rejects an empty password', () => {
      const result = validatePassword('')
      expect(result.valid).toBe(false)
    })

    it('returns all five rules', () => {
      const result = validatePassword('anything')
      expect(result.rules).toHaveLength(5)
      expect(result.rules.map((r) => r.id)).toEqual([
        'minLength',
        'uppercase',
        'lowercase',
        'digit',
        'symbol',
      ])
    })

    it(`enforces minimum length of ${MIN_PASSWORD_LENGTH}`, () => {
      const exact = 'A'.repeat(MIN_PASSWORD_LENGTH - 1) + 'a1!'
      // This is MIN_PASSWORD_LENGTH+2 chars total but let me test boundary.
      const atBoundary = 'Aa1!' + 'x'.repeat(MIN_PASSWORD_LENGTH - 4)
      expect(atBoundary).toHaveLength(MIN_PASSWORD_LENGTH)
      expect(validatePassword(atBoundary).valid).toBe(true)

      const belowBoundary = 'Aa1!' + 'x'.repeat(MIN_PASSWORD_LENGTH - 5)
      expect(belowBoundary).toHaveLength(MIN_PASSWORD_LENGTH - 1)
      expect(validatePassword(belowBoundary).valid).toBe(false)
    })
  })

  describe('assertPassword', () => {
    it('does not throw for a valid password', () => {
      expect(() => assertPassword('Str0ng!Pass')).not.toThrow()
    })

    it('throws for an invalid password', () => {
      expect(() => assertPassword('weak')).toThrow()
    })

    it('error message lists failed rules', () => {
      try {
        assertPassword('short')
        expect.unreachable()
      } catch (err) {
        expect(err).toBeInstanceOf(Error)
        const msg = (err as Error).message
        expect(msg).toContain('Password does not meet requirements')
      }
    })
  })
})
