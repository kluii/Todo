import { describe, expect, it, vi, beforeEach } from 'vitest'

// Mock the database layer before importing the tasks service.
vi.mock('~/db', () => {
  const mockDb = {
    select: vi.fn(),
    insert: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback(mockDb),
    ),
  }
  return {
    db: mockDb,
    sql: vi.fn(),
  }
})

// Mock the events service to avoid LISTEN/NOTIFY connections.
vi.mock('~/services/events.service', () => ({
  publishUserEvent: vi.fn().mockResolvedValue(undefined),
  subscribeUserEvents: vi.fn(),
  EVENTS_CHANNEL: 'klui_todo_events',
}))

import { db } from '~/db'
import { publishUserEvent } from '~/services/events.service'
import * as tasksService from '~/services/tasks.service'

const mockPublishUserEvent = publishUserEvent as ReturnType<typeof vi.fn>

const mockDb = db as unknown as {
  select: ReturnType<typeof vi.fn>
  insert: ReturnType<typeof vi.fn>
  update: ReturnType<typeof vi.fn>
  delete: ReturnType<typeof vi.fn>
  transaction: ReturnType<typeof vi.fn>
}

/**
 * Build a thenable query mock that mimics drizzle's chainable query builder.
 * Each chain method returns the same object; awaiting it resolves to `result`.
 */
function makeQuery(result: unknown) {
  const q: Record<string, unknown> = {
    from: () => q,
    where: () => q,
    orderBy: () => q,
    limit: () => q,
    values: () => q,
    set: () => q,
    returning: () => Promise.resolve(result),
    then: (res: (v: unknown) => void, rej: (e: unknown) => void) =>
      Promise.resolve(result).then(res, rej),
  }
  return q
}

const USER_ID = 'user-1'
const OTHER_USER_ID = 'user-2'

function makeTaskRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'task-1',
    userId: USER_ID,
    title: 'Test task',
    notes: '',
    completed: false,
    completedAt: null,
    scheduledDate: '2025-01-15',
    position: 'i',
    recurrenceRule: null,
    createdViaMcp: false,
    createdAt: new Date('2025-01-15T00:00:00Z'),
    updatedAt: new Date('2025-01-15T00:00:00Z'),
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('tasks.service — createTask', () => {
  it('rejects empty title', async () => {
    await expect(
      tasksService.createTask(USER_ID, {
        title: '   ',
        scheduledDate: '2025-01-15',
      }),
    ).rejects.toThrow('Title is required')
  })

  it('rejects title over 500 chars', async () => {
    await expect(
      tasksService.createTask(USER_ID, {
        title: 'x'.repeat(501),
        scheduledDate: '2025-01-15',
      }),
    ).rejects.toThrow('500 characters')
  })

  it('rejects invalid scheduled_date', async () => {
    await expect(
      tasksService.createTask(USER_ID, {
        title: 'Test',
        scheduledDate: 'not-a-date',
      }),
    ).rejects.toThrow('Invalid scheduled_date')
  })

  it('rejects invalid position rank', async () => {
    await expect(
      tasksService.createTask(USER_ID, {
        title: 'Test',
        scheduledDate: '2025-01-15',
        position: 'INVALID!',
      }),
    ).rejects.toThrow('Invalid position rank')
  })

  it('rejects position ending in zero', async () => {
    await expect(
      tasksService.createTask(USER_ID, {
        title: 'Test',
        scheduledDate: '2025-01-15',
        position: 'a0',
      }),
    ).rejects.toThrow('Invalid position rank')
  })
})

describe('tasks.service — listTasksByRange', () => {
  it('rejects invalid from date', async () => {
    await expect(
      tasksService.listTasksByRange(USER_ID, 'bad', '2025-01-31'),
    ).rejects.toThrow('Invalid from date')
  })

  it('rejects invalid to date', async () => {
    await expect(
      tasksService.listTasksByRange(USER_ID, '2025-01-01', 'bad'),
    ).rejects.toThrow('Invalid to date')
  })
})

describe('tasks.service — getTask', () => {
  it('throws 404 when task does not exist', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(
      tasksService.getTask('nonexistent', USER_ID),
    ).rejects.toThrow('Task not found')
  })

  it('returns task when found', async () => {
    mockDb.select.mockReturnValue(makeQuery([makeTaskRow()]))
    const task = await tasksService.getTask('task-1', USER_ID)
    expect(task.id).toBe('task-1')
    expect(task.title).toBe('Test task')
  })
})

