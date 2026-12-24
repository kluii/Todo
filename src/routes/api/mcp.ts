import { createFileRoute } from '@tanstack/react-router'
import { handleMcpRequest } from '~/mcp/server'

/**
 * `/api/mcp` — Streamable HTTP MCP endpoint.
 *
 * All methods (GET, POST, DELETE) are forwarded to the MCP transport.
 * Authentication is handled inside `handleMcpRequest` via
 * `resolveRequestUser` — accepts `Authorization: Bearer <api_key>`
 * or session cookies. Returns 401 when unauthenticated.
 */
export const Route = createFileRoute('/api/mcp')({
  server: {
    handlers: {
      GET: ({ request }) => handleMcpRequest(request),
      POST: ({ request }) => handleMcpRequest(request),
      DELETE: ({ request }) => handleMcpRequest(request),
    },
  },
})
