import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { createHmac } from 'node:crypto'

// Mock the SSRF guard's async DNS check — tests use fake hostnames.
vi.mock('~/services/delegate/url-guard', async (importOriginal) => {
  const original = await importOriginal<typeof import('~/services/delegate/url-guard')>()
  return {
    ...original,
    assertSafeWebhookUrl: vi.fn().mockResolvedValue(undefined),
  }
})

import { openbotProvider } from '~/services/delegate/providers/openbot.provider'
import type { ProviderConfig } from '~/services/delegate/providers/types'

const TEST_CONFIG: ProviderConfig = {
  webhookUrl: 'https://openbot.example.com/routine/abc123',
  signingSecret: 'test-signing-secret-12345',
}

describe('delegate/providers/openbot', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  const mockFetch = () => fetch as unknown as ReturnType<typeof vi.fn>

  describe('validateConfig', () => {
    it('accepts valid config', () => {
      const r = openbotProvider.validateConfig({
        webhookUrl: 'https://example.com/hook',
        signingSecret: 'valid-secret',
      })
      expect(r.ok).toBe(true)
    })

    it('rejects missing webhookUrl', () => {
      const r = openbotProvider.validateConfig({
        webhookUrl: '',
        signingSecret: 'valid-secret',
      })
      expect(r.ok).toBe(false)
      expect(r.error).toContain('webhookUrl')
    })

    it('rejects missing signingSecret', () => {
      const r = openbotProvider.validateConfig({
        webhookUrl: 'https://example.com/hook',
        signingSecret: '',
      })
      expect(r.ok).toBe(false)
      expect(r.error).toContain('signingSecret')
    })

    it('rejects short signingSecret', () => {
      const r = openbotProvider.validateConfig({
        webhookUrl: 'https://example.com/hook',
        signingSecret: 'short',
      })
      expect(r.ok).toBe(false)
      expect(r.error).toContain('at least 8')
    })

    it('rejects SSRF-blocked URLs', () => {
      const r = openbotProvider.validateConfig({
        webhookUrl: 'http://169.254.169.254/metadata',
        signingSecret: 'valid-secret',
      })
      expect(r.ok).toBe(false)
    })
  })

  describe('maskConfig', () => {
    it('never exposes the signing secret', () => {
      const masked = openbotProvider.maskConfig(TEST_CONFIG)
      expect(JSON.stringify(masked)).not.toContain(TEST_CONFIG.signingSecret)
      expect(masked.hasSecret).toBe(true)
      expect(masked.webhookUrl).toBe(TEST_CONFIG.webhookUrl)
      expect(masked.webhookHost).toBe('openbot.example.com')
    })
  })

  describe('sendDelegation', () => {
    const payload = {
      task: {
        id: 'task-uuid-1234',
        title: 'Test task',
        notes: 'Some notes',
        scheduledDate: '2025-01-15',
        recurrenceRule: null,
      },
      delegation: {
        agentName: 'My Agent',
        instructions: 'Do the thing',
        delegatedAt: '2025-01-15T10:00:00.000Z',
      },
      callback: {
        url: 'https://klui.example.com/api/v1/tasks/task-uuid-1234/delegate/callback',
        token: 'callback-token-abc123',
      },
    }

    it('sends POST with correct headers and body on success (200)', async () => {
      mockFetch().mockResolvedValue(
        new Response('{}', { status: 200 }),
      )

      const result = await openbotProvider.sendDelegation(TEST_CONFIG, payload)
      expect(result.ok).toBe(true)
      expect(result.statusCode).toBe(200)

      const [url, init] = mockFetch().mock.calls[0]
      expect(url).toBe(TEST_CONFIG.webhookUrl)
      expect(init.method).toBe('POST')
      expect(init.headers['Content-Type']).toBe('application/json')
      expect(init.headers['x-openbot-timestamp']).toMatch(/^\d+$/)
      expect(init.headers['x-openbot-delivery-id']).toMatch(
        /^[A-Za-z0-9][A-Za-z0-9._:-]{0,255}$/,
      )
      expect(init.headers['x-openbot-signature']).toMatch(/^sha256=[0-9a-f]{64}$/)
    })

    it('computes correct HMAC signature', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 200 }))

      await openbotProvider.sendDelegation(TEST_CONFIG, payload)

      const [, init] = mockFetch().mock.calls[0]
      const ts = init.headers['x-openbot-timestamp']
      const deliveryId = init.headers['x-openbot-delivery-id']
      const rawBody = init.body
      const expectedSig = createHmac('sha256', TEST_CONFIG.signingSecret)
        .update(`${ts}.${deliveryId}.${rawBody}`, 'utf8')
        .digest('hex')
      expect(init.headers['x-openbot-signature']).toBe(`sha256=${expectedSig}`)
    })

    it('sends correct delegation body shape', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 200 }))

      await openbotProvider.sendDelegation(TEST_CONFIG, payload)

      const [, init] = mockFetch().mock.calls[0]
      const body = JSON.parse(init.body)
      expect(body.type).toBe('task.delegated')
      expect(body.occurredAt).toBeDefined()
      expect(body.data.task.id).toBe('task-uuid-1234')
      expect(body.data.task.title).toBe('Test task')
      expect(body.data.task.scheduled_date).toBe('2025-01-15')
      expect(body.data.delegation.agent_name).toBe('My Agent')
      expect(body.data.delegation.instructions).toBe('Do the thing')
      expect(body.data.callback.url).toBe(payload.callback.url)
      expect(body.data.callback.method).toBe('POST')
      expect(body.data.callback.headers.Authorization).toBe(
        'Bearer callback-token-abc123',
      )
      expect(body.data.callback.body_schema.status).toBe(
        'running | done | failed',
      )
    })

    it('accepts 202 as success', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 202 }))
      const result = await openbotProvider.sendDelegation(TEST_CONFIG, payload)
      expect(result.ok).toBe(true)
      expect(result.statusCode).toBe(202)
    })

    it('maps 401 to clear error', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 401 }))
      const result = await openbotProvider.sendDelegation(TEST_CONFIG, payload)
      expect(result.ok).toBe(false)
      expect(result.error).toContain('Unauthorized')
    })

    it('maps 404 to clear error', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 404 }))
      const result = await openbotProvider.sendDelegation(TEST_CONFIG, payload)
      expect(result.ok).toBe(false)
      expect(result.error).toContain('routine not found')
    })

    it('maps 503 to clear error', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 503 }))
      const result = await openbotProvider.sendDelegation(TEST_CONFIG, payload)
      expect(result.ok).toBe(false)
      expect(result.error).toContain('offline')
    })

    it('handles network timeout', async () => {
      mockFetch().mockRejectedValue(
        Object.assign(new Error('timeout'), { name: 'TimeoutError' }),
      )
      const result = await openbotProvider.sendDelegation(TEST_CONFIG, payload)
      expect(result.ok).toBe(false)
      expect(result.error).toContain('timed out')
    })

    it('handles generic network error', async () => {
      mockFetch().mockRejectedValue(new Error('ECONNREFUSED'))
      const result = await openbotProvider.sendDelegation(TEST_CONFIG, payload)
      expect(result.ok).toBe(false)
      expect(result.error).toContain('Network error')
    })

    it('passes redirect: "error" to fetch (prevents redirect-based SSRF bypass)', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 200 }))

      await openbotProvider.sendDelegation(TEST_CONFIG, payload)

      const [, init] = mockFetch().mock.calls[0]
      expect(init.redirect).toBe('error')
    })
  })

  describe('sendTestPing', () => {
    it('sends correct test ping body', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 200 }))

      const result = await openbotProvider.sendTestPing(TEST_CONFIG, 'My Agent')
      expect(result.ok).toBe(true)
      expect(result.latencyMs).toBeGreaterThanOrEqual(0)

      const [, init] = mockFetch().mock.calls[0]
      const body = JSON.parse(init.body)
      expect(body.type).toBe('task.delegate_test')
      expect(body.data.agent_name).toBe('My Agent')
      expect(body.data.test).toBe(true)
    })

    it('includes signed headers on test ping', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 200 }))

      await openbotProvider.sendTestPing(TEST_CONFIG, 'My Agent')

      const [, init] = mockFetch().mock.calls[0]
      expect(init.headers['x-openbot-timestamp']).toBeDefined()
      expect(init.headers['x-openbot-delivery-id']).toBeDefined()
      expect(init.headers['x-openbot-signature']).toMatch(/^sha256=[0-9a-f]{64}$/)
    })

    it('returns error on failure', async () => {
      mockFetch().mockResolvedValue(new Response('{}', { status: 401 }))
      const result = await openbotProvider.sendTestPing(TEST_CONFIG, 'My Agent')
      expect(result.ok).toBe(false)
      expect(result.statusCode).toBe(401)
      expect(result.error).toBeDefined()
    })
  })
})
