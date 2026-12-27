/**
 * Dynamic Open Graph image renderer for Klui Todo.
 *
 * Renders 1200x630 PNG social cards via Satori (HTML/CSS -> SVG) and
 * @resvg/resvg-wasm (SVG -> PNG, pure WASM — safe on Alpine/musl).
 *
 * Design matches the Klui Todo dark-mode UI and is aligned 1:1 with
 * Klui Board's OG card: `#09090b` canvas, `#101013` inner surface card
 * with `#27272a` hairline border, white typographic logo, product title
 * in `#fafafa`, subtitle in `#a1a1aa`.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement, type ReactNode } from 'react'
import satori from 'satori'
import { initWasm, Resvg } from '@resvg/resvg-wasm'

/* -------------------------------------------------------------------------- */
/*  Constants                                                                  */
/* -------------------------------------------------------------------------- */

const OG_WIDTH = 1200
const OG_HEIGHT = 630

const COLOR_BG = '#09090b'
const COLOR_SURFACE = '#101013'
const COLOR_BORDER = '#27272a'
const COLOR_FG = '#fafafa'
const COLOR_FG_MUTED = '#a1a1aa'

/* -------------------------------------------------------------------------- */
/*  Lazy singletons: fonts, WASM, logo                                         */
/* -------------------------------------------------------------------------- */

let fontsPromise: Promise<Buffer[]> | null = null
let wasmPromise: Promise<void> | null = null
let logoDataUriCache: string | null = null
let pngPromise: Promise<Uint8Array<ArrayBuffer>> | null = null

function loadFonts(): Promise<Buffer[]> {
  if (!fontsPromise) {
    fontsPromise = Promise.resolve()
      .then(() => {
        const dir = join(process.cwd(), 'assets', 'fonts')
        return [
          readFileSync(join(dir, 'Inter-Regular.ttf')),
          readFileSync(join(dir, 'Inter-SemiBold.ttf')),
        ]
      })
      .catch((err) => {
        fontsPromise = null
        throw err
      })
  }
  return fontsPromise
}

function initResvgWasm(): Promise<void> {
  if (!wasmPromise) {
    wasmPromise = Promise.resolve()
      .then(() => {
        const wasmPath = join(
          process.cwd(),
          'node_modules',
          '@resvg',
          'resvg-wasm',
          'index_bg.wasm',
        )
        return initWasm(readFileSync(wasmPath))
      })
      .catch((err) => {
        wasmPromise = null
        throw err
      })
  }
  return wasmPromise
}

/** Read the white Klui logo SVG and return it as a base64 data URI. */
function getLogoDataUri(): string {
  if (!logoDataUriCache) {
    const svgPath = join(process.cwd(), 'public', 'logos', 'klui-white.svg')
    const svg = readFileSync(svgPath, 'utf-8')
    logoDataUriCache = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  }
  return logoDataUriCache
}

/* -------------------------------------------------------------------------- */
/*  Satori element builders                                                    */
/* -------------------------------------------------------------------------- */

function buildLogoRow(): ReactNode {
  return createElement(
    'div',
    {
      style: {
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
      },
    },
    createElement('img', {
      src: getLogoDataUri(),
      width: 56,
      height: 34,
      style: { objectFit: 'contain' },
    }),
    createElement(
      'div',
      {
        style: {
          fontSize: '24px',
          fontWeight: 400,
          color: COLOR_FG_MUTED,
          fontFamily: 'Inter',
        },
      },
      'Todo',
    ),
  )
}

/* -------------------------------------------------------------------------- */
/*  Public rendering API                                                       */
/* -------------------------------------------------------------------------- */

/**
 * Render the generic fallback OG image (1200x630 PNG).
 *
 * Same left-aligned architectural layout as Klui Board's default card:
 * top row (logo + "Todo" label), center ("Klui Todo" title), bottom
 * (subtitle). Used for `/api/og/default` as the site-wide default
 * `og:image`.
 *
 * The result is memoized in a module-level promise: subsequent calls
 * return the same rendered PNG without re-running Satori + resvg-wasm.
 * A failed render clears the cache so the next call retries.
 */
export function renderDefaultOgImage(): Promise<Uint8Array<ArrayBuffer>> {
  if (!pngPromise) {
    pngPromise = renderDefaultOgImageUncached().catch((err) => {
      pngPromise = null
      throw err
    })
  }
  return pngPromise
}

async function renderDefaultOgImageUncached(): Promise<
  Uint8Array<ArrayBuffer>
> {
  const [fonts] = await Promise.all([loadFonts(), initResvgWasm()])

  const element = createElement(
    'div',
    {
      style: {
        width: `${OG_WIDTH}px`,
        height: `${OG_HEIGHT}px`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: COLOR_BG,
        fontFamily: 'Inter',
      },
    },
    // Inner surface card
    createElement(
      'div',
      {
        style: {
          width: `${OG_WIDTH - 80}px`,
          height: `${OG_HEIGHT - 80}px`,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: COLOR_SURFACE,
          border: `1px solid ${COLOR_BORDER}`,
          borderRadius: '20px',
          padding: '64px',
        },
      },
      // Top row: logo + Todo label
      buildLogoRow(),
      // Center: product title
      createElement(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            flex: 1,
            padding: '24px 0',
          },
        },
        createElement(
          'div',
          {
            style: {
              fontSize: '78px',
              fontWeight: 600,
              color: COLOR_FG,
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
            },
          },
          'Klui Todo',
        ),
      ),
      // Bottom row: subtitle
      createElement(
        'div',
        {
          style: {
            fontSize: '28px',
            fontWeight: 400,
            color: COLOR_FG_MUTED,
            fontFamily: 'Inter',
          },
        },
        'Self-hosted todo & week agenda for humans & agents',
      ),
    ),
  )

  const svg = await satori(element, {
    width: OG_WIDTH,
    height: OG_HEIGHT,
    fonts: [
      { name: 'Inter', data: fonts[0], weight: 400, style: 'normal' },
      { name: 'Inter', data: fonts[1], weight: 600, style: 'normal' },
    ],
  })

  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: OG_WIDTH },
    background: COLOR_BG,
  })
  // Copy into a fresh ArrayBuffer-backed Uint8Array so the result is
  // assignable to BodyInit (DOM BufferSource requires ArrayBuffer, not
  // ArrayBufferLike).
  return new Uint8Array(resvg.render().asPng())
}