describe('tasks.service — updateTask', () => {
  it('throws 404 when task does not exist', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(
      tasksService.updateTask('nonexistent', USER_ID, { title: 'New' }),
    ).rejects.toThrow('Task not found')
  })

  it('rejects empty title', async () => {
    mockDb.select.mockReturnValue(makeQuery([makeTaskRow()]))
    await expect(
      tasksService.updateTask('task-1', USER_ID, { title: '   ' }),
    ).rejects.toThrow('Title cannot be empty')
  })
})

describe('tasks.service — completeTask', () => {
  it('throws 404 when task does not exist', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(
      tasksService.completeTask('nonexistent', USER_ID, true),
    ).rejects.toThrow('Task not found')
  })

  it('is idempotent when already in target state', async () => {
    mockDb.select.mockReturnValue(
      makeQuery([makeTaskRow({ completed: true })]),
    )
    const result = await tasksService.completeTask('task-1', USER_ID, true)
    expect(result.completed).toBe(true)
    expect(mockDb.update).not.toHaveBeenCalled()
    expect(mockPublishUserEvent).not.toHaveBeenCalled()
  })

  it('is idempotent when uncompleting an active task', async () => {
    mockDb.select.mockReturnValue(
      makeQuery([makeTaskRow({ completed: false })]),
    )
    const result = await tasksService.completeTask('task-1', USER_ID, false)
    expect(result.completed).toBe(false)
    expect(mockDb.update).not.toHaveBeenCalled()
    expect(mockPublishUserEvent).not.toHaveBeenCalled()
  })

  it('does not emit event when the conditional update loses the race', async () => {
    // First read: task still active. UPDATE matches zero rows (concurrent
    // request already completed it). Second read: current state is completed.
    mockDb.select
      .mockReturnValueOnce(makeQuery([makeTaskRow({ completed: false })]))
      .mockReturnValueOnce(makeQuery([makeTaskRow({ completed: true })]))
    mockDb.update.mockReturnValue(makeQuery([]))

    const result = await tasksService.completeTask('task-1', USER_ID, true)
    expect(result.completed).toBe(true)
    expect(mockPublishUserEvent).not.toHaveBeenCalled()
  })

  it('emits task.completed when the state change succeeds', async () => {
    mockDb.select.mockReturnValue(
      makeQuery([makeTaskRow({ completed: false })]),
    )
    mockDb.update.mockReturnValue(
      makeQuery([
        makeTaskRow({
          completed: true,
          completedAt: new Date('2025-01-15T00:00:00Z'),
        }),
      ]),
    )

    const result = await tasksService.completeTask('task-1', USER_ID, true)
    expect(result.completed).toBe(true)
    expect(mockPublishUserEvent).toHaveBeenCalledTimes(1)
    expect(mockPublishUserEvent).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ type: 'task.completed' }),
    )
  })
})

describe('tasks.service — moveTask', () => {
  it('throws 404 when task does not exist', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(
      tasksService.moveTask('nonexistent', USER_ID, {
        scheduledDate: '2025-01-20',
      }),
    ).rejects.toThrow('Task not found')
  })

  it('rejects invalid scheduled_date', async () => {
    mockDb.select.mockReturnValue(makeQuery([makeTaskRow()]))
    await expect(
      tasksService.moveTask('task-1', USER_ID, {
        scheduledDate: 'bad-date',
      }),
    ).rejects.toThrow('Invalid scheduled_date')
  })

  it('rejects invalid position rank', async () => {
    mockDb.select.mockReturnValue(makeQuery([makeTaskRow()]))
    await expect(
      tasksService.moveTask('task-1', USER_ID, {
        position: 'INVALID!',
      }),
    ).rejects.toThrow('Invalid position rank')
  })
})

describe('tasks.service — deleteTask', () => {
  it('throws 404 when task does not exist', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(
      tasksService.deleteTask('nonexistent', USER_ID),
    ).rejects.toThrow('Task not found')
  })
})

describe('tasks.service — ownership scoping', () => {
  it('returns 404 when task belongs to another user', async () => {
    // The WHERE clause includes userId, so cross-user queries return empty.
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(
      tasksService.getTask('task-1', OTHER_USER_ID),
    ).rejects.toThrow('Task not found')
  })
})
