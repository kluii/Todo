import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

/**
 * SSRF guard for delegate webhook URLs.
 *
 * Blocks requests to loopback, link-local / cloud metadata, and RFC1918
 * private ranges unless `ALLOW_PRIVATE_WEBHOOKS === 'true'`.
 *
 * `validateWebhookUrl` checks the URL string synchronously (protocol,
 * literal IPs, localhost names). `assertSafeWebhookUrl` additionally
 * resolves DNS and validates every resolved address — call it right
 * before fetch to prevent DNS-rebinding bypasses.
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

/** Parse an IPv4 dotted-quad string to a 32-bit integer, or null. */
function parseIPv4(host: string): number | null {
  const parts = host.split('.')
  if (parts.length !== 4) return null
  let addr = 0
  for (const part of parts) {
    const n = Number(part)
    if (!Number.isInteger(n) || n < 0 || n > 255) return null
    if (part.length > 1 && part.startsWith('0')) return null // no octal
    addr = (addr << 8) | n
  }
  return addr >>> 0
}

/** Check if an IPv4 address matches a blocked CIDR range. */
function ipv4MatchesCIDR(
  addr: number,
  network: number,
  prefixBits: number,
): boolean {
  const mask = prefixBits === 0 ? 0 : (~0 << (32 - prefixBits)) >>> 0
  return (addr & mask) === (network & mask)
}

/**
 * Parse an IPv6 address string into eight 16-bit groups.
 * Handles "::" compression and embedded IPv4 (::ffff:a.b.c.d).
 * Returns null on invalid input.
 */
function parseIPv6(host: string): number[] | null {
  let h = host.toLowerCase()
  if (h.startsWith('[') && h.endsWith(']')) h = h.slice(1, -1)

  // Strip zone id (fe80::1%eth0)
  const zoneIdx = h.indexOf('%')
  if (zoneIdx !== -1) h = h.slice(0, zoneIdx)

  // Handle embedded IPv4: ::ffff:1.2.3.4 → ::ffff:102:304
  const lastColon = h.lastIndexOf(':')
  const tail = h.slice(lastColon + 1)
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail)
    if (v4 === null) return null
    const hi = ((v4 >>> 16) & 0xffff).toString(16)
    const lo = (v4 & 0xffff).toString(16)
    h = h.slice(0, lastColon + 1) + hi + ':' + lo
  }

  const hasCompression = h.includes('::')
  if (hasCompression && h.indexOf('::') !== h.lastIndexOf('::')) return null

  const sides = h.split('::')
  const head = sides[0] ? sides[0].split(':') : []
  const tailArr = sides.length > 1 && sides[1] ? sides[1].split(':') : []

  const parseGroup = (g: string): number | null => {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null
    return parseInt(g, 16)
  }

  const headNums: number[] = []
  for (const g of head) {
    const n = parseGroup(g)
    if (n === null) return null
    headNums.push(n)
  }
  const tailNums: number[] = []
  for (const g of tailArr) {
    const n = parseGroup(g)
    if (n === null) return null
    tailNums.push(n)
  }

  if (hasCompression) {
    const missing = 8 - headNums.length - tailNums.length
    if (missing < 0) return null
    return [...headNums, ...Array(missing).fill(0), ...tailNums]
  }

  const all = [...headNums, ...tailNums]
  if (all.length !== 8) return null
  return all
}

/** Check whether parsed IPv6 groups match a blocked prefix. */
function ipv6MatchesPrefix(
  groups: number[],
  prefixGroups: number[],
  prefixBits: number,
): boolean {
  for (let i = 0; i < 8; i++) {
    const bitsHere = Math.max(0, Math.min(16, prefixBits - i * 16))
    if (bitsHere === 0) return true
    const mask = bitsHere === 16 ? 0xffff : (0xffff << (16 - bitsHere)) & 0xffff
    if ((groups[i] & mask) !== (prefixGroups[i] & mask)) return false
  }
  return true
}

// IPv6 blocked prefixes as [groups, prefixBits]
const BLOCKED_IPV6: Array<[number[], number]> = [
  // ::1/128 — loopback
  [[0, 0, 0, 0, 0, 0, 0, 1], 128],
  // ::/128 — unspecified
  [[0, 0, 0, 0, 0, 0, 0, 0], 128],
  // fe80::/10 — link-local
  [[0xfe80, 0, 0, 0, 0, 0, 0, 0], 10],
  // fc00::/7 — unique local
  [[0xfc00, 0, 0, 0, 0, 0, 0, 0], 7],
]

/** Result of checking a single IP address against block rules. */
interface IpCheckResult {
  blocked: boolean
  error?: string
  /** True when the block is an RFC1918/ULA range allow-listable via env. */
  allowListable?: boolean
}

