import { describe, it, expect } from 'vitest'
import {
  initialRank,
  rankAfter,
  rankBefore,
  rankBetween,
  isValidRank,
  compareRanks,
  MAX_RANK_LENGTH,
} from '~/services/lexorank'

describe('lexorank', () => {
  describe('initialRank', () => {
    it('returns a valid rank', () => {
      const rank = initialRank()
      expect(isValidRank(rank)).toBe(true)
    })

    it('is deterministic', () => {
      expect(initialRank()).toBe(initialRank())
    })
  })

  describe('rankAfter', () => {
    it('returns a rank that sorts after the input', () => {
      const a = initialRank()
      const b = rankAfter(a)
      expect(compareRanks(a, b)).toBe(-1)
      expect(isValidRank(b)).toBe(true)
    })

    it('can chain indefinitely', () => {
      let rank = initialRank()
      for (let i = 0; i < 100; i++) {
        const next = rankAfter(rank)
        expect(compareRanks(rank, next)).toBe(-1)
        expect(isValidRank(next)).toBe(true)
        rank = next
      }
    })
  })

  describe('rankBefore', () => {
    it('returns a rank that sorts before the input', () => {
      const b = initialRank()
      const a = rankBefore(b)
      expect(compareRanks(a, b)).toBe(-1)
      expect(isValidRank(a)).toBe(true)
    })

    it('can chain indefinitely', () => {
      let rank = initialRank()
      for (let i = 0; i < 100; i++) {
        const prev = rankBefore(rank)
        expect(compareRanks(prev, rank)).toBe(-1)
        expect(isValidRank(prev)).toBe(true)
        rank = prev
      }
    })
  })

  describe('rankBetween', () => {
    it('returns a rank between two bounds', () => {
      const a = initialRank()
      const c = rankAfter(a)
      const b = rankBetween(a, c)
      expect(compareRanks(a, b)).toBe(-1)
      expect(compareRanks(b, c)).toBe(-1)
      expect(isValidRank(b)).toBe(true)
    })

    it('handles null lower bound (beginning)', () => {
      const b = initialRank()
      const a = rankBetween(null, b)
      expect(compareRanks(a, b)).toBe(-1)
      expect(isValidRank(a)).toBe(true)
    })

    it('handles null upper bound (end)', () => {
      const a = initialRank()
      const b = rankBetween(a, null)
      expect(compareRanks(a, b)).toBe(-1)
      expect(isValidRank(b)).toBe(true)
    })

    it('handles both null (midpoint of space)', () => {
      const rank = rankBetween(null, null)
      expect(isValidRank(rank)).toBe(true)
      expect(rank).toBe(initialRank())
    })

    it('can bisect indefinitely between two adjacent ranks', () => {
      let a = initialRank()
      let b = rankAfter(a)
      for (let i = 0; i < 50; i++) {
        const mid = rankBetween(a, b)
        expect(compareRanks(a, mid)).toBe(-1)
        expect(compareRanks(mid, b)).toBe(-1)
        expect(isValidRank(mid)).toBe(true)
        // Alternate which side we bisect to test both directions.
        if (i % 2 === 0) b = mid
        else a = mid
      }
    })

    it('throws when a >= b', () => {
      const a = initialRank()
      expect(() => rankBetween(a, a)).toThrow()
      const b = rankBefore(a)
      expect(() => rankBetween(a, b)).toThrow()
    })
  })

  describe('isValidRank', () => {
    it('accepts valid ranks', () => {
      expect(isValidRank('a')).toBe(true)
      expect(isValidRank('0')).toBe(false) // trailing zero
      expect(isValidRank('i')).toBe(true)
      expect(isValidRank('a1')).toBe(true)
      expect(isValidRank('zz')).toBe(true)
      expect(isValidRank('0a')).toBe(true)
      expect(isValidRank('9')).toBe(true)
    })

    it('rejects ranks ending in zero', () => {
      expect(isValidRank('a0')).toBe(false)
      expect(isValidRank('10')).toBe(false)
      expect(isValidRank('0')).toBe(false)
    })

    it('rejects empty strings', () => {
      expect(isValidRank('')).toBe(false)
    })

    it('rejects uppercase', () => {
      expect(isValidRank('A')).toBe(false)
      expect(isValidRank('aB')).toBe(false)
    })

    it('rejects special characters', () => {
      expect(isValidRank('a-')).toBe(false)
      expect(isValidRank('a_b')).toBe(false)
      expect(isValidRank('a.b')).toBe(false)
    })

    it('rejects ranks exceeding max length', () => {
      const long = 'a'.repeat(MAX_RANK_LENGTH + 1)
      expect(isValidRank(long)).toBe(false)
      const exact = 'a'.repeat(MAX_RANK_LENGTH)
      expect(isValidRank(exact)).toBe(true)
    })

    it('rejects non-strings', () => {
      expect(isValidRank(null as unknown as string)).toBe(false)
      expect(isValidRank(undefined as unknown as string)).toBe(false)
      expect(isValidRank(123 as unknown as string)).toBe(false)
    })
  })

  describe('compareRanks', () => {
    it('uses ASCII ordering', () => {
      expect(compareRanks('a', 'b')).toBe(-1)
      expect(compareRanks('b', 'a')).toBe(1)
      expect(compareRanks('a', 'a')).toBe(0)
      expect(compareRanks('0', '1')).toBe(-1)
      expect(compareRanks('9', 'a')).toBe(-1)
      expect(compareRanks('a', 'aa')).toBe(-1)
    })
  })
})
