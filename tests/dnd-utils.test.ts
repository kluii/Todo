import { describe, it, expect } from 'vitest'
import {
  computeMoveRank,
  computeCrossDayRank,
} from '~/hooks/dnd-utils'
import { compareRanks } from '~/services/lexorank'

describe('computeMoveRank', () => {
  const items = [
    { id: 'a', position: 'a' },
    { id: 'b', position: 'm' },
    { id: 'c', position: 'z' },
  ]

  it('moves an item down past another', () => {
    // Move 'a' after 'b': result should sort between 'm' and 'z'
    const rank = computeMoveRank(items, 'a', 'b')
    expect(compareRanks(rank, 'm')).toBe(1)
    expect(compareRanks(rank, 'z')).toBe(-1)
  })

  it('moves an item up before another', () => {
    // Move 'c' before 'a': result should sort before 'a'
    const rank = computeMoveRank(items, 'c', 'a')
    expect(compareRanks(rank, 'a')).toBe(-1)
  })

  it('moves an item to the end (overId=null)', () => {
    const rank = computeMoveRank(items, 'a', null)
    expect(compareRanks(rank, 'z')).toBe(1)
  })

  it('handles single-item list', () => {
    const rank = computeMoveRank([{ id: 'a', position: 'm' }], 'a', null)
    expect(typeof rank).toBe('string')
    expect(rank.length).toBeGreaterThan(0)
  })

  it('handles empty list', () => {
    const rank = computeMoveRank([], 'x', null)
    expect(typeof rank).toBe('string')
    expect(rank.length).toBeGreaterThan(0)
  })

  // Exact-rank regression tests: same-day drag must produce the precise
  // lexorank computed from the PRE-move list. The useMoveTask hook computes
  // the position before mutating the cache; these lock in the expected values.

  it('same-day drag-down produces exact rank (a over b)', () => {
    // Moving 'a' (pos 'a') down over 'b' (pos 'm'): lands between 'm' and 'z'.
    expect(computeMoveRank(items, 'a', 'b')).toBe('t')
  })

  it('same-day drag-down produces exact rank (a over c)', () => {
    // Moving 'a' down over 'c' (pos 'z'): lands after 'z'.
    expect(computeMoveRank(items, 'a', 'c')).toBe('zi')
  })

  it('same-day drag-down produces exact rank (b over c)', () => {
    // Moving 'b' (pos 'm') down over 'c' (pos 'z'): lands after 'z'.
    expect(computeMoveRank(items, 'b', 'c')).toBe('zi')
  })

  it('same-day drag-up produces exact rank (c over a)', () => {
    // Moving 'c' (pos 'z') up over 'a' (pos 'a'): lands before 'a'.
    expect(computeMoveRank(items, 'c', 'a')).toBe('5')
  })

  it('same-day drag-up produces exact rank (c over b)', () => {
    // Moving 'c' up over 'b' (pos 'm'): lands between 'a' and 'm'.
    expect(computeMoveRank(items, 'c', 'b')).toBe('g')
  })

  it('same-day drag-up produces exact rank (b over a)', () => {
    // Moving 'b' up over 'a' (pos 'a'): lands before 'a'.
    expect(computeMoveRank(items, 'b', 'a')).toBe('5')
  })
})

describe('computeCrossDayRank', () => {
  it('returns initial rank for an empty target day', () => {
    const rank = computeCrossDayRank([], null)
    expect(typeof rank).toBe('string')
    expect(rank.length).toBeGreaterThan(0)
  })

  it('appends to the end when overTaskId is null', () => {
    const target = [
      { id: 'a', position: 'a' },
      { id: 'b', position: 'z' },
    ]
    const rank = computeCrossDayRank(target, null)
    expect(compareRanks(rank, 'z')).toBe(1)
  })

  it('inserts before the hovered task', () => {
    const target = [
      { id: 'a', position: 'a' },
      { id: 'b', position: 'm' },
      { id: 'c', position: 'z' },
    ]
    const rank = computeCrossDayRank(target, 'b')
    expect(compareRanks(rank, 'a')).toBe(1)
    expect(compareRanks(rank, 'm')).toBe(-1)
  })

  it('prepends when hovering the first task', () => {
    const target = [{ id: 'a', position: 'm' }]
    const rank = computeCrossDayRank(target, 'a')
    expect(compareRanks(rank, 'm')).toBe(-1)
  })
})
