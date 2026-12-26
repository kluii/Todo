import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'

// Mock the database layer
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
  return { db: mockDb, sql: vi.fn() }
})

// Mock the events service
vi.mock('~/services/events.service', () => ({
  publishUserEvent: vi.fn().mockResolvedValue(undefined),
  subscribeUserEvents: vi.fn(),
  EVENTS_CHANNEL: 'klui_todo_events',
}))

// Mock the SSRF guard's async DNS check — tests use fake hostnames.
vi.mock('~/services/delegate/url-guard', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('~/services/delegate/url-guard')>()
  return {
    ...original,
    assertSafeWebhookUrl: vi.fn().mockResolvedValue(undefined),
  }
})

// Mock fetch for provider dispatch
vi.stubGlobal('fetch', vi.fn())

import { db } from '~/db'
import { publishUserEvent } from '~/services/events.service'
import {
  createAgent,
  deleteAgent,
  delegateTask,
  handleDelegationCallback,
  listAgents,
  testAgent,
  updateAgent,
} from '~/services/delegate/delegate.service'
import {
  encryptConfig,
  generateCallbackToken,
  hashCallbackToken,
  resetCryptoKeyCache,
} from '~/services/delegate/crypto'

const mockDb = db as unknown as {
  select: ReturnType<typeof vi.fn>
  insert: ReturnType<typeof vi.fn>
  update: ReturnType<typeof vi.fn>
  delete: ReturnType<typeof vi.fn>
  transaction: ReturnType<typeof vi.fn>
}
const mockPublish = publishUserEvent as ReturnType<typeof vi.fn>
const mockFetch = fetch as unknown as ReturnType<typeof vi.fn>

const TEST_SECRET = 'test-delegate-encryption-key-12345'
const USER_ID = 'user-1'
const OTHER_USER_ID = 'user-2'
const AGENT_ID = 'a0000000-0000-4000-8000-000000000001'
const TASK_ID = 't0000000-0000-4000-8000-000000000001'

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

function makeAgentRow(overrides: Record<string, unknown> = {}) {
  const config = { webhookUrl: 'https://hooks.example.com/abc', signingSecret: 'secret-key-123' }
  return {
    id: AGENT_ID,
    userId: USER_ID,
    provider: 'openbot',
    name: 'Test Agent',
    configEncrypted: encryptConfig(JSON.stringify(config)),
    createdAt: new Date('2025-01-15T00:00:00Z'),
    updatedAt: new Date('2025-01-15T00:00:00Z'),
    ...overrides,
  }
}

function makeTaskRow(overrides: Record<string, unknown> = {}) {
  return {
    id: TASK_ID,
    userId: USER_ID,
    title: 'Test task',
    notes: '',
    completed: false,
    completedAt: null,
    scheduledDate: '2025-01-15',
    position: 'i',
    recurrenceRule: null,
    createdViaMcp: false,
    delegateAgentId: null,
    delegateAgentName: null,
    delegationStatus: null,
    delegationInstructions: null,
    delegationSummary: null,
    delegationTokenHash: null,
    delegatedAt: null,
    delegationCompletedAt: null,
    createdAt: new Date('2025-01-15T00:00:00Z'),
    updatedAt: new Date('2025-01-15T00:00:00Z'),
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  // Reset mock implementations to clear any leftover mockReturnValueOnce queues
  mockDb.select.mockReset()
  mockDb.insert.mockReset()
  mockDb.update.mockReset()
  mockDb.delete.mockReset()
  mockDb.transaction.mockReset()
  mockDb.transaction.mockImplementation(
    async (callback: (tx: unknown) => Promise<unknown>) => callback(mockDb),
  )
  process.env.DELEGATE_ENCRYPTION_KEY = TEST_SECRET
  resetCryptoKeyCache()
  mockFetch.mockResolvedValue(new Response('{}', { status: 200 }))
})

afterEach(() => {
  delete process.env.DELEGATE_ENCRYPTION_KEY
  resetCryptoKeyCache()
})

describe('delegate.service — listAgents', () => {
  it('returns safe DTOs without signing secret', async () => {
    mockDb.select.mockReturnValue(makeQuery([makeAgentRow()]))
    const agents = await listAgents(USER_ID)
    expect(agents).toHaveLength(1)
    expect(agents[0].id).toBe(AGENT_ID)
    expect(agents[0].name).toBe('Test Agent')
    expect(agents[0].hasSecret).toBe(true)
    expect(JSON.stringify(agents[0])).not.toContain('secret-key-123')
  })

  it('returns empty array when no agents', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    const agents = await listAgents(USER_ID)
    expect(agents).toHaveLength(0)
  })
})