/** Check a single IPv4 address (as int) against block rules. */
function checkIPv4(addr: number): IpCheckResult {
  const allowPrivate = process.env.ALLOW_PRIVATE_WEBHOOKS === 'true'
  for (const [network, prefix] of BLOCKED_IPV4) {
    if (!ipv4MatchesCIDR(addr, network, prefix)) continue

    const isRfc1918 =
      (prefix === 8 && network === (10 << 24)) ||
      (prefix === 12 && network === ((172 << 24) | (16 << 16))) ||
      (prefix === 16 && network === ((192 << 24) | (168 << 16)))
    if (isRfc1918) {
      if (allowPrivate) continue
      return {
        blocked: true,
        error: 'Private IP addresses are not allowed',
        allowListable: true,
      }
    }
    if (prefix === 8 && network === 0) {
      return { blocked: true, error: 'Unspecified addresses are not allowed' }
    }
    if (prefix === 8 && network === (127 << 24)) {
      return { blocked: true, error: 'Loopback addresses are not allowed' }
    }
    if (prefix === 16 && network === ((169 << 24) | (254 << 16))) {
      return {
        blocked: true,
        error: 'Link-local / cloud metadata addresses are not allowed',
      }
    }
    return { blocked: true, error: 'Private IP addresses are not allowed' }
  }
  return { blocked: false }
}

/** Check parsed IPv6 groups against block rules. */
function checkIPv6(groups: number[]): IpCheckResult {
  const allowPrivate = process.env.ALLOW_PRIVATE_WEBHOOKS === 'true'

  // Check specific IPv6 prefixes first (::1, ::, fe80::/10, fc00::/7)
  // before IPv4-mapped unpacking — ::1 and :: would otherwise match the
  // IPv4-compatible pattern and be misreported.
  for (const [prefixGroups, prefixBits] of BLOCKED_IPV6) {
    if (!ipv6MatchesPrefix(groups, prefixGroups, prefixBits)) continue

    const isUla = prefixBits === 7 // fc00::/7
    if (isUla) {
      if (allowPrivate) continue
      return {
        blocked: true,
        error: 'Private IP addresses are not allowed',
        allowListable: true,
      }
    }
    if (prefixBits === 128) {
      // ::1 or ::
      const isLoopback = groups[7] === 1
      return {
        blocked: true,
        error: isLoopback
          ? 'Loopback addresses are not allowed'
          : 'Unspecified addresses are not allowed',
      }
    }
    if (prefixBits === 10) {
      return { blocked: true, error: 'Link-local addresses are not allowed' }
    }
    return { blocked: true, error: 'Private IP addresses are not allowed' }
  }

  // IPv4-mapped (::ffff:a.b.c.d) or IPv4-compatible (::a.b.c.d) —
  // unpack and run IPv4 checks. Only after the explicit IPv6 prefixes
  // above so ::1 and :: are not misinterpreted.
  const isV4Mapped =
    groups[0] === 0 &&
    groups[1] === 0 &&
    groups[2] === 0 &&
    groups[3] === 0 &&
    groups[4] === 0 &&
    (groups[5] === 0 || groups[5] === 0xffff)
  if (isV4Mapped) {
    const v4 = ((groups[6] << 16) | groups[7]) >>> 0
    return checkIPv4(v4)
  }

  return { blocked: false }
}

/** Check a hostname or IP literal against SSRF rules. */
function checkHost(hostname: string): UrlGuardResult {
  const host = hostname.toLowerCase()

  // Block localhost by name
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return { ok: false, error: 'Loopback addresses are not allowed' }
  }

  // IPv4 literal
  const ipv4 = parseIPv4(host)
  if (ipv4 !== null) {
    const r = checkIPv4(ipv4)
    return r.blocked ? { ok: false, error: r.error } : { ok: true }
  }

  // IPv6 literal
  if (host.includes(':')) {
    const groups = parseIPv6(host)
    if (groups === null) {
      return { ok: false, error: 'Invalid IPv6 address' }
    }
    const r = checkIPv6(groups)
    return r.blocked ? { ok: false, error: r.error } : { ok: true }
  }

  // Plain DNS hostname — allowed at this layer; assertSafeWebhookUrl
  // resolves and checks the actual addresses before fetch.
  return { ok: true }
}

/**
 * Validate a webhook URL against SSRF rules (synchronous string checks).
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

  return checkHost(url.hostname)
}

/**
 * Async SSRF check: validate the URL string, then resolve DNS and verify
 * every resolved IP against the same guard. Call immediately before fetch.
 *
 * Skips DNS resolution when the hostname is already an IP literal.
 * Throws Error with a safe message when blocked.
 */
export async function assertSafeWebhookUrl(rawUrl: string): Promise<void> {
  const preliminary = validateWebhookUrl(rawUrl)
  if (!preliminary.ok) {
    throw new Error(preliminary.error ?? 'URL failed SSRF validation')
  }

  const url = new URL(rawUrl)
  const hostname = url.hostname.toLowerCase()

  // IP literal — already checked by validateWebhookUrl, skip DNS.
  if (isIP(hostname.replace(/^\[|\]$/g, '')) !== 0) {
    return
  }

  let addresses: Array<{ address: string; family: number }>
  try {
    addresses = await lookup(hostname, { all: true })
  } catch {
    throw new Error('DNS resolution failed for webhook host')
  }

  if (addresses.length === 0) {
    throw new Error('DNS resolution returned no addresses for webhook host')
  }

  for (const { address, family } of addresses) {
    if (family === 4) {
      const v4 = parseIPv4(address)
      if (v4 === null) continue
      const r = checkIPv4(v4)
      if (r.blocked) {
        throw new Error(r.error ?? 'Resolved address is not allowed')
      }
    } else if (family === 6) {
      const groups = parseIPv6(address)
      if (groups === null) continue
      const r = checkIPv6(groups)
      if (r.blocked) {
        throw new Error(r.error ?? 'Resolved address is not allowed')
      }
    }
  }
}
