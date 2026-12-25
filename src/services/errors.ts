/**
 * Typed service errors that map cleanly to HTTP status codes.
 *
 * Services throw these; route handlers catch and convert to JSON responses.
 * MCP tool handlers catch and convert to tool error results.
 */

/** HTTP status code associated with a service error. */
export type ErrorStatus = 400 | 401 | 403 | 404 | 409

/** A service-level error with an HTTP status code and message. */
export class ServiceError extends Error {
  readonly status: ErrorStatus

  constructor(status: ErrorStatus, message: string) {
    super(message)
    this.name = 'ServiceError'
    this.status = status
  }
}

/** 400 — the request input is invalid. */
export function badRequest(message: string): ServiceError {
  return new ServiceError(400, message)
}

/** 401 — the caller is not authenticated. */
export function unauthorized(message = 'Authentication required'): ServiceError {
  return new ServiceError(401, message)
}

/** 403 — the caller lacks permission for this action. */
export function forbidden(message = 'Insufficient permissions'): ServiceError {
  return new ServiceError(403, message)
}

/** 404 — the requested resource does not exist. */
export function notFound(message = 'Resource not found'): ServiceError {
  return new ServiceError(404, message)
}

/** 409 — the request conflicts with current state (e.g. duplicate name). */
export function conflict(message: string): ServiceError {
  return new ServiceError(409, message)
}
