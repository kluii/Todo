import { createFileRoute } from '@tanstack/react-router'

/**
 * Health check endpoint.
 * Returns `{ ok: true }` when the server is up. Used by Docker healthchecks,
 * load balancers, and uptime monitors.
 */
export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: () => Response.json({ ok: true }),
    },
  },
})
