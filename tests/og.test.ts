import { describe, expect, it } from 'vitest'
import { renderDefaultOgImage } from '~/lib/og'

/** Read a big-endian UInt32 from a byte array at the given offset. */
function readUInt32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  )
}

describe('og image renderer', () => {
  it('renders a valid PNG', async () => {
    const png = await renderDefaultOgImage()
    expect(png).toBeInstanceOf(Uint8Array)
    expect(png.length).toBeGreaterThan(0)

    // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    for (let i = 0; i < magic.length; i++) {
      expect(png[i]).toBe(magic[i])
    }
  })

  it('renders at 1200x630', async () => {
    const png = await renderDefaultOgImage()

    // IHDR chunk starts at byte 8 (after magic + length + "IHDR").
    // Width is at offset 16, height at offset 20 within the PNG file.
    expect(readUInt32BE(png, 16)).toBe(1200)
    expect(readUInt32BE(png, 20)).toBe(630)
  })

  it('produces deterministic output across calls', async () => {
    const a = await renderDefaultOgImage()
    const b = await renderDefaultOgImage()
    expect(a.length).toBe(b.length)
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
  })
})
