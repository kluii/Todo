import { describe, it, expect, vi, beforeEach, beforeAll } from 'vitest'
import {
  generateKeyPair,
  exportJWK,
  SignJWT,
  createLocalJWKSet,
  type CryptoKey,
  type JWK,
} from 'jose'

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

// Mock the database layer.
vi.mock('~/db', () => ({
  db: {
    select: vi.fn(),
  },
}))

// Mock jose's createRemoteJWKSet so tests use a local key set instead of
// fetching over HTTP. Everything else in jose stays real.
vi.mock('jose', async (importOriginal) => {
  const actual = await importOriginal<typeof import('jose')>()
  return {
    ...actual,
    createRemoteJWKSet: vi.fn(),
  }
})

import { createRemoteJWKSet } from 'jose'
import { db } from '~/db'
import { verifyWidgetRequest, resetWidgetAuthCache } from '~/lib/widget-auth'
import {
  buildWidgetResponse,
  buildUnlinkedResponse,
  type WidgetTaskRow,
} from '~/routes/api/v1.widget'

const mockCreateRemoteJWKSet = createRemoteJWKSet as ReturnType<typeof vi.fn>
const mockDb = db as unknown as { select: ReturnType<typeof vi.fn> }

// ---------------------------------------------------------------------------
// Test keypair + helpers
// ---------------------------------------------------------------------------

const ISSUER = 'https://auth.klui.fr'
const AUDIENCE = 'klui-todo'

let privateKey: CryptoKey
let publicJwk: JWK

function makeQuery(result: unknown) {
  const q: Record<string, unknown> = {
    from: () => q,
    where: () => q,
    limit: () => q,
    then: (res: (v: unknown) => void, rej: (e: unknown) => void) =>
      Promise.resolve(result).then(res, rej),
  }
  return q
}

async function signToken(options: {
  sub?: string
  email?: string
  issuer?: string
  audience?: string
  expiresInSeconds?: number
  key?: CryptoKey
}): Promise<string> {
  const {
    sub = 'klui-user-123',
    email,
    issuer = `${ISSUER}/api/auth`,
    audience = AUDIENCE,
    expiresInSeconds = 300,
    key = privateKey,
  } = options

  const jwt = new SignJWT({ ...(email ? { email } : {}) })
    .setProtectedHeader({ alg: 'EdDSA' })
    .setSubject(sub)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(`${expiresInSeconds}s`)

  return jwt.sign(key)
}

function makeRequest(token?: string): Request {
  const headers: Record<string, string> = {}
  if (token) headers['authorization'] = `Bearer ${token}`
  return new Request('http://localhost/api/v1/widget', { headers })
}