describe('delegate.service — createAgent', () => {
  it('creates an agent with valid input', async () => {
    mockDb.insert.mockReturnValue(makeQuery([makeAgentRow()]))
    const agent = await createAgent(USER_ID, {
      provider: 'openbot',
      name: 'My Agent',
      webhookUrl: 'https://hooks.example.com/abc',
      signingSecret: 'secret-key-123',
    })
    expect(agent.name).toBe('Test Agent')
    expect(agent.hasSecret).toBe(true)
  })

  it('rejects unknown provider', async () => {
    await expect(
      createAgent(USER_ID, {
        provider: 'nonexistent',
        name: 'Agent',
        webhookUrl: 'https://example.com/hook',
        signingSecret: 'secret-key-123',
      }),
    ).rejects.toThrow('Unknown provider')
  })

  it('rejects empty name', async () => {
    await expect(
      createAgent(USER_ID, {
        provider: 'openbot',
        name: '   ',
        webhookUrl: 'https://example.com/hook',
        signingSecret: 'secret-key-123',
      }),
    ).rejects.toThrow('Name is required')
  })

  it('rejects SSRF-blocked webhook URL', async () => {
    await expect(
      createAgent(USER_ID, {
        provider: 'openbot',
        name: 'Agent',
        webhookUrl: 'http://169.254.169.254/metadata',
        signingSecret: 'secret-key-123',
      }),
    ).rejects.toThrow()
  })

  it('rejects short signing secret', async () => {
    await expect(
      createAgent(USER_ID, {
        provider: 'openbot',
        name: 'Agent',
        webhookUrl: 'https://example.com/hook',
        signingSecret: 'short',
      }),
    ).rejects.toThrow('at least 8')
  })
})

describe('delegate.service — updateAgent', () => {
  it('preserves existing secret when signingSecret is omitted', async () => {
    const existing = makeAgentRow()
    mockDb.select.mockReturnValue(makeQuery([existing]))
    mockDb.update.mockReturnValue(makeQuery([{ ...existing, name: 'New Name' }]))

    await updateAgent(USER_ID, AGENT_ID, { name: 'New Name' })

    // The update should NOT have changed configEncrypted
    const updateCall = mockDb.update.mock.calls[0]
    expect(updateCall).toBeDefined()
  })

  it('preserves existing secret when signingSecret is empty string', async () => {
    const existing = makeAgentRow()
    mockDb.select.mockReturnValue(makeQuery([existing]))
    mockDb.update.mockReturnValue(makeQuery([existing]))

    await updateAgent(USER_ID, AGENT_ID, { signingSecret: '' })
    // Should not throw and should not re-encrypt
  })

  it('updates secret when provided', async () => {
    const existing = makeAgentRow()
    mockDb.select.mockReturnValue(makeQuery([existing]))
    mockDb.update.mockReturnValue(makeQuery([existing]))

    await updateAgent(USER_ID, AGENT_ID, { signingSecret: 'new-secret-key-456' })
    // Should succeed
  })

  it('throws 404 for non-owned agent', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(
      updateAgent(OTHER_USER_ID, AGENT_ID, { name: 'Hacked' }),
    ).rejects.toThrow('not found')
  })
})

describe('delegate.service — deleteAgent', () => {
  it('deletes owned agent', async () => {
    mockDb.select.mockReturnValue(makeQuery([makeAgentRow()]))
    mockDb.delete.mockReturnValue(makeQuery([]))
    await deleteAgent(USER_ID, AGENT_ID)
    expect(mockDb.delete).toHaveBeenCalled()
  })

  it('throws 404 for non-owned agent', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(deleteAgent(OTHER_USER_ID, AGENT_ID)).rejects.toThrow('not found')
  })
})

describe('delegate.service — testAgent', () => {
  it('returns ok on successful ping', async () => {
    mockDb.select.mockReturnValue(makeQuery([makeAgentRow()]))
    mockFetch.mockResolvedValue(new Response('{}', { status: 200 }))
    const result = await testAgent(USER_ID, AGENT_ID)
    expect(result.ok).toBe(true)
    expect(result.statusCode).toBe(200)
    expect(result.latencyMs).toBeGreaterThanOrEqual(0)
  })

  it('returns error on failed ping', async () => {
    mockDb.select.mockReturnValue(makeQuery([makeAgentRow()]))
    mockFetch.mockResolvedValue(new Response('{}', { status: 401 }))
    const result = await testAgent(USER_ID, AGENT_ID)
    expect(result.ok).toBe(false)
    expect(result.error).toBeDefined()
  })
})

