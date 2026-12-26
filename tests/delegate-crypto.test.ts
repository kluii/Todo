import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import {
  decryptConfig,
  encryptConfig,
  generateCallbackToken,
  hashCallbackToken,
  resetCryptoKeyCache,
  verifyCallbackToken,
} from '~/services/delegate/crypto'

const TEST_SECRET = 'test-secret-key-for-delegate-tests-12345'

describe('delegate/crypto', () => {
  beforeEach(() => {
    process.env.DELEGATE_ENCRYPTION_KEY = TEST_SECRET
    resetCryptoKeyCache()
  })

  afterEach(() => {
    delete process.env.DELEGATE_ENCRYPTION_KEY
    resetCryptoKeyCache()
  })

  describe('encryptConfig / decryptConfig', () => {
    it('roundtrips a JSON string', () => {
      const plaintext = JSON.stringify({
        webhookUrl: 'https://example.com/hook',
        signingSecret: 'super-secret',
      })
      const encrypted = encryptConfig(plaintext)
      const decrypted = decryptConfig(encrypted)
      expect(decrypted).toBe(plaintext)
    })

    it('produces v1: prefixed output with 4 parts', () => {
      const encrypted = encryptConfig('hello')
      const parts = encrypted.split(':')
      expect(parts).toHaveLength(4)
      expect(parts[0]).toBe('v1')
    })

    it('produces different ciphertext for same plaintext (random IV)', () => {
      const a = encryptConfig('same-input')
      const b = encryptConfig('same-input')
      expect(a).not.toBe(b)
      expect(decryptConfig(a)).toBe('same-input')
      expect(decryptConfig(b)).toBe('same-input')
    })

    it('detects tampering with the ciphertext', () => {
      const encrypted = encryptConfig('secret data')
      const parts = encrypted.split(':')
      // Flip a byte in the ciphertext
      const cipher = Buffer.from(parts[3], 'base64')
      cipher[0] = cipher[0] ^ 0xff
      parts[3] = cipher.toString('base64')
      const tampered = parts.join(':')
      expect(() => decryptConfig(tampered)).toThrow()
    })

    it('detects tampering with the auth tag', () => {
      const encrypted = encryptConfig('secret data')
      const parts = encrypted.split(':')
      const tag = Buffer.from(parts[2], 'base64')
      tag[0] = tag[0] ^ 0xff
      parts[2] = tag.toString('base64')
      const tampered = parts.join(':')
      expect(() => decryptConfig(tampered)).toThrow()
    })

    it('rejects malformed input', () => {
      expect(() => decryptConfig('not-valid')).toThrow('Invalid encrypted config format')
      expect(() => decryptConfig('v2:abc:def:ghi')).toThrow('Invalid encrypted config format')
      expect(() => decryptConfig('v1:only:three')).toThrow('Invalid encrypted config format')
    })

    it('rejects a truncated 4-byte auth tag', () => {
      const encrypted = encryptConfig('secret data')
      const parts = encrypted.split(':')
      // Replace the 16-byte tag with a truncated 4-byte tag
      const shortTag = Buffer.from(parts[2], 'base64').subarray(0, 4)
      parts[2] = shortTag.toString('base64')
      const truncated = parts.join(':')
      expect(() => decryptConfig(truncated)).toThrow('Invalid auth tag length')
    })

    it('rejects an invalid IV length', () => {
      const encrypted = encryptConfig('secret data')
      const parts = encrypted.split(':')
      // Replace the 12-byte IV with an 8-byte IV
      const shortIv = Buffer.from(parts[1], 'base64').subarray(0, 8)
      parts[1] = shortIv.toString('base64')
      const badIv = parts.join(':')
      expect(() => decryptConfig(badIv)).toThrow('Invalid IV length')
    })

    it('falls back to BETTER_AUTH_SECRET when DELEGATE_ENCRYPTION_KEY is empty string', () => {
      process.env.DELEGATE_ENCRYPTION_KEY = ''
      process.env.BETTER_AUTH_SECRET = 'fallback-secret'
      resetCryptoKeyCache()
      const encrypted = encryptConfig('test')
      expect(decryptConfig(encrypted)).toBe('test')
      delete process.env.BETTER_AUTH_SECRET
    })

    it('throws when no key is configured', () => {
      delete process.env.DELEGATE_ENCRYPTION_KEY
      delete process.env.BETTER_AUTH_SECRET
      resetCryptoKeyCache()
      expect(() => encryptConfig('test')).toThrow(
        'DELEGATE_ENCRYPTION_KEY or BETTER_AUTH_SECRET must be set',
      )
    })

    it('falls back to BETTER_AUTH_SECRET when DELEGATE_ENCRYPTION_KEY is unset', () => {
      delete process.env.DELEGATE_ENCRYPTION_KEY
      process.env.BETTER_AUTH_SECRET = 'fallback-secret'
      resetCryptoKeyCache()
      const encrypted = encryptConfig('test')
      expect(decryptConfig(encrypted)).toBe('test')
      delete process.env.BETTER_AUTH_SECRET
    })
  })

  describe('generateCallbackToken', () => {
    it('generates a 64-char hex string', () => {
      const token = generateCallbackToken()
      expect(token).toHaveLength(64)
      expect(token).toMatch(/^[0-9a-f]{64}$/)
    })

    it('generates unique tokens', () => {
      const tokens = new Set(Array.from({ length: 100 }, () => generateCallbackToken()))
      expect(tokens.size).toBe(100)
    })
  })

  describe('hashCallbackToken', () => {
    it('produces a 64-char hex SHA-256 hash', () => {
      const hash = hashCallbackToken('my-token')
      expect(hash).toHaveLength(64)
      expect(hash).toMatch(/^[0-9a-f]{64}$/)
    })

    it('is deterministic', () => {
      expect(hashCallbackToken('abc')).toBe(hashCallbackToken('abc'))
    })
  })

  describe('verifyCallbackToken', () => {
    it('returns true for matching token and hash', () => {
      const token = generateCallbackToken()
      const hash = hashCallbackToken(token)
      expect(verifyCallbackToken(token, hash)).toBe(true)
    })

    it('returns false for wrong token', () => {
      const token = generateCallbackToken()
      const hash = hashCallbackToken(token)
      expect(verifyCallbackToken('wrong-token', hash)).toBe(false)
    })

    it('returns false for malformed hash', () => {
      expect(verifyCallbackToken('token', 'not-hex')).toBe(false)
      expect(verifyCallbackToken('token', '')).toBe(false)
    })

    it('returns false for hash of different length', () => {
      const token = generateCallbackToken()
      const shortHash = hashCallbackToken(token).slice(0, 32)
      expect(verifyCallbackToken(token, shortHash)).toBe(false)
    })
  })
})
