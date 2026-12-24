import { describe, it, expect } from 'vitest'
import { z } from 'zod'
import { isValidDateString } from '~/services/recurrence'
import { isValidRank } from '~/services/lexorank'

/**
 * Zod schema validation tests for API input shapes.
 *
 * These mirror the schemas used in the REST route handlers and MCP tools,
 * verifying that malformed input is rejected at the validation layer.
 */

const dateString = z
  .string()
  .refine(isValidDateString, { message: 'Expected YYYY-MM-DD format' })

const recurrenceRule = z.enum(['daily', 'weekdays', 'weekly', 'monthly'])

const createTaskSchema = z.object({
  title: z.string().min(1).max(500),
  scheduled_date: dateString,
  notes: z.string().optional(),
  recurrence_rule: recurrenceRule.nullable().optional(),
})

const patchTaskSchema = z.object({
  title: z.string().min(1).max(500).optional(),
  notes: z.string().optional(),
  recurrence_rule: recurrenceRule.nullable().optional(),
  completed: z.boolean().optional(),
})

const moveTaskSchema = z.object({
  scheduled_date: dateString.optional(),
  position: z
    .string()
    .refine(isValidRank, { message: 'Invalid lexical rank format' })
    .optional(),
  after_task_id: z.string().uuid().optional(),
  before_task_id: z.string().uuid().optional(),
})

const listTasksQuerySchema = z.object({
  from: dateString,
  to: dateString,
  completed: z.enum(['true', 'false']).optional(),
})

describe('Zod validation — createTaskSchema', () => {
  it('accepts a valid create payload', () => {
    const result = createTaskSchema.safeParse({
      title: 'Buy groceries',
      scheduled_date: '2025-01-15',
    })
    expect(result.success).toBe(true)
  })

  it('accepts optional notes and recurrence_rule', () => {
    const result = createTaskSchema.safeParse({
      title: 'Buy groceries',
      scheduled_date: '2025-01-15',
      notes: 'Milk, eggs, bread',
      recurrence_rule: 'weekly',
    })
    expect(result.success).toBe(true)
  })

  it('rejects empty title', () => {
    const result = createTaskSchema.safeParse({
      title: '',
      scheduled_date: '2025-01-15',
    })
    expect(result.success).toBe(false)
  })

  it('rejects title over 500 chars', () => {
    const result = createTaskSchema.safeParse({
      title: 'x'.repeat(501),
      scheduled_date: '2025-01-15',
    })
    expect(result.success).toBe(false)
  })

  it('rejects invalid date format', () => {
    const result = createTaskSchema.safeParse({
      title: 'Test',
      scheduled_date: '15/01/2025',
    })
    expect(result.success).toBe(false)
  })

  it('rejects impossible date', () => {
    const result = createTaskSchema.safeParse({
      title: 'Test',
      scheduled_date: '2025-02-30',
    })
    expect(result.success).toBe(false)
  })

  it('rejects invalid recurrence_rule', () => {
    const result = createTaskSchema.safeParse({
      title: 'Test',
      scheduled_date: '2025-01-15',
      recurrence_rule: 'yearly',
    })
    expect(result.success).toBe(false)
  })

  it('accepts null recurrence_rule', () => {
    const result = createTaskSchema.safeParse({
      title: 'Test',
      scheduled_date: '2025-01-15',
      recurrence_rule: null,
    })
    expect(result.success).toBe(true)
  })
})

describe('Zod validation — patchTaskSchema', () => {
  it('accepts empty object (no-op update)', () => {
    const result = patchTaskSchema.safeParse({})
    expect(result.success).toBe(true)
  })

  it('accepts completed flag', () => {
    const result = patchTaskSchema.safeParse({ completed: true })
    expect(result.success).toBe(true)
  })

  it('accepts clearing recurrence with null', () => {
    const result = patchTaskSchema.safeParse({ recurrence_rule: null })
    expect(result.success).toBe(true)
  })

  it('rejects invalid recurrence_rule', () => {
    const result = patchTaskSchema.safeParse({ recurrence_rule: 'hourly' })
    expect(result.success).toBe(false)
  })
})

describe('Zod validation — moveTaskSchema', () => {
  it('accepts scheduled_date only', () => {
    const result = moveTaskSchema.safeParse({
      scheduled_date: '2025-01-20',
    })
    expect(result.success).toBe(true)
  })

  it('accepts position only', () => {
    const result = moveTaskSchema.safeParse({ position: 'a1' })
    expect(result.success).toBe(true)
  })

  it('accepts after_task_id and before_task_id', () => {
    const result = moveTaskSchema.safeParse({
      after_task_id: '550e8400-e29b-41d4-a716-446655440000',
      before_task_id: '550e8400-e29b-41d4-a716-446655440001',
    })
    expect(result.success).toBe(true)
  })

  it('rejects invalid position rank', () => {
    const result = moveTaskSchema.safeParse({ position: 'INVALID!' })
    expect(result.success).toBe(false)
  })

  it('rejects position ending in zero', () => {
    const result = moveTaskSchema.safeParse({ position: 'a0' })
    expect(result.success).toBe(false)
  })

  it('rejects non-UUID task IDs', () => {
    const result = moveTaskSchema.safeParse({
      after_task_id: 'not-a-uuid',
    })
    expect(result.success).toBe(false)
  })

  it('rejects invalid scheduled_date', () => {
    const result = moveTaskSchema.safeParse({
      scheduled_date: '2025-13-45',
    })
    expect(result.success).toBe(false)
  })
})

describe('Zod validation — listTasksQuerySchema', () => {
  it('accepts valid range', () => {
    const result = listTasksQuerySchema.safeParse({
      from: '2025-01-01',
      to: '2025-01-31',
    })
    expect(result.success).toBe(true)
  })

  it('accepts completed filter', () => {
    const result = listTasksQuerySchema.safeParse({
      from: '2025-01-01',
      to: '2025-01-31',
      completed: 'true',
    })
    expect(result.success).toBe(true)
  })

  it('rejects missing from', () => {
    const result = listTasksQuerySchema.safeParse({
      to: '2025-01-31',
    })
    expect(result.success).toBe(false)
  })

  it('rejects missing to', () => {
    const result = listTasksQuerySchema.safeParse({
      from: '2025-01-01',
    })
    expect(result.success).toBe(false)
  })

  it('rejects invalid completed value', () => {
    const result = listTasksQuerySchema.safeParse({
      from: '2025-01-01',
      to: '2025-01-31',
      completed: 'yes',
    })
    expect(result.success).toBe(false)
  })
})

describe('Zod validation — MCP tool input schemas', () => {
  const mcpCreateTask = z.object({
    title: z.string().min(1),
    scheduled_date: dateString,
    notes: z.string().optional(),
    recurrence_rule: recurrenceRule.optional(),
  })

  const mcpTaskId = z.object({
    task_id: z.string().uuid(),
  })

  it('accepts valid create_task input', () => {
    const result = mcpCreateTask.safeParse({
      title: 'Test',
      scheduled_date: '2025-01-15',
    })
    expect(result.success).toBe(true)
  })

  it('rejects invalid task_id UUID', () => {
    const result = mcpTaskId.safeParse({ task_id: 'not-a-uuid' })
    expect(result.success).toBe(false)
  })

  it('accepts valid task_id UUID', () => {
    const result = mcpTaskId.safeParse({
      task_id: '550e8400-e29b-41d4-a716-446655440000',
    })
    expect(result.success).toBe(true)
  })
})
