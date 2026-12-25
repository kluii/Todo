/**
 * Avatar upload validation — strict server-side checks for data URL
 * profile pictures. Only PNG, JPEG, and WebP are allowed. SVG/HTML/XSS
 * payloads are impossible: magic bytes are verified after base64 decode.
 */

/** Maximum decoded byte size for an uploaded avatar (512 KB). */
export const MAX_AVATAR_BYTES = 512 * 1024

/** Allowed MIME types (exact match). */
const ALLOWED_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const

/** Magic byte signatures for each allowed format. */
const MAGIC_BYTES: Record<string, number[]> = {
  'image/png': [0x89, 0x50, 0x4e, 0x47],
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/webp': [0x52, 0x49, 0x46, 0x46], // RIFF....WEBP checked separately
}

export interface AvatarValidationResult {
  valid: boolean
  error?: string
  mimeType?: string
  byteSize?: number
}

/**
 * Validate a data URL string as an avatar image.
 *
 * Checks:
 * 1. Format is `data:<mime>;base64,<payload>`
 * 2. MIME type is exactly one of image/png, image/jpeg, image/webp
 * 3. Base64 payload length is within bounds BEFORE decoding (pre-decode guard)
 * 4. Base64 payload decodes cleanly
 * 5. Decoded byte size <= 512 KB
 * 6. Magic bytes match the declared MIME type
 *
 * @param dataUrl - The data URL string to validate.
 * @returns Validation result with error message on failure.
 */
export function validateAvatarDataUrl(dataUrl: string): AvatarValidationResult {
  if (typeof dataUrl !== 'string' || dataUrl.length === 0) {
    return { valid: false, error: 'Data URL is required' }
  }

  // Parse the data URL format: data:<mime>;base64,<payload>
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/s)
  if (!match) {
    return { valid: false, error: 'Invalid data URL format' }
  }

  const [, mimeType, base64Payload] = match
  const normalizedMime = mimeType.toLowerCase()

  // Check MIME type allowlist — exact equality, not prefix matching.
  if (!(ALLOWED_MIME_TYPES as readonly string[]).includes(normalizedMime)) {
    return {
      valid: false,
      error: `Unsupported image type: ${mimeType}. Only PNG, JPEG, and WebP are allowed.`,
    }
  }

  // Pre-decode size guard: base64 inflates by ~4/3. Reject payloads that
  // cannot possibly decode to <= MAX_AVATAR_BYTES before calling atob().
  // +4 accounts for padding characters.
  const maxBase64Length = Math.ceil((MAX_AVATAR_BYTES * 4) / 3) + 4
  if (base64Payload.length > maxBase64Length) {
    return {
      valid: false,
      error: `Image too large (max ${MAX_AVATAR_BYTES} bytes)`,
    }
  }

  // Decode base64.
  let bytes: Uint8Array
  try {
    const binary = atob(base64Payload)
    bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i)
    }
  } catch {
    return { valid: false, error: 'Invalid base64 payload' }
  }

  // Check size limit.
  if (bytes.length > MAX_AVATAR_BYTES) {
    return {
      valid: false,
      error: `Image too large: ${bytes.length} bytes (max ${MAX_AVATAR_BYTES})`,
    }
  }

  if (bytes.length === 0) {
    return { valid: false, error: 'Empty image payload' }
  }

  // Verify magic bytes.
  if (normalizedMime === 'image/png') {
    const magic = MAGIC_BYTES['image/png']
    if (!matchesMagicBytes(bytes, magic)) {
      return { valid: false, error: 'PNG magic bytes mismatch' }
    }
  } else if (normalizedMime === 'image/jpeg') {
    const magic = MAGIC_BYTES['image/jpeg']
    if (!matchesMagicBytes(bytes, magic)) {
      return { valid: false, error: 'JPEG magic bytes mismatch' }
    }
  } else if (normalizedMime === 'image/webp') {
    // WebP: RIFF....WEBP — check RIFF at offset 0 and WEBP at offset 8.
    if (bytes.length < 12) {
      return { valid: false, error: 'WebP payload too short' }
    }
    const riff = MAGIC_BYTES['image/webp']
    if (!matchesMagicBytes(bytes, riff)) {
      return { valid: false, error: 'WebP RIFF magic bytes mismatch' }
    }
    const webpSignature = [0x57, 0x45, 0x42, 0x50] // WEBP
    for (let i = 0; i < 4; i++) {
      if (bytes[8 + i] !== webpSignature[i]) {
        return { valid: false, error: 'WebP signature mismatch' }
      }
    }
  }

  return {
    valid: true,
    mimeType: normalizedMime,
    byteSize: bytes.length,
  }
}

/** Check that the first bytes of the payload match the expected magic bytes. */
function matchesMagicBytes(bytes: Uint8Array, magic: number[]): boolean {
  if (bytes.length < magic.length) return false
  for (let i = 0; i < magic.length; i++) {
    if (bytes[i] !== magic[i]) return false
  }
  return true
}