const TEST_ENV = {
  KLUI_AUTH_ISSUER: ISSUER,
  KLUI_AUTH_CLIENT_ID: 'test-client',
  KLUI_AUTH_CLIENT_SECRET: 'test-secret',
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

beforeAll(async () => {
  const pair = await generateKeyPair('EdDSA')
  privateKey = pair.privateKey
  publicJwk = await exportJWK(pair.publicKey)
  publicJwk.kid = 'test-key-1'
  publicJwk.alg = 'EdDSA'
  publicJwk.use = 'sig'
})

beforeEach(() => {
  vi.clearAllMocks()
  resetWidgetAuthCache()
  mockCreateRemoteJWKSet.mockReturnValue(
    createLocalJWKSet({ keys: [publicJwk] }),
  )
})

// ---------------------------------------------------------------------------
// verifyWidgetRequest — JWT verification
// ---------------------------------------------------------------------------

describe('verifyWidgetRequest', () => {
  describe('JWT verification', () => {
    it('accepts a valid EdDSA JWT with correct issuer and audience', async () => {
      const token = await signToken({ sub: 'user-abc' })
      mockDb.select.mockReturnValue(makeQuery([{ userId: 'local-user-1' }]))

      const result = await verifyWidgetRequest(makeRequest(token), TEST_ENV)

      expect(result).not.toBeNull()
      expect(result!.userId).toBe('local-user-1')
      expect(result!.identity.sub).toBe('user-abc')
    })

    it('extracts email from the payload when present', async () => {
      const token = await signToken({
        sub: 'user-abc',
        email: 'ada@example.com',
      })
      mockDb.select.mockReturnValue(makeQuery([{ userId: 'local-user-1' }]))

      const result = await verifyWidgetRequest(makeRequest(token), TEST_ENV)

      expect(result!.identity.email).toBe('ada@example.com')
    })

    it('rejects a token with the wrong audience', async () => {
      const token = await signToken({ audience: 'klui-board' })
      const result = await verifyWidgetRequest(makeRequest(token), TEST_ENV)
      expect(result).toBeNull()
    })

    it('rejects a token with the wrong issuer', async () => {
      const token = await signToken({ issuer: 'https://evil.example.com' })
      const result = await verifyWidgetRequest(makeRequest(token), TEST_ENV)
      expect(result).toBeNull()
    })

    it('rejects an expired token', async () => {
      const token = await signToken({ expiresInSeconds: -10 })
      const result = await verifyWidgetRequest(makeRequest(token), TEST_ENV)
      expect(result).toBeNull()
    })

    it('rejects when the Bearer header is missing', async () => {
      const result = await verifyWidgetRequest(makeRequest(), TEST_ENV)
      expect(result).toBeNull()
    })

    it('rejects when the Bearer token is empty', async () => {
      const req = new Request('http://localhost/api/v1/widget', {
        headers: { authorization: 'Bearer   ' },
      })
      const result = await verifyWidgetRequest(req, TEST_ENV)
      expect(result).toBeNull()
    })

    it('rejects when SSO is not configured', async () => {
      const token = await signToken({})
      const result = await verifyWidgetRequest(makeRequest(token), {})
      expect(result).toBeNull()
    })

    it('rejects a token signed with a different key', async () => {
      const otherPair = await generateKeyPair('EdDSA')
      const token = await signToken({ key: otherPair.privateKey })
      const result = await verifyWidgetRequest(makeRequest(token), TEST_ENV)
      expect(result).toBeNull()
    })

    it('reuses the cached JWKS loader across calls for the same issuer', async () => {
      const token = await signToken({ sub: 'user-abc' })
      mockDb.select.mockReturnValue(makeQuery([{ userId: 'local-user-1' }]))

      await verifyWidgetRequest(makeRequest(token), TEST_ENV)
      await verifyWidgetRequest(makeRequest(token), TEST_ENV)

      expect(mockCreateRemoteJWKSet).toHaveBeenCalledTimes(1)
    })
  })

  describe('user resolution', () => {
    it('returns userId null when no klui account is linked', async () => {
      const token = await signToken({ sub: 'unknown-sub' })
      mockDb.select.mockReturnValue(makeQuery([]))

      const result = await verifyWidgetRequest(makeRequest(token), TEST_ENV)

      expect(result).not.toBeNull()
      expect(result!.userId).toBeNull()
      expect(result!.identity.sub).toBe('unknown-sub')
    })

    it('returns the local userId when a klui account is linked', async () => {
      const token = await signToken({ sub: 'linked-sub' })
      mockDb.select.mockReturnValue(makeQuery([{ userId: 'user-42' }]))

      const result = await verifyWidgetRequest(makeRequest(token), TEST_ENV)

      expect(result!.userId).toBe('user-42')
    })
  })
})

// ---------------------------------------------------------------------------
// buildWidgetResponse — data aggregation
// ---------------------------------------------------------------------------

describe('buildWidgetResponse', () => {
  const TODAY = '2025-06-15'

  function row(overrides: Partial<WidgetTaskRow> = {}): WidgetTaskRow {
    return {
      id: 'task-1',
      title: 'Task',
      completed: false,
      completedAt: null,
      scheduledDate: TODAY,
      position: 'a',
      ...overrides,
    }
  }

  it('counts incomplete tasks due today', () => {
    const rows = [
      row({ id: '1', scheduledDate: TODAY }),
      row({ id: '2', scheduledDate: TODAY }),
      row({ id: '3', scheduledDate: TODAY, completed: true }),
    ]
    const result = buildWidgetResponse(rows, TODAY)
    expect(result.todayCount).toBe(2)
  })

  it('counts incomplete tasks due before today as overdue', () => {
    const rows = [
      row({ id: '1', scheduledDate: '2025-06-14' }),
      row({ id: '2', scheduledDate: '2025-06-10' }),
      row({ id: '3', scheduledDate: TODAY }),
      row({ id: '4', scheduledDate: '2025-06-14', completed: true }),
    ]
    const result = buildWidgetResponse(rows, TODAY)
    expect(result.overdueCount).toBe(2)
    expect(result.todayCount).toBe(1)
  })

  it('counts tasks completed today via completedAt', () => {
    const rows = [
      row({
        id: '1',
        completed: true,
        completedAt: new Date(`${TODAY}T14:30:00Z`),
        scheduledDate: '2025-06-14',
      }),
      row({
        id: '2',
        completed: true,
        completedAt: new Date('2025-06-14T14:30:00Z'),
        scheduledDate: TODAY,
      }),
    ]
    const result = buildWidgetResponse(rows, TODAY)
    expect(result.completedTodayCount).toBe(1)
  })

  it('falls back to scheduledDate for completed-today when completedAt is null', () => {
    const rows = [
      row({ id: '1', completed: true, completedAt: null, scheduledDate: TODAY }),
      row({
        id: '2',
        completed: true,
        completedAt: null,
        scheduledDate: '2025-06-14',
      }),
    ]
    const result = buildWidgetResponse(rows, TODAY)
    expect(result.completedTodayCount).toBe(1)
  })

  it('orders tasks: overdue first (oldest first), then today, then future', () => {
    const rows = [
      row({ id: 'future', scheduledDate: '2025-06-20', position: 'a' }),
      row({ id: 'today-b', scheduledDate: TODAY, position: 'b' }),
      row({ id: 'overdue-newer', scheduledDate: '2025-06-14', position: 'a' }),
      row({ id: 'today-a', scheduledDate: TODAY, position: 'a' }),
      row({ id: 'overdue-older', scheduledDate: '2025-06-10', position: 'a' }),
    ]
    const result = buildWidgetResponse(rows, TODAY)
    expect(result.tasks.map((t) => t.id)).toEqual([
      'overdue-older',
      'overdue-newer',
      'today-a',
      'today-b',
      'future',
    ])
  })

  it('excludes completed tasks from the task list', () => {
    const rows = [
      row({ id: '1', scheduledDate: TODAY }),
      row({ id: '2', scheduledDate: TODAY, completed: true }),
      row({ id: '3', scheduledDate: '2025-06-14' }),
    ]
    const result = buildWidgetResponse(rows, TODAY)
    expect(result.tasks.map((t) => t.id)).toEqual(['3', '1'])
  })

  it('limits the task list to 5 entries by default', () => {
    const rows = Array.from({ length: 10 }, (_, i) =>
      row({ id: `task-${i}`, scheduledDate: TODAY, position: `pos-${i}` }),
    )
    const result = buildWidgetResponse(rows, TODAY)
    expect(result.tasks).toHaveLength(5)
  })

  it('maps task fields to the widget shape', () => {
    const rows = [
      row({
        id: 'abc',
        title: 'Buy milk',
        scheduledDate: TODAY,
        completed: false,
      }),
    ]
    const result = buildWidgetResponse(rows, TODAY)
    expect(result.tasks[0]).toEqual({
      id: 'abc',
      title: 'Buy milk',
      dueDate: TODAY,
      completed: false,
    })
  })

  it('sets linked: true', () => {
    const result = buildWidgetResponse([], TODAY)
    expect(result.linked).toBe(true)
  })

  it('returns zero counts and empty tasks for no rows', () => {
    const result = buildWidgetResponse([], TODAY)
    expect(result).toEqual({
      linked: true,
      todayCount: 0,
      overdueCount: 0,
      completedTodayCount: 0,
      tasks: [],
    })
  })
})

// ---------------------------------------------------------------------------
// buildUnlinkedResponse
// ---------------------------------------------------------------------------

describe('buildUnlinkedResponse', () => {
  it('returns the unlinked shape with zero counts', () => {
    expect(buildUnlinkedResponse()).toEqual({
      linked: false,
      todayCount: 0,
      overdueCount: 0,
      completedTodayCount: 0,
      tasks: [],
    })
  })
})
