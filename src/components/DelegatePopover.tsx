/**
 * DelegatePopover — compact monochrome popover for quick-delegating a
 * task from a desktop task card. Rendered in a portal at a fixed position
 * anchored to the trigger button. Closes on Escape, outside click, scroll,
 * or resize. Clicks on the anchor trigger are ignored so the trigger's own
 * click handler can toggle the popover cleanly.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Send } from 'lucide-react'
import type { DelegateAgentDTO } from '~/types/todo'

const POPOVER_WIDTH = 280

interface DelegatePopoverProps {
  /** Configured delegate agents to pick from. */
  agents: DelegateAgentDTO[]
  /** Bounding rect of the trigger button (for positioning). */
  anchorRect: DOMRect
  /** The trigger element — clicks on it are not treated as "outside". */
  anchorEl: HTMLElement | null
  /** Called with the chosen agentId and optional instructions. */
  onDelegate: (agentId: string, instructions?: string) => void
  onClose: () => void
}

export function DelegatePopover({
  agents,
  anchorRect,
  anchorEl,
  onDelegate,
  onClose,
}: DelegatePopoverProps) {
  const [agentId, setAgentId] = useState(agents[0]?.id ?? '')
  const [instructions, setInstructions] = useState('')
  const panelRef = useRef<HTMLDivElement>(null)
  const submittedRef = useRef(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const anchorElRef = useRef(anchorEl)
  anchorElRef.current = anchorEl

  // Position below the anchor, right-aligned, clamped to the viewport.
  const top = anchorRect.bottom + 6
  const left = Math.max(
    8,
    Math.min(
      anchorRect.right - POPOVER_WIDTH,
      window.innerWidth - POPOVER_WIDTH - 8,
    ),
  )

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        onCloseRef.current()
      }
    }
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (panelRef.current?.contains(target)) return
      // Let the trigger's own click handler toggle — don't close here.
      if (anchorElRef.current?.contains(target)) return
      onCloseRef.current()
    }
    const handleScrollOrResize = () => onCloseRef.current()

    document.addEventListener('keydown', handleKeyDown, true)
    document.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('resize', handleScrollOrResize)
    document.addEventListener('scroll', handleScrollOrResize, true)

    return () => {
      document.removeEventListener('keydown', handleKeyDown, true)
      document.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('resize', handleScrollOrResize)
      document.removeEventListener('scroll', handleScrollOrResize, true)
    }
  }, [])

  const handleSubmit = () => {
    if (submittedRef.current || !agentId) return
    submittedRef.current = true
    onDelegate(agentId, instructions.trim() || undefined)
  }

  const inputClass =
    'w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)] transition-colors'

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Delegate task"
      className="fixed z-50 rounded-xl border border-[var(--color-border-strong)] bg-[var(--color-surface)] p-4 shadow-2xl"
      style={{ top, left, width: POPOVER_WIDTH }}
      onKeyDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <p className="mb-3 text-sm font-semibold text-[var(--color-fg)]">
        Delegate task
      </p>

      <div className="space-y-3">
        <div>
          <label
            htmlFor="delegate-agent"
            className="mb-1.5 block text-xs font-medium text-[var(--color-fg-muted)]"
          >
            Agent
          </label>
          <select
            id="delegate-agent"
            value={agentId}
            onChange={(e) => setAgentId(e.target.value)}
            className={inputClass}
            autoFocus
          >
            {agents.map((agent) => (
              <option key={agent.id} value={agent.id}>
                {agent.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="delegate-instructions"
            className="mb-1.5 block text-xs font-medium text-[var(--color-fg-muted)]"
          >
            Instructions{' '}
            <span className="text-[var(--color-muted)]">(optional)</span>
          </label>
          <textarea
            id="delegate-instructions"
            value={instructions}
            onChange={(e) => setInstructions(e.target.value)}
            rows={2}
            placeholder="Any extra context for the agent…"
            className={`${inputClass} resize-none`}
          />
        </div>
      </div>

      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-[var(--color-border-strong)] px-3 py-1.5 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!agentId}
          className="flex items-center gap-1.5 rounded-lg bg-[var(--color-fg)] px-3 py-1.5 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          <Send size={14} />
          Delegate
        </button>
      </div>
    </div>,
    document.body,
  )
}
