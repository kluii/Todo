/**
 * KluiLogo — official Klui typographic wordmark with "Todo" suffix.
 *
 * Renders the crisp SVG logo: `#FBFBFC` (white) in dark mode,
 * `#0C0C0C` (near-black) in light mode.
 */

interface KluiLogoProps {
  /** Height in pixels. Width scales proportionally (202:123 ratio). */
  height?: number
  /** Append a subtle "Todo" suffix next to the wordmark. */
  showSuffix?: boolean
  /** Additional CSS classes on the wrapper. */
  className?: string
}

export function KluiLogo({
  height = 28,
  showSuffix = true,
  className = '',
}: KluiLogoProps) {
  const width = Math.round((202 / 123) * height)

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <img
        src="/logos/klui-white.svg"
        alt="Klui"
        width={width}
        height={height}
        className="hidden dark:block shrink-0"
        style={{ width, height }}
      />
      <img
        src="/logos/klui-dark.svg"
        alt="Klui"
        width={width}
        height={height}
        className="block dark:hidden shrink-0"
        style={{ width, height }}
      />
      {showSuffix && (
        <span className="text-sm font-medium text-[var(--color-fg-muted)] select-none">
          Todo
        </span>
      )}
    </span>
  )
}
