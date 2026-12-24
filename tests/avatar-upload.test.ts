import { describe, it, expect } from 'vitest'
import {
  validateAvatarDataUrl,
  MAX_AVATAR_BYTES,
} from '~/lib/avatar-upload'

/** Build a minimal valid PNG data URL (1x1 transparent pixel). */
function pngDataUrl(): string {
  // Minimal 1x1 PNG: magic bytes + IHDR + IDAT + IEND
  const hex =
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489' +
    '0000000d49444154789c626001000000ffff03000006000557bfabd40000000049454e44ae426082'
  const bytes = new Uint8Array(hex.length / 2)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.substr(i * 2, 2), 16)
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return `data:image/png;base64,${btoa(binary)}`
}

/** Build a minimal valid JPEG data URL (SOI + EOI). */
function jpegDataUrl(): string {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9])
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return `data:image/jpeg;base64,${btoa(binary)}`
}

/** Build a minimal valid WebP data URL (RIFF....WEBP). */
function webpDataUrl(): string {
  const bytes = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, // RIFF
    0x00, 0x00, 0x00, 0x00, // size (placeholder)
    0x57, 0x45, 0x42, 0x50, // WEBP
  ])
  let binary = ''
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i])
  }
  return `data:image/webp;base64,${btoa(binary)}`
}

describe('avatar-upload', () => {
  describe('validateAvatarDataUrl', () => {
    it('accepts a valid PNG data URL', () => {
      const result = validateAvatarDataUrl(pngDataUrl())
      expect(result.valid).toBe(true)
      expect(result.mimeType).toBe('image/png')
    })

    it('accepts a valid JPEG data URL', () => {
      const result = validateAvatarDataUrl(jpegDataUrl())
      expect(result.valid).toBe(true)
      expect(result.mimeType).toBe('image/jpeg')
    })

    it('accepts a valid WebP data URL', () => {
      const result = validateAvatarDataUrl(webpDataUrl())
      expect(result.valid).toBe(true)
      expect(result.mimeType).toBe('image/webp')
    })

    it('rejects empty input', () => {
      expect(validateAvatarDataUrl('').valid).toBe(false)
    })

    it('rejects non-data-URL strings', () => {
      expect(validateAvatarDataUrl('https://example.com/avatar.png').valid).toBe(false)
      expect(validateAvatarDataUrl('not-a-data-url').valid).toBe(false)
    })

    it('rejects SVG (XSS vector)', () => {
      const svg = `data:image/svg+xml;base64,${btoa('<svg onload="alert(1)"/>')}`
      const result = validateAvatarDataUrl(svg)
      expect(result.valid).toBe(false)
      expect(result.error).toContain('Unsupported image type')
    })

    it('rejects HTML (XSS vector)', () => {
      const html = `data:text/html;base64,${btoa('<script>alert(1)</script>')}`
      const result = validateAvatarDataUrl(html)
      expect(result.valid).toBe(false)
    })

    it('rejects PNG MIME with wrong magic bytes', () => {
      // Claim PNG but send JPEG bytes.
      const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0])
      let binary = ''
      for (let i = 0; i < jpegBytes.length; i++) {
        binary += String.fromCharCode(jpegBytes[i])
      }
      const fake = `data:image/png;base64,${btoa(binary)}`
      const result = validateAvatarDataUrl(fake)
      expect(result.valid).toBe(false)
      expect(result.error).toContain('magic bytes')
    })

    it('rejects invalid base64', () => {
      const result = validateAvatarDataUrl('data:image/png;base64,!!!invalid!!!')
      expect(result.valid).toBe(false)
    })

    it('rejects oversized payloads', () => {
      // Create a payload larger than MAX_AVATAR_BYTES.
      const bigBytes = new Uint8Array(MAX_AVATAR_BYTES + 1)
      bigBytes[0] = 0x89
      bigBytes[1] = 0x50
      bigBytes[2] = 0x4e
      bigBytes[3] = 0x47
      let binary = ''
      for (let i = 0; i < bigBytes.length; i++) {
        binary += String.fromCharCode(bigBytes[i])
      }
      const big = `data:image/png;base64,${btoa(binary)}`
      const result = validateAvatarDataUrl(big)
      expect(result.valid).toBe(false)
      expect(result.error).toContain('too large')
    })

    it('rejects WebP with wrong signature', () => {
      const bytes = new Uint8Array([
        0x52, 0x49, 0x46, 0x46, // RIFF
        0x00, 0x00, 0x00, 0x00,
        0x58, 0x58, 0x58, 0x58, // XXXX instead of WEBP
      ])
      let binary = ''
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i])
      }
      const fake = `data:image/webp;base64,${btoa(binary)}`
      const result = validateAvatarDataUrl(fake)
      expect(result.valid).toBe(false)
    })

    it('rejects WebP payload that is too short', () => {
      const bytes = new Uint8Array([0x52, 0x49, 0x46, 0x46]) // just RIFF
      let binary = ''
      for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i])
      }
      const fake = `data:image/webp;base64,${btoa(binary)}`
      const result = validateAvatarDataUrl(fake)
      expect(result.valid).toBe(false)
      expect(result.error).toContain('too short')
    })
  })
})
