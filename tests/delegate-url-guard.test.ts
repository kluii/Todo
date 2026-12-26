import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'

// Mock dns.lookup for assertSafeWebhookUrl tests
vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(),
}))

import { lookup } from 'node:dns/promises'
import {
  assertSafeWebhookUrl,
  validateWebhookUrl,
} from '~/services/delegate/url-guard'

const mockLookup = lookup as unknown as ReturnType<typeof vi.fn>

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

  describe('IPv4-mapped IPv6 addresses', () => {
    it('blocks ::ffff:127.0.0.1 (IPv4-mapped loopback)', () => {
      const r = validateWebhookUrl('http://[::ffff:127.0.0.1]/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Loopback')
    })

    it('blocks ::ffff:10.0.0.1 (IPv4-mapped RFC1918)', () => {
      const r = validateWebhookUrl('http://[::ffff:10.0.0.1]/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Private')
    })

    it('blocks ::ffff:169.254.169.254 (IPv4-mapped metadata)', () => {
      const r = validateWebhookUrl('http://[::ffff:169.254.169.254]/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('metadata')
    })

    it('blocks ::ffff:7f00:1 (hex form of ::ffff:127.0.0.1)', () => {
      const r = validateWebhookUrl('http://[::ffff:7f00:1]/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Loopback')
    })

    it('blocks ::ffff:a9fe:a9fe (hex form of ::ffff:169.254.169.254)', () => {
      const r = validateWebhookUrl('http://[::ffff:a9fe:a9fe]/hook')
      expect(r.ok).toBe(false)
    })

    it('allows ::ffff:8.8.8.8 (IPv4-mapped public)', () => {
      expect(validateWebhookUrl('http://[::ffff:8.8.8.8]/hook').ok).toBe(true)
    })

    it('blocks ::127.0.0.1 (IPv4-compatible loopback)', () => {
      const r = validateWebhookUrl('http://[::127.0.0.1]/hook')
      expect(r.ok).toBe(false)
    })
  })

  describe('IPv6 edge cases', () => {
    it('blocks :: (unspecified)', () => {
      const r = validateWebhookUrl('http://[::]/hook')
      expect(r.ok).toBe(false)
      expect(r.error).toContain('Unspecified')
    })

    it('blocks fe80::/10 range (not just fe80:: prefix)', () => {
      expect(validateWebhookUrl('http://[fe80::1]/hook').ok).toBe(false)
      expect(validateWebhookUrl('http://[fe90::1]/hook').ok).toBe(false)
      expect(validateWebhookUrl('http://[fea0::1]/hook').ok).toBe(false)
      expect(validateWebhookUrl('http://[febf::1]/hook').ok).toBe(false)
    })

    it('allows fec0:: (outside fe80::/10)', () => {
      expect(validateWebhookUrl('http://[fec0::1]/hook').ok).toBe(true)
    })

    it('blocks fc00::/7 range', () => {
      expect(validateWebhookUrl('http://[fc00::1]/hook').ok).toBe(false)
      expect(validateWebhookUrl('http://[fd00::1]/hook').ok).toBe(false)
      expect(validateWebhookUrl('http://[fdff::1]/hook').ok).toBe(false)
    })

    it('allows fe00:: (outside fc00::/7)', () => {
      expect(validateWebhookUrl('http://[fe00::1]/hook').ok).toBe(true)
    })

    it('blocks ::1 with zone id', () => {
      const r = validateWebhookUrl('http://[::1%25eth0]/hook')
      expect(r.ok).toBe(false)
    })
  })

  describe('assertSafeWebhookUrl', () => {
    beforeEach(() => {
      mockLookup.mockReset()
      delete process.env.ALLOW_PRIVATE_WEBHOOKS
    })

    it('resolves public DNS and allows', async () => {
      mockLookup.mockResolvedValue([
        { address: '93.184.216.34', family: 4 },
      ])
      await expect(
        assertSafeWebhookUrl('https://example.com/hook'),
      ).resolves.toBeUndefined()
    })

    it('blocks when DNS resolves to private IP', async () => {
      mockLookup.mockResolvedValue([
        { address: '10.0.0.1', family: 4 },
      ])
      await expect(
        assertSafeWebhookUrl('https://evil.example.com/hook'),
      ).rejects.toThrow('Private')
    })

    it('blocks when DNS resolves to loopback', async () => {
      mockLookup.mockResolvedValue([
        { address: '127.0.0.1', family: 4 },
      ])
      await expect(
        assertSafeWebhookUrl('https://evil.example.com/hook'),
      ).rejects.toThrow('Loopback')
    })

    it('blocks when DNS resolves to cloud metadata IP', async () => {
      mockLookup.mockResolvedValue([
        { address: '169.254.169.254', family: 4 },
      ])
      await expect(
        assertSafeWebhookUrl('https://evil.example.com/hook'),
      ).rejects.toThrow('metadata')
    })

    it('blocks when any resolved address is private (mixed A records)', async () => {
      mockLookup.mockResolvedValue([
        { address: '93.184.216.34', family: 4 },
        { address: '192.168.1.1', family: 4 },
      ])
      await expect(
        assertSafeWebhookUrl('https://evil.example.com/hook'),
      ).rejects.toThrow('Private')
    })

    it('blocks when DNS resolves to IPv6 loopback', async () => {
      mockLookup.mockResolvedValue([
        { address: '::1', family: 6 },
      ])
      await expect(
        assertSafeWebhookUrl('https://evil.example.com/hook'),
      ).rejects.toThrow('Loopback')
    })

    it('blocks when DNS resolves to IPv4-mapped IPv6 loopback', async () => {
      mockLookup.mockResolvedValue([
        { address: '::ffff:127.0.0.1', family: 6 },
      ])
      await expect(
        assertSafeWebhookUrl('https://evil.example.com/hook'),
      ).rejects.toThrow('Loopback')
    })

    it('skips DNS lookup for IP literals', async () => {
      await expect(
        assertSafeWebhookUrl('https://8.8.8.8/hook'),
      ).resolves.toBeUndefined()
      expect(mockLookup).not.toHaveBeenCalled()
    })

    it('rejects IP literal that is blocked', async () => {
      await expect(
        assertSafeWebhookUrl('http://127.0.0.1/hook'),
      ).rejects.toThrow('Loopback')
      expect(mockLookup).not.toHaveBeenCalled()
    })

    it('throws when DNS resolution fails', async () => {
      mockLookup.mockRejectedValue(new Error('ENOTFOUND'))
      await expect(
        assertSafeWebhookUrl('https://nonexistent.example.com/hook'),
      ).rejects.toThrow('DNS resolution failed')
    })

    it('throws when DNS returns no addresses', async () => {
      mockLookup.mockResolvedValue([])
      await expect(
        assertSafeWebhookUrl('https://empty.example.com/hook'),
      ).rejects.toThrow('no addresses')
    })
  })
})
