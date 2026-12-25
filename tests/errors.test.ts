import { describe, expect, it } from 'vitest'
import {
  ServiceError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
} from '~/services/errors'

describe('ServiceError', () => {
  it('carries status and message', () => {
    const err = new ServiceError(400, 'bad input')
    expect(err.status).toBe(400)
    expect(err.message).toBe('bad input')
    expect(err.name).toBe('ServiceError')
    expect(err).toBeInstanceOf(Error)
  })
})

describe('error factories', () => {
  it('badRequest returns 400', () => {
    const err = badRequest('invalid')
    expect(err.status).toBe(400)
    expect(err.message).toBe('invalid')
  })

  it('unauthorized returns 401 with default message', () => {
    const err = unauthorized()
    expect(err.status).toBe(401)
    expect(err.message).toBe('Authentication required')
  })

  it('unauthorized accepts custom message', () => {
    const err = unauthorized('No token')
    expect(err.status).toBe(401)
    expect(err.message).toBe('No token')
  })

  it('forbidden returns 403 with default message', () => {
    const err = forbidden()
    expect(err.status).toBe(403)
    expect(err.message).toBe('Insufficient permissions')
  })

  it('notFound returns 404 with default message', () => {
    const err = notFound()
    expect(err.status).toBe(404)
    expect(err.message).toBe('Resource not found')
  })

  it('conflict returns 409', () => {
    const err = conflict('duplicate')
    expect(err.status).toBe(409)
    expect(err.message).toBe('duplicate')
  })
})
