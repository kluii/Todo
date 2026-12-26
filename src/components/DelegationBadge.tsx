/**
 * Shared delegate display helpers and the delegation status badge.
 *
 * The badge is monochrome by default; only the `failed` state earns a
 * semantic red tint (DESIGN.md reserves red for errors/destructive).
 * The `running` state shows a subtle pulse dot — it is genuinely live.
 */

import { AlertCircle, Check } from 'lucide-react'
import type { DelegationStatus, TaskDTO } from '~/types/todo'

/** Human label for each delegation status. */
export const DELEGATION_STATUS_LABEL: Record<DelegationStatus, string> = {
  queued: 'Queued',
  running: 'Running',
  done: 'Done',
  failed: 'Failed',
}

/**
 * Mask a webhook URL for display: keep protocol + host, hide the path
 * (which may embed a secret token). Returns the raw URL on parse failure.
 */
export function maskWebhookUrl(url: string): string {
  try {
    const u = new URL(url)
    return `${u.protocol}//${u.host}/…`
  } catch {
    return url
  }
}

/** Subtle monochrome status badge for a delegated task. */
export function DelegationBadge({ task }: { task: TaskDTO }) {
  const status = task.delegationStatus
  if (!status) return null
  const agentName = task.delegateAgentName ?? 'Agent'
  const label = DELEGATION_STATUS_LABEL[status]

  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-red-500/35 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-medium text-red-600 dark:text-red-400 select-none">
        <AlertCircle size={10} />
        {agentName} · {label}
      </span>
    )
  }

  return (
    <span className="inline-flex items-center gap-1 rounded border border-[var(--color-border-strong)] bg-[var(--color-surface-raised)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-fg-muted)] select-none">
      {status === 'running' && (
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--color-fg)] animate-pulse" />
      )}
      {status === 'done' && <Check size={10} strokeWidth={3} />}
      {agentName} · {label}
    </span>
  )
}
