/**
 * Toast — lightweight accessible toast notification system.
 *
 * Provides `ToastProvider` (wrap at root) and `useToast()` hook.
 * Toasts stack bottom-right, auto-dismiss after ~3.5s, max 4 visible.
 * Variants: `default`/`success` (monochrome) and `destructive`/`error` (red accent).
 */

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { Check, AlertTriangle, X } from 'lucide-react'

export type ToastVariant = 'default' | 'success' | 'destructive' | 'error'

export interface ToastItem {
  id: string
  message: string
  variant: ToastVariant
}

interface ToastContextValue {
  toast: (message: string, variant?: ToastVariant) => void
  dismiss: (id: string) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const AUTO_DISMISS_MS = 3500
const MAX_VISIBLE = 4

/** Access the toast dispatcher. Must be used inside `ToastProvider`. */
export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used within ToastProvider')
  return ctx
}

let nextId = 0

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
    const timer = timers.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timers.current.delete(id)
    }
  }, [])

  const toast = useCallback(
    (message: string, variant: ToastVariant = 'default') => {
      const id = `toast-${++nextId}`
      setToasts((prev) => {
        const next = [...prev, { id, message, variant }]
        while (next.length > MAX_VISIBLE) {
          const dropped = next.shift()
          if (dropped) {
            const t = timers.current.get(dropped.id)
            if (t) clearTimeout(t)
            timers.current.delete(dropped.id)
          }
        }
        return next
      })
      const timer = setTimeout(() => dismiss(id), AUTO_DISMISS_MS)
      timers.current.set(id, timer)
    },
    [dismiss],
  )

  return (
    <ToastContext.Provider value={{ toast, dismiss }}>
      {children}
      <div
        aria-live="polite"
        role="status"
        className="pointer-events-none fixed bottom-4 right-4 z-[100] flex flex-col gap-2 items-end"
      >
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onDismiss={() => dismiss(t.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

function ToastCard({
  toast,
  onDismiss,
}: {
  toast: ToastItem
  onDismiss: () => void
}) {
  const isDestructive =
    toast.variant === 'destructive' || toast.variant === 'error'
  const isSuccess =
    toast.variant === 'success' || toast.variant === 'default'

  return (
    <div
      role="alert"
      className={`pointer-events-auto flex items-center gap-2.5 rounded-lg border px-4 py-3 shadow-lg max-w-sm ${
        isDestructive
          ? 'border-red-600/50 bg-[var(--color-surface)] text-[var(--color-fg)]'
          : 'border-[var(--color-border-strong)] bg-[var(--color-surface)] text-[var(--color-fg)]'
      }`}
      style={{ animation: 'toast-slide-in 0.2s ease-out' }}
    >
      {isDestructive ? (
        <AlertTriangle size={16} className="shrink-0 text-red-500" />
      ) : isSuccess ? (
        <Check size={16} className="shrink-0 text-[var(--color-fg-muted)]" />
      ) : null}
      <span className="text-sm flex-1">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="shrink-0 rounded-md p-0.5 text-[var(--color-muted)] hover:text-[var(--color-fg)] transition-colors"
      >
        <X size={14} />
      </button>
    </div>
  )
}
