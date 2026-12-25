import { describe, expect, it, vi, beforeEach } from 'vitest'

// Mock the database layer before importing the user service.
vi.mock('~/db', () => {
  const mockDb = {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  }
  return {
    db: mockDb,
    sql: vi.fn(),
  }
})

import { db } from '~/db'
import * as userService from '~/services/user.service'
import type { ResolvedUser } from '~/types/todo'

const mockDb = db as unknown as {
  select: ReturnType<typeof vi.fn>
  update: ReturnType<typeof vi.fn>
}

/**
 * Build a thenable query mock that mimics drizzle's chainable query builder.
 * Each chain method returns the same object; awaiting it resolves to `result`.
 */
function makeQuery(result: unknown) {
  const q: Record<string, unknown> = {
    from: () => q,
    where: () => q,
    limit: () => q,
    set: () => q,
    then: (res: (v: unknown) => void, rej: (e: unknown) => void) =>
      Promise.resolve(result).then(res, rej),
  }
  return q
}

/** Update-chain mock that records the object passed to set(). */
function makeUpdateQuery() {
  const calls: { set: unknown[] } = { set: [] }
  const q: Record<string, unknown> = {
    set: (v: unknown) => {
      calls.set.push(v)
      return q
    },
    where: () => q,
    then: (res: (v: unknown) => void, rej: (e: unknown) => void) =>
      Promise.resolve(undefined).then(res, rej),
  }
  return { query: q, calls }
}

const USER: ResolvedUser = {
  id: 'user-1',
  name: 'Old Name',
  email: 'user@example.com',
  role: 'user',
  image: null,
}

function makeUserRow(overrides: Record<string, unknown> = {}) {
  return {
    id: USER.id,
    name: USER.name,
    email: USER.email,
    role: USER.role,
    image: null,
    createdAt: new Date('2025-01-15T00:00:00Z'),
    updatedAt: new Date('2025-01-15T00:00:00Z'),
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('user.service — updateMe', () => {
  it('trims the name, persists it, and returns the updated DTO', async () => {
    const upd = makeUpdateQuery()
    mockDb.update.mockReturnValue(upd.query)
    mockDb.select.mockReturnValue(
      makeQuery([makeUserRow({ name: 'New Name' })]),
    )

    const result = await userService.updateMe(USER, { name: '  New Name  ' })

    expect(mockDb.update).toHaveBeenCalledOnce()
    expect(upd.calls.set[0]).toMatchObject({ name: 'New Name' })
    expect(result.name).toBe('New Name')
    expect(result.email).toBe(USER.email)
  })

  it('rejects a whitespace-only name without touching the database', async () => {
    await expect(
      userService.updateMe(USER, { name: '   ' }),
    ).rejects.toThrow('Name cannot be empty')
    expect(mockDb.update).not.toHaveBeenCalled()
  })

  it('rejects an empty string name', async () => {
    await expect(userService.updateMe(USER, { name: '' })).rejects.toThrow(
      'Name cannot be empty',
    )
    expect(mockDb.update).not.toHaveBeenCalled()
  })

  it('updates only updatedAt when no name is provided', async () => {
    const upd = makeUpdateQuery()
    mockDb.update.mockReturnValue(upd.query)
    mockDb.select.mockReturnValue(makeQuery([makeUserRow()]))

    const result = await userService.updateMe(USER, {})

    expect(mockDb.update).toHaveBeenCalledOnce()
    expect(upd.calls.set[0]).not.toHaveProperty('name')
    expect(result.name).toBe(USER.name)
  })
})
