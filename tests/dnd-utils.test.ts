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
