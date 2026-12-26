import {
  createCipheriv,
  createDecipheriv,
  createHash,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto'

/**
 * Cryptographic helpers for the delegate subsystem.
 *
 * - AES-256-GCM encrypt/decrypt for provider config JSON strings.
 *   Format: `v1:<iv_b64>:<tag_b64>:<cipher_b64>`
 * - Callback token generation, hashing, and constant-time verification.
 *
 * The encryption key is derived via HKDF-SHA256 from
 * `DELEGATE_ENCRYPTION_KEY` (preferred) or `BETTER_AUTH_SECRET` (fallback),
 * using the stable salt `'klui-todo-delegate-v1'`.
 */

const SALT = 'klui-todo-delegate-v1'
const KEY_LENGTH = 32 // AES-256
const IV_LENGTH = 12 // GCM standard nonce size
const AUTH_TAG_LENGTH = 16 // GCM full auth tag
const VERSION = 'v1'

let cachedKey: Buffer | null = null

/** Derive the AES-256 key from env. Cached after first call. */
function getKey(): Buffer {
  if (cachedKey) return cachedKey
  const secret =
    process.env.DELEGATE_ENCRYPTION_KEY || process.env.BETTER_AUTH_SECRET
  if (!secret) {
    throw new Error(
      'DELEGATE_ENCRYPTION_KEY or BETTER_AUTH_SECRET must be set for delegate config encryption',
    )
  }
  cachedKey = Buffer.from(
    hkdfSync('sha256', secret, SALT, '', KEY_LENGTH),
  )
  return cachedKey
}

/** Reset the cached key (used in tests when env changes). */
export function resetCryptoKeyCache(): void {
  cachedKey = null
}

/**
 * Encrypt a UTF-8 string with AES-256-GCM.
 * Returns `v1:<iv_b64>:<tag_b64>:<cipher_b64>`.
 */
export function encryptConfig(plaintext: string): string {
  const key = getKey()
  const iv = randomBytes(IV_LENGTH)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ])
  const tag = cipher.getAuthTag()
  return [
    VERSION,
    iv.toString('base64'),
    tag.toString('base64'),
    encrypted.toString('base64'),
  ].join(':')
}

/**
 * Decrypt a `v1:<iv_b64>:<tag_b64>:<cipher_b64>` string.
 * Throws on malformed input or authentication failure (tamper detection).
 */
export function decryptConfig(payload: string): string {
  const parts = payload.split(':')
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Invalid encrypted config format')
  }
  const key = getKey()
  const iv = Buffer.from(parts[1], 'base64')
  const tag = Buffer.from(parts[2], 'base64')
  const encrypted = Buffer.from(parts[3], 'base64')

  if (iv.length !== IV_LENGTH) {
    throw new Error(`Invalid IV length: expected ${IV_LENGTH}, got ${iv.length}`)
  }
  if (tag.length !== AUTH_TAG_LENGTH) {
    throw new Error(
      `Invalid auth tag length: expected ${AUTH_TAG_LENGTH}, got ${tag.length}`,
    )
  }

  const decipher = createDecipheriv('aes-256-gcm', key, iv, {
    authTagLength: AUTH_TAG_LENGTH,
  })
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    'utf8',
  )
}

/** Generate a random 32-byte callback token as a hex string (64 chars). */
export function generateCallbackToken(): string {
  return randomBytes(32).toString('hex')
}

/** SHA-256 hash of a callback token, as a hex string. */
export function hashCallbackToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

/**
 * Constant-time verification of a callback token against its expected
 * SHA-256 hash. Returns false on any mismatch or malformed input.
 */
export function verifyCallbackToken(
  token: string,
  expectedHash: string,
): boolean {
  try {
    const actual = Buffer.from(hashCallbackToken(token), 'hex')
    const expected = Buffer.from(expectedHash, 'hex')
    if (actual.length !== expected.length) return false
    return timingSafeEqual(actual, expected)
  } catch {
    return false
  }
}
