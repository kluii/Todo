import { describe, expect, it, vi, beforeEach } from 'vitest'
import { z } from 'zod'

// Mock auth-helpers before importing route helpers.
vi.mock('~/lib/auth-helpers', () => ({
  resolveRequestUser: vi.fn(),
}))

import { resolveRequestUser } from '~/lib/auth-helpers'
import {
  requireUser,
  requireSessionUser,
  parseBody,
  errorResponse,
} from '~/routes/api/-helpers'
import { ServiceError, badRequest, notFound } from '~/services/errors'
import type { ResolvedUser } from '~/types/todo'

const mockResolve = resolveRequestUser as ReturnType<typeof vi.fn>

const testUser: ResolvedUser = {
  id: 'user-1',
  name: 'Test',
  email: 'test@test.com',
  role: 'user',
  image: null,
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('requireUser', () => {
  it('returns user when authenticated', async () => {
    mockResolve.mockResolvedValue(testUser)
    const result = await requireUser(new Request('http://localhost/api/me'))
    expect('user' in result).toBe(true)
    if ('user' in result) expect(result.user.id).toBe('user-1')
  })

  it('returns 401 response when unauthenticated', async () => {
    mockResolve.mockResolvedValue(null)
    const result = await requireUser(new Request('http://localhost/api/me'))
    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(401)
      const body = await result.response.json()
      expect(body.error).toBe('Authentication required')
    }
  })
})

describe('requireSessionUser', () => {
  it('rejects Bearer API keys with 403 without resolving a user', async () => {
    const req = new Request('http://localhost/api/keys', {
      headers: { Authorization: 'Bearer klui_secret' },
    })
    const result = await requireSessionUser(req)
    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(403)
      const body = await result.response.json()
      expect(body.error).toBe('API keys are not allowed for this endpoint.')
    }
    expect(mockResolve).not.toHaveBeenCalled()
  })

  it('rejects case-insensitive bearer scheme', async () => {
    const req = new Request('http://localhost/api/keys', {
      headers: { Authorization: 'BEARER klui_secret' },
    })
    const result = await requireSessionUser(req)
    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(403)
    }
  })

  it('allows session-cookie auth (no Authorization header)', async () => {
    mockResolve.mockResolvedValue(testUser)
    const result = await requireSessionUser(
      new Request('http://localhost/api/keys'),
    )
    expect('user' in result).toBe(true)
  })
})

describe('parseBody', () => {
  const schema = z.object({ name: z.string().min(1) })

  it('parses valid JSON body', async () => {
    const req = new Request('http://localhost/api/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'test' }),
    })
    const result = await parseBody(req, schema)
    expect('data' in result).toBe(true)
    if ('data' in result) expect(result.data.name).toBe('test')
  })

  it('returns 400 for invalid JSON', async () => {
    const req = new Request('http://localhost/api/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'not json{',
    })
    const result = await parseBody(req, schema)
    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(400)
    }
  })

  it('returns 400 for schema validation failure', async () => {
    const req = new Request('http://localhost/api/keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '' }),
    })
    const result = await parseBody(req, schema)
    expect('response' in result).toBe(true)
    if ('response' in result) {
      expect(result.response.status).toBe(400)
      const body = await result.response.json()
      expect(body.error).toBeTruthy()
    }
  })
})

describe('errorResponse', () => {
  it('maps ServiceError to its status code', () => {
    const res = errorResponse(badRequest('bad input'))
    expect(res.status).toBe(400)
  })

  it('maps notFound to 404', () => {
    const res = errorResponse(notFound('Task not found'))
    expect(res.status).toBe(404)
  })

  it('maps unknown errors to 500 without leaking internals', () => {
    const res = errorResponse(new Error('secret DB password is hunter2'))
    expect(res.status).toBe(500)
    return res.json().then((body) => {
      expect(body.error).toBe('Internal server error')
      expect(body.error).not.toContain('hunter2')
    })
  })
})