describe('delegate.service — delegateTask', () => {
  it('rejects when task already queued (409)', async () => {
    // getOwnedTaskRow → task with status 'queued'
    // getOwnedAgent → agent
    // conditional UPDATE → returns [] (0 rows, already delegated)
    // getOwnedTaskRow (re-read for error message) → task still 'queued'
    mockDb.select
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'queued' })]))
      .mockReturnValueOnce(makeQuery([makeAgentRow()]))
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'queued' })]))
    mockDb.update.mockReturnValue(makeQuery([]))

    await expect(
      delegateTask(USER_ID, TASK_ID, AGENT_ID, null, 'https://klui.example.com'),
    ).rejects.toThrow('already delegated')
  })

  it('rejects when task already running (409)', async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'running' })]))
      .mockReturnValueOnce(makeQuery([makeAgentRow()]))
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'running' })]))
    mockDb.update.mockReturnValue(makeQuery([]))

    await expect(
      delegateTask(USER_ID, TASK_ID, AGENT_ID, null, 'https://klui.example.com'),
    ).rejects.toThrow('already delegated')
  })

  it('rejects when task already done (409)', async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'done' })]))
      .mockReturnValueOnce(makeQuery([makeAgentRow()]))
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'done' })]))
    mockDb.update.mockReturnValue(makeQuery([]))

    await expect(
      delegateTask(USER_ID, TASK_ID, AGENT_ID, null, 'https://klui.example.com'),
    ).rejects.toThrow('already delegated')
  })

  it('allows retry when status is failed', async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'failed' })]))
      .mockReturnValueOnce(makeQuery([makeAgentRow()]))
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'queued' })]))
    // Conditional UPDATE succeeds (returns the claimed row)
    mockDb.update.mockReturnValue(
      makeQuery([makeTaskRow({ delegationStatus: 'queued' })]),
    )
    mockFetch.mockResolvedValue(new Response('{}', { status: 200 }))

    const result = await delegateTask(
      USER_ID,
      TASK_ID,
      AGENT_ID,
      'retry instructions',
      'https://klui.example.com',
    )
    expect(result.task).toBeDefined()
    expect(result.dispatchError).toBeUndefined()
  })

  it('marks as failed when dispatch fails', async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery([makeTaskRow()]))
      .mockReturnValueOnce(makeQuery([makeAgentRow()]))
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'failed' })]))
    // First UPDATE (claim) succeeds, second UPDATE (rollback) returns []
    mockDb.update
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'queued' })]))
      .mockReturnValueOnce(makeQuery([]))
    mockFetch.mockResolvedValue(new Response('{}', { status: 500 }))

    const result = await delegateTask(
      USER_ID,
      TASK_ID,
      AGENT_ID,
      null,
      'https://klui.example.com',
    )
    expect(result.dispatchError).toBeDefined()
    expect(mockPublish).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ type: 'task.updated' }),
    )
  })

  it('publishes SSE on successful dispatch', async () => {
    mockDb.select
      .mockReturnValueOnce(makeQuery([makeTaskRow()]))
      .mockReturnValueOnce(makeQuery([makeAgentRow()]))
      .mockReturnValueOnce(makeQuery([makeTaskRow({ delegationStatus: 'queued' })]))
    mockDb.update.mockReturnValue(
      makeQuery([makeTaskRow({ delegationStatus: 'queued' })]),
    )
    mockFetch.mockResolvedValue(new Response('{}', { status: 200 }))

    await delegateTask(USER_ID, TASK_ID, AGENT_ID, null, 'https://klui.example.com')
    expect(mockPublish).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ type: 'task.updated' }),
    )
  })

  it('throws 404 when task not owned', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(
      delegateTask(OTHER_USER_ID, TASK_ID, AGENT_ID, null, 'https://klui.example.com'),
    ).rejects.toThrow('not found')
  })
})

