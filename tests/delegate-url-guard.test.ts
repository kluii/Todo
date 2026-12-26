import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { validateWebhookUrl } from '~/services/delegate/url-guard'

describe('delegate/url-guard', () => {
  beforeEach(() => {
    delete process.env.ALLOW_PRIVATE_WEBHOOKS
  })

  afterEach(() => {
    delete process.env.ALLOW_PRIVATE_WEBHOOKS
  })

  describe('protocol validation', () => {
    it('allows https URLs', () => {
      expect(validateWebhookUrl('https://example.com/hook').ok).toBe(true)
    })

    it('allows http URLs', () => {
      expect(validateWebhookUrl('http://example.com/hook').ok).toBe(true)
    })

    it('rejects ftp URLs', () => {
      const r = validateWebhookUrl('ftp://example.com/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('http: and https:')
    })

    it('rejects invalid URL format', () => {
      const r = validateWebhookUrl('not-a-url')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Invalid URL')
    })
  })

  describe('loopback blocking', () => {
    it('blocks localhost', () => {
      const r = validateWebhookUrl('http://localhost:3000/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Loopback')
    })

    it('blocks localhost subdomain', () => {
      const r = validateWebhookUrl('http://app.localhost/hook')
      expect(r.ok).toBe(false)
    })

    it('blocks 127.0.0.1', () => {
      const r = validateWebhookUrl('http://127.0.0.1:8080/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Loopback')
    })

    it('blocks 127.x.x.x range', () => {
      expect(validateWebhookUrl('http://127.0.0.2/hook').ok).toBe(false)
      expect(validateWebhookUrl('http://127.255.255.255/hook').ok).toBe(false)
    })

    it('blocks ::1 (IPv6 loopback)', () => {
      const r = validateWebhookUrl('http://[::1]:8080/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Loopback')
    })

    it('blocks 0.0.0.0', () => {
      const r = validateWebhookUrl('http://0.0.0.0/hook')
      expect(r.ok).toBe(false)
    })
  })

  describe('cloud metadata / link-local blocking', () => {
    it('blocks 169.254.169.254 (AWS/GCP metadata)', () => {
      const r = validateWebhookUrl('http://169.254.169.254/latest/meta-data')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('metadata')
    })

    it('blocks 169.254.x.x range', () => {
      expect(validateWebhookUrl('http://169.254.1.1/hook').ok).toBe(false)
    })

    it('blocks fe80::/10 (IPv6 link-local)', () => {
      const r = validateWebhookUrl('http://[fe80::1]/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Link-local')
    })
  })

  describe('RFC1918 private IP blocking', () => {
    it('blocks 10.x.x.x', () => {
      const r = validateWebhookUrl('http://10.0.0.1/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Private')
    })

    it('blocks 172.16.x.x - 172.31.x.x', () => {
      expect(validateWebhookUrl('http://172.16.0.1/hook').ok).toBe(false)
      expect(validateWebhookUrl('http://172.31.255.255/hook').ok).toBe(false)
    })

    it('allows 172.15.x.x and 172.32.x.x (outside /12)', () => {
      expect(validateWebhookUrl('http://172.15.0.1/hook').ok).toBe(true)
      expect(validateWebhookUrl('http://172.32.0.1/hook').ok).toBe(true)
    })

    it('blocks 192.168.x.x', () => {
      const r = validateWebhookUrl('http://192.168.1.1/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Private')
    })

    it('blocks fc00::/7 (IPv6 unique local)', () => {
      expect(validateWebhookUrl('http://[fc00::1]/hook').ok).toBe(false)
      expect(validateWebhookUrl('http://[fd00::1]/hook').ok).toBe(false)
    })
  })

  describe('ALLOW_PRIVATE_WEBHOOKS=true', () => {
    beforeEach(() => {
      process.env.ALLOW_PRIVATE_WEBHOOKS = 'true'
    })

    it('allows 10.x.x.x', () => {
      expect(validateWebhookUrl('http://10.0.0.1/hook').ok).toBe(true)
    })

    it('allows 172.16.x.x', () => {
      expect(validateWebhookUrl('http://172.16.0.1/hook').ok).toBe(true)
    })

    it('allows 192.168.x.x', () => {
      expect(validateWebhookUrl('http://192.168.1.1/hook').ok).toBe(true)
    })

    it('allows fc00::/7', () => {
      expect(validateWebhookUrl('http://[fc00::1]/hook').ok).toBe(true)
    })

    it('still blocks loopback', () => {
      expect(validateWebhookUrl('http://127.0.0.1/hook').ok).toBe(false)
      expect(validateWebhookUrl('http://localhost/hook').ok).toBe(false)
    })

    it('still blocks cloud metadata', () => {
      expect(validateWebhookUrl('http://169.254.169.254/hook').ok).toBe(false)
    })
  })

  describe('public addresses allowed', () => {
    it('allows public IPv4', () => {
      expect(validateWebhookUrl('https://8.8.8.8/hook').ok).toBe(true)
      expect(validateWebhookUrl('https://1.2.3.4/hook').ok).toBe(true)
    })

    it('allows public hostnames', () => {
      expect(validateWebhookUrl('https://api.example.com/hook').ok).toBe(true)
      expect(validateWebhookUrl('https://hooks.slack.com/hook').ok).toBe(true)
    })

    it('allows public IPv6', () => {
      expect(validateWebhookUrl('http://[2001:4860:4860::8888]/hook').ok).toBe(true)
    })
  })
})
