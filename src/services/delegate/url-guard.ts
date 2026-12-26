/**
 * SSRF guard for delegate webhook URLs.
 *
 * Blocks requests to loopback, link-local / cloud metadata, and RFC1918
 * private ranges unless `ALLOW_PRIVATE_WEBHOOKS === 'true'`.
 */

/** Result of URL validation. */
export interface UrlGuardResult {
  ok: boolean
  error?: string
}

// IPv4 private / special ranges (CIDR prefixes as [network, prefixBits])
const BLOCKED_IPV4: Array<[number, number]> = [
  // 127.0.0.0/8 — loopback
  [(127 << 24) >>> 0, 8],
  // 0.0.0.0/8 — "this" network
  [0, 8],
  // 169.254.0.0/16 — link-local / cloud metadata (AWS/GCP/Azure)
  [(169 << 24) | (254 << 16), 16],
  // 10.0.0.0/8 — RFC1918
  [(10 << 24) >>> 0, 8],
  // 172.16.0.0/12 — RFC1918
  [(172 << 24) | (16 << 16), 12],
  // 192.168.0.0/16 — RFC1918
  [(192 << 24) | (168 << 16), 16],
]

// IPv6 blocked prefixes (as hex strings, compared after normalization)
const BLOCKED_IPV6_PREFIXES = [
  '::1', // loopback
  '::', // unspecified
  'fe80:', // link-local (fe80::/10)
  'fc00:', // unique local (fc00::/7)
  'fd00:', // unique local (fc00::/7)
]

/** Parse an IPv4 dotted-quad string to a 32-bit integer, or null. */
function parseIPv4(host: string): number | null {
  const parts = host.split('.')
  if (parts.length !== 4) return null
  let addr = 0
  for (const part of parts) {
    const n = Number(part)
    if (!Number.isInteger(n) || n < 0 || n > 255) return null
    addr = (addr << 8) | n
  }
  return addr >>> 0
}

/** Check if an IPv4 address matches a blocked CIDR range. */
function ipv4MatchesCIDR(addr: number, network: number, prefixBits: number): boolean {
  const mask = prefixBits === 0 ? 0 : (~0 << (32 - prefixBits)) >>> 0
  return (addr & mask) === (network & mask)
}

/** Normalize an IPv6 host (strip brackets, lowercase) for prefix matching. */
function normalizeIPv6(host: string): string {
  let h = host.toLowerCase()
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1)
  return h
}

/**
 * Validate a webhook URL against SSRF rules.
 *
 * @param rawUrl - The URL string to validate.
 * @returns `{ ok: true }` when safe, `{ ok: false, error }` when blocked.
 */
export function validateWebhookUrl(rawUrl: string): UrlGuardResult {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    return { ok: false, error: 'Invalid URL format' }
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, error: 'Only http: and https: URLs are allowed' }
  }

  const hostname = url.hostname.toLowerCase()

  // Block localhost by name
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    return { ok: false, error: 'Loopback addresses are not allowed' }
  }

  const allowPrivate = process.env.ALLOW_PRIVATE_WEBHOOKS === 'true'

  // Try IPv4
  const ipv4 = parseIPv4(hostname)
  if (ipv4 !== null) {
    for (const [network, prefix] of BLOCKED_IPV4) {
      if (ipv4MatchesCIDR(ipv4, network, prefix)) {
        // RFC1918 ranges are conditionally allowed
        const isRfc1918 =
          (prefix === 8 && network === (10 << 24)) ||
          (prefix === 12 && network === ((172 << 24) | (16 << 16))) ||
          (prefix === 16 && network === ((192 << 24) | (168 << 16)))
        if (isRfc1918 && allowPrivate) continue
        if (prefix === 8 && network === 0) {
          return { ok: false, error: 'Unspecified addresses are not allowed' }
        }
        if (prefix === 8 && network === (127 << 24)) {
          return { ok: false, error: 'Loopback addresses are not allowed' }
        }
        if (prefix === 16 && network === ((169 << 24) | (254 << 16))) {
          return {
            ok: false,
            error: 'Link-local / cloud metadata addresses are not allowed',
          }
        }
        return { ok: false, error: 'Private IP addresses are not allowed' }
      }
    }
    return { ok: true }
  }

  // Try IPv6
  if (hostname.includes(':')) {
    const v6 = normalizeIPv6(hostname)
    for (const prefix of BLOCKED_IPV6_PREFIXES) {
      if (v6 === prefix.replace(/:$/, '') || v6.startsWith(prefix)) {
        // fc00::/7 (unique local) is conditionally allowed
        if (
          allowPrivate &&
          (prefix === 'fc00:' || prefix === 'fd00:')
        ) {
          continue
        }
        if (prefix === '::1' || prefix === '::') {
          return { ok: false, error: 'Loopback addresses are not allowed' }
        }
        if (prefix === 'fe80:') {
          return {
            ok: false,
            error: 'Link-local addresses are not allowed',
          }
        }
        return { ok: false, error: 'Private IP addresses are not allowed' }
      }
    }
    return { ok: true }
  }

  // Hostname (DNS name) — allowed (DNS resolution happens at fetch time;
  // the fetch itself should also be guarded, but that is the provider's job)
  return { ok: true }
}