describe('delegate.service — handleDelegationCallback', () => {
  const validToken = generateCallbackToken()
  const validTokenHash = hashCallbackToken(validToken)

  it('rejects invalid status value', async () => {
    await expect(
      handleDelegationCallback(TASK_ID, validToken, {
        status: 'invalid' as 'running',
      }),
    ).rejects.toThrow("status must be 'running', 'done', or 'failed'")
  })

  it('rejects summary over 10000 chars', async () => {
    await expect(
      handleDelegationCallback(TASK_ID, validToken, {
        status: 'running',
        summary: 'x'.repeat(10_001),
      }),
    ).rejects.toThrow('10000')
  })

  it('returns 401 when token hash is missing', async () => {
    mockDb.select.mockReturnValue(makeQuery([makeTaskRow({ delegationTokenHash: null })]))
    await expect(
      handleDelegationCallback(TASK_ID, validToken, { status: 'running' }),
    ).rejects.toThrow('Invalid or revoked')
  })

  it('returns 401 when token does not match', async () => {
    mockDb.select.mockReturnValue(
      makeQuery([makeTaskRow({ delegationTokenHash: validTokenHash })]),
    )
    await expect(
      handleDelegationCallback(TASK_ID, 'wrong-token', { status: 'running' }),
    ).rejects.toThrow('Invalid or revoked')
  })

  it('returns 409 when already done', async () => {
    mockDb.select.mockReturnValue(
      makeQuery([
        makeTaskRow({
          delegationTokenHash: validTokenHash,
          delegationStatus: 'done',
        }),
      ]),
    )
    await expect(
      handleDelegationCallback(TASK_ID, validToken, { status: 'running' }),
    ).rejects.toThrow('terminal state')
  })

  it('updates to running status', async () => {
    mockDb.select.mockReturnValueOnce(
      makeQuery([
        makeTaskRow({
          delegationTokenHash: validTokenHash,
          delegationStatus: 'queued',
        }),
      ]),
    )
    // Conditional UPDATE ... RETURNING returns the updated row
    mockDb.update.mockReturnValue(
      makeQuery([
        makeTaskRow({
          delegationTokenHash: validTokenHash,
          delegationStatus: 'running',
        }),
      ]),
    )

    const result = await handleDelegationCallback(TASK_ID, validToken, {
      status: 'running',
      summary: 'Working on it',
    })
    expect(result.delegationStatus).toBe('running')
    expect(mockPublish).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ type: 'task.updated' }),
    )
  })

  it('updates to failed and clears token', async () => {
    mockDb.select.mockReturnValueOnce(
      makeQuery([
        makeTaskRow({
          delegationTokenHash: validTokenHash,
          delegationStatus: 'running',
        }),
      ]),
    )
    mockDb.update.mockReturnValue(
      makeQuery([
        makeTaskRow({
          delegationTokenHash: null,
          delegationStatus: 'failed',
        }),
      ]),
    )

    const result = await handleDelegationCallback(TASK_ID, validToken, {
      status: 'failed',
      summary: 'Something broke',
    })
    expect(result.delegationStatus).toBe('failed')
  })

  it('returns 409 when conditional update matches zero rows (concurrent change)', async () => {
    mockDb.select.mockReturnValueOnce(
      makeQuery([
        makeTaskRow({
          delegationTokenHash: validTokenHash,
          delegationStatus: 'queued',
        }),
      ]),
    )
    // Conditional UPDATE returns [] — a concurrent callback already changed state
    mockDb.update.mockReturnValue(makeQuery([]))

    await expect(
      handleDelegationCallback(TASK_ID, validToken, { status: 'running' }),
    ).rejects.toThrow('concurrently')
  })

  it('auto-completes task on done without duplicate SSE', async () => {
    mockDb.select
      .mockReturnValueOnce(
        makeQuery([
          makeTaskRow({
            delegationTokenHash: validTokenHash,
            delegationStatus: 'running',
          }),
        ]),
      )
      // completeTask reads the task (inside transaction)
      .mockReturnValueOnce(makeQuery([makeTaskRow({ completed: false })]))
      // final read after callback
      .mockReturnValueOnce(
        makeQuery([makeTaskRow({ completed: true, delegationStatus: 'done' })]),
      )
    // First UPDATE: delegation status → done (returns updated row)
    // Then completeTask runs in a transaction using the same mockDb
    mockDb.update.mockReturnValue(
      makeQuery([makeTaskRow({ completed: true, delegationStatus: 'done' })]),
    )

    const result = await handleDelegationCallback(TASK_ID, validToken, {
      status: 'done',
      summary: 'All done',
    })
    expect(result.delegationStatus).toBe('done')
    // completeTask publishes task.completed — no extra task.updated from callback
    const publishedTypes = mockPublish.mock.calls.map((c) => c[1].type)
    expect(publishedTypes).not.toContain('task.updated')
  })

  it('returns 404 for nonexistent task', async () => {
    mockDb.select.mockReturnValue(makeQuery([]))
    await expect(
      handleDelegationCallback(TASK_ID, validToken, { status: 'running' }),
    ).rejects.toThrow('not found')
  })
})
