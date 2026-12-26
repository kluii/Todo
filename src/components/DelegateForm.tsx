/**
 * DelegateForm — shared agent picker + optional instructions + submit.
 * Used by the mobile quick-delegate modal and the TaskDrawer delegation
 * section. Self-contained state; calls `onSubmit` with the chosen agent
 * and trimmed instructions (undefined when empty).
 */

import { useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import type { DelegateAgentDTO } from '~/types/todo'

interface DelegateFormProps {
  /** Configured delegate agents to pick from. */
  agents: DelegateAgentDTO[]
  /** Whether a delegation request is in flight. */
  isPending?: boolean
  /** Called with the chosen agentId and optional instructions. */
  onSubmit: (agentId: string, instructions?: string) => void
  /** When provided, renders a Cancel button beside the submit button. */
  onCancel?: () => void
  /** Prefix for input ids (label htmlFor uniqueness across instances). */
  idPrefix?: string
}

export function DelegateForm({
  agents,
  isPending = false,
  onSubmit,
  onCancel,
  idPrefix = 'delegate',
}: DelegateFormProps) {
  const [agentId, setAgentId] = useState(agents[0]?.id ?? '')
  const [instructions, setInstructions] = useState('')

  // Sync selection if the agents list loads or changes after mount.
  useEffect(() => {
    if (agents.length > 0 && !agents.some((a) => a.id === agentId)) {
      setAgentId(agents[0].id)
    }
  }, [agents, agentId])

  const inputClass =
    'w-full rounded-lg border border-[var(--color-border-strong)] bg-[var(--color-bg)] px-3.5 py-2.5 text-sm text-[var(--color-fg)] placeholder:text-[var(--color-muted)] outline-none focus:border-[var(--color-fg-muted)] transition-colors'

  const handleSubmit = () => {
    if (!agentId || isPending) return
    onSubmit(agentId, instructions.trim() || undefined)
    setInstructions('')
  }

  return (
    <div className="space-y-3">
      <div>
        <label
          htmlFor={`${idPrefix}-agent`}
          className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
        >
          Agent
        </label>
        <select
          id={`${idPrefix}-agent`}
          value={agentId}
          onChange={(e) => setAgentId(e.target.value)}
          className={inputClass}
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
          htmlFor={`${idPrefix}-instructions`}
          className="mb-1.5 block text-sm font-medium text-[var(--color-fg)]"
        >
          Instructions{' '}
          <span className="font-normal text-[var(--color-muted)]">
            (optional)
          </span>
        </label>
        <textarea
          id={`${idPrefix}-instructions`}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          rows={3}
          placeholder="Any extra context for the agent…"
          className={`${inputClass} resize-y`}
        />
      </div>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-[var(--color-border-strong)] px-4 py-2 text-sm font-medium text-[var(--color-fg)] hover:bg-[var(--color-surface-raised)] transition-colors"
          >
            Cancel
          </button>
        )}
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!agentId || isPending}
          className="flex items-center gap-1.5 rounded-lg bg-[var(--color-fg)] px-4 py-2 text-sm font-medium text-[var(--color-bg)] hover:opacity-90 disabled:opacity-50 transition-opacity"
        >
          <Send size={14} />
          {isPending ? 'Delegating…' : 'Delegate'}
        </button>
      </div>
    </div>
  )
}
