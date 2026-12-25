import { z } from 'zod'
import { resolveRequestUser } from '~/lib/auth-helpers'
import { ServiceError } from '~/services/errors'
import type { ResolvedUser } from '~/types/todo'

/**
 * Shared helpers for API route handlers.
 *
 * Provides consistent authentication, body parsing, and error responses
 * across all REST endpoints.
 */

/** Standard error response shape. */
export interface ErrorBody {
  error: string
}

/**
 * Authenticate the request and return the resolved user.
 * Returns a 401 Response when unauthenticated.
 */
export async function requireUser(
  request: Request,
): Promise<{ user: ResolvedUser } | { response: Response }> {
  const user = await resolveRequestUser(request)
  if (!user) {
    return {
      response: Response.json(
        { error: 'Authentication required' } satisfies ErrorBody,
        { status: 401 },
      ),
    }
  }
  return { user }
}

/**
 * Authenticate via session cookie ONLY.
 *
 * Used on sensitive account routes (API key management): a Bearer API key
 * must not be able to mint or revoke keys, so any `Authorization: Bearer`
 * header is rejected with 403 before session resolution.
 */
export async function requireSessionUser(
  request: Request,
): Promise<{ user: ResolvedUser } | { response: Response }> {
  const authHeader = request.headers.get('authorization')
  if (authHeader && /^\s*bearer\s+/i.test(authHeader)) {
    return {
      response: Response.json(
        {
          error: 'API keys cannot manage API keys. Use session authentication.',
        } satisfies ErrorBody,
        { status: 403 },
      ),
    }
  }
  return requireUser(request)
}

/**
 * Parse and validate a JSON request body against a zod schema.
 * Returns a 400 Response when parsing or validation fails.
 */
export async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<{ data: T } | { response: Response }> {
  let raw: unknown
  try {
    raw = await request.json()
  } catch {
    return {
      response: Response.json(
        { error: 'Invalid JSON body' } satisfies ErrorBody,
        { status: 400 },
      ),
    }
  }

  const result = schema.safeParse(raw)
  if (!result.success) {
    const msg = result.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ')
    return {
      response: Response.json(
        { error: msg || 'Validation failed' } satisfies ErrorBody,
        { status: 400 },
      ),
    }
  }

  return { data: result.data }
}

/**
 * Convert a caught error into an appropriate JSON Response.
 * ServiceError maps to its status code; unknown errors are logged
 * server-side and returned as a generic 500 — raw DB/SQL error messages
 * must never reach the client.
 */
export function errorResponse(err: unknown): Response {
  if (err instanceof ServiceError) {
    return Response.json(
      { error: err.message } satisfies ErrorBody,
      { status: err.status },
    )
  }
  // Log the real error server-side for debugging, but never leak it.
  console.error('[api] Unexpected error:', err)
  return Response.json(
    { error: 'Internal server error' } satisfies ErrorBody,
    { status: 500 },
  )
}

/** Wrap an async handler with consistent error handling. */
export function handle(
  fn: () => Promise<Response>,
): Promise<Response> {
  return fn().catch(errorResponse)
}
