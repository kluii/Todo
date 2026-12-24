/**
 * Deterministic fractional ranking (ASCII lexorank).
 *
 * Ranks are strings over a base-36 alphabet (`0-9a-z`), compared
 * lexicographically using plain ASCII order. The scheme is based on
 * fractional indexing: between any two distinct ranks there is always
 * another rank, so items can be reordered by updating a single row.
 *
 * Invariant: a valid rank never ends with the zero digit (`0`). This keeps
 * the ordering dense — there is always room to bisect further.
 *
 * Algorithm (after https://observablehq.com/@dgreensp/implementing-fractional-indexing):
 * 1. Strip the longest common prefix of the two bounds.
 * 2. If the first differing digits have a gap > 1, emit the midpoint digit.
 * 3. If they are consecutive, descend into the lower bound's suffix.
 */

const ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz'
const BASE = ALPHABET.length // 36
const ZERO = ALPHABET[0] // '0'

/** Lookup table: char code -> digit index. */
const DIGIT_INDEX = new Uint8Array(256)
for (let i = 0; i < ALPHABET.length; i++) {
  DIGIT_INDEX[ALPHABET.charCodeAt(i)] = i
}

function digitValue(char: string | undefined): number {
  if (char === undefined) return 0
  return DIGIT_INDEX[char.charCodeAt(0)]
}

/**
 * Compute a rank that sorts strictly between `a` and `b`.
 *
 * Preconditions:
 * - `a < b` lexicographically (when both are non-null)
 * - Neither `a` nor `b` ends with the zero digit
 * - `a` may be null (meaning "negative infinity")
 * - `b` may be null (meaning "positive infinity")
 */
function midpoint(a: string | null, b: string | null): string {
  if (b !== null && a !== null && a >= b) {
    throw new Error(`midpoint: a ("${a}") >= b ("${b}")`)
  }
  if (a !== null && a.endsWith(ZERO)) {
    throw new Error(`midpoint: a ("${a}") has trailing zero`)
  }
  if (b !== null && b.endsWith(ZERO)) {
    throw new Error(`midpoint: b ("${b}") has trailing zero`)
  }

  // Strip the longest common prefix.
  if (b !== null) {
    let n = 0
    const aStr = a ?? ''
    while (n < b.length && (aStr[n] ?? ZERO) === b[n]) n++
    if (n > 0) {
      return b.slice(0, n) + midpoint(aStr.slice(n), b.slice(n))
    }
  }

  // First digits (or lack of digit) are different.
  const digitA = a !== null && a.length > 0 ? digitValue(a[0]) : 0
  const digitB = b !== null && b.length > 0 ? digitValue(b[0]) : BASE

  if (digitB - digitA > 1) {
    const midDigit = Math.round(0.5 * (digitA + digitB))
    return ALPHABET[midDigit]
  }

  // First digits are consecutive.
  if (b !== null && b.length > 1) {
    return b[0]
  }

  // `b` is null or a single digit. Descend into `a`'s suffix.
  const nextA = a !== null ? a.slice(1) : ''
  return ALPHABET[digitA] + midpoint(nextA === '' ? null : nextA, null)
}

/**
 * Return the initial rank for the first item in a list.
 * The midpoint of the entire alphabet space, leaving room on both sides.
 */
export function initialRank(): string {
  return midpoint(null, null)
}

/**
 * Return a rank that sorts strictly after `prev`.
 * Use when appending to the end of a list.
 */
export function rankAfter(prev: string): string {
  return midpoint(prev, null)
}

/**
 * Return a rank that sorts strictly before `next`.
 * Use when prepending to the beginning of a list.
 */
export function rankBefore(next: string): string {
  return midpoint(null, next)
}

/**
 * Return a rank that sorts strictly between `prev` and `next`.
 * Both bounds are exclusive. Pass null for an open bound.
 */
export function rankBetween(
  prev: string | null,
  next: string | null,
): string {
  return midpoint(prev, next)
}

/** Maximum accepted length for a caller-supplied rank. */
export const MAX_RANK_LENGTH = 256

/**
 * Check whether a string is a valid fractional rank.
 *
 * A valid rank is 1-256 chars over the base-36 alphabet and never ends
 * with the zero digit (the density invariant). Used to validate
 * caller-supplied `position` values before they reach the database.
 */
export function isValidRank(rank: string): boolean {
  return (
    typeof rank === 'string' &&
    rank.length > 0 &&
    rank.length <= MAX_RANK_LENGTH &&
    /^[0-9a-z]*[1-9a-z]$/.test(rank)
  )
}

/**
 * Compare two ranks with plain ASCII order — the same ordering
 * `midpoint` assumes. `localeCompare` must NOT be used for ranks: it
 * orders punctuation and case differently and can disagree with the
 * algorithm.
 */
export function compareRanks(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}
