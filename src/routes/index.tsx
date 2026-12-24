import { createFileRoute } from '@tanstack/react-router'

/**
 * Index page — placeholder. The full todo UI is built by the UI worker
 * on top of this backend scaffold.
 */
export const Route = createFileRoute('/')({
  component: IndexPage,
})

function IndexPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--color-bg)]">
      <div className="text-center">
        <h1 className="text-2xl font-semibold text-[var(--color-fg)]">
          Klui Todo
        </h1>
        <p className="mt-2 text-sm text-[var(--color-fg-muted)]">
          Personal todo app. UI under construction.
        </p>
      </div>
    </div>
  )
}
