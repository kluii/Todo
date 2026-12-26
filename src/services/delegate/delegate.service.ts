import { eq, and, or, isNull, ne } from 'drizzle-orm'
import { db } from '~/db'
import { delegateAgents, tasks } from '~/db/schema'
import { publishUserEvent } from '~/services/events.service'
import { completeTask, toTaskDTO } from '~/services/tasks.service'
import {
  badRequest,
  conflict,
  forbidden,
  notFound,
  unauthorized,
} from '~/services/errors'
import type { TaskDTO } from '~/types/todo'
import {
  decryptConfig,
  encryptConfig,
  generateCallbackToken,
  hashCallbackToken,
  verifyCallbackToken,
} from './crypto'
import { getDelegateProvider } from './providers'
import type { ProviderConfig, ProviderConfigInput } from './providers/types'

/**
 * Delegate service — manages delegate agents and task delegation.
 *
 * Agents store an AES-256-GCM encrypted config blob. Plaintext secrets
 * never leave the server. Callbacks from agents are authenticated via
 * a per-delegation bearer token (stored as SHA-256 hash).
 */

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** Safe DTO for a delegate agent — never includes the signing secret. */
export interface DelegateAgentDTO {
  id: string
  provider: string
  name: string
  webhookUrl: string
  webhookHost: string
  hasSecret: boolean
  createdAt: string
  updatedAt: string
}

export interface CreateAgentInput {
  provider: string
  name: string
  webhookUrl: string
  signingSecret: string
}

export interface UpdateAgentInput {
  name?: string
  webhookUrl?: string
  signingSecret?: string
}

export interface DelegateTaskResult {
  task: TaskDTO
  dispatchError?: string
}

export interface CallbackPayload {
  status: 'running' | 'done' | 'failed'
  summary?: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Convert a delegate_agents row + decrypted config to a safe DTO. */
function toAgentDTO(
  row: typeof delegateAgents.$inferSelect,
  config: ProviderConfig,
): DelegateAgentDTO {
  const provider = getDelegateProvider(row.provider)
  const masked = provider?.maskConfig(config) ?? {}
  return {
    id: row.id,
    provider: row.provider,
    name: row.name,
    webhookUrl: config.webhookUrl,
    webhookHost: (masked.webhookHost as string) ?? config.webhookUrl,
    hasSecret: true,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** Fetch an agent row scoped to the owner. Throws 404 when not found. */
async function getOwnedAgent(
  userId: string,
  agentId: string,
): Promise<typeof delegateAgents.$inferSelect> {
  const rows = await db
    .select()
    .from(delegateAgents)
    .where(
      and(eq(delegateAgents.id, agentId), eq(delegateAgents.userId, userId)),
    )
    .limit(1)
  const row = rows[0]
  if (!row) throw notFound('Delegate agent not found')
  return row
}

/** Fetch a task row scoped to the owner. Throws 404 when not found. */
async function getOwnedTaskRow(
  userId: string,
  taskId: string,
): Promise<typeof tasks.$inferSelect> {
  const rows = await db
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId)))
    .limit(1)
  const row = rows[0]
  if (!row) throw notFound('Task not found')
  return row
}

/** Decrypt an agent's config. Throws on failure. */
function decryptAgentConfig(row: typeof delegateAgents.$inferSelect): ProviderConfig {
  const decrypted = decryptConfig(row.configEncrypted)
  return JSON.parse(decrypted) as ProviderConfig
}

// ---------------------------------------------------------------------------
// Agent CRUD
// ---------------------------------------------------------------------------

/** List all delegate agents for a user (safe DTOs, no secrets). */
export async function listAgents(userId: string): Promise<DelegateAgentDTO[]> {
  const rows = await db
    .select()
    .from(delegateAgents)
    .where(eq(delegateAgents.userId, userId))
    .orderBy(delegateAgents.createdAt)

  return rows.map((row) => {
    const config = decryptAgentConfig(row)
    return toAgentDTO(row, config)
  })
}

/** Create a new delegate agent. Validates provider, config, and URL. */
export async function createAgent(
  userId: string,
  input: CreateAgentInput,
): Promise<DelegateAgentDTO> {
  const provider = getDelegateProvider(input.provider)
  if (!provider) {
    throw badRequest(`Unknown provider: ${input.provider}`)
  }

  const name = input.name?.trim()
  if (!name) throw badRequest('Name is required')
  if (name.length > 100) throw badRequest('Name must be 100 characters or fewer')

  const configInput: ProviderConfigInput = {
    webhookUrl: input.webhookUrl,
    signingSecret: input.signingSecret,
  }
  const validation = provider.validateConfig(configInput)
  if (!validation.ok) {
    throw badRequest(validation.error ?? 'Invalid provider configuration')
  }

  const config: ProviderConfig = {
    webhookUrl: input.webhookUrl,
    signingSecret: input.signingSecret,
  }
  const configEncrypted = encryptConfig(JSON.stringify(config))
  const now = new Date()

  const rows = await db
    .insert(delegateAgents)
    .values({
      userId,
      provider: input.provider,
      name,
      configEncrypted,
      createdAt: now,
      updatedAt: now,
    })
    .returning()

  return toAgentDTO(rows[0], config)
}

/**
 * Update a delegate agent. Supports name, webhookUrl, and signingSecret.
 * When signingSecret is omitted or empty, the existing secret is preserved.
 */
export async function updateAgent(
  userId: string,
  agentId: string,
  input: UpdateAgentInput,
): Promise<DelegateAgentDTO> {
  const existing = await getOwnedAgent(userId, agentId)
  const provider = getDelegateProvider(existing.provider)
  if (!provider) {
    throw badRequest(`Unknown provider: ${existing.provider}`)
  }

  const currentConfig = decryptAgentConfig(existing)

  const updates: Partial<typeof delegateAgents.$inferInsert> = {
    updatedAt: new Date(),
  }

  if (input.name !== undefined) {
    const name = input.name.trim()
    if (!name) throw badRequest('Name cannot be empty')
    if (name.length > 100)
      throw badRequest('Name must be 100 characters or fewer')
    updates.name = name
  }

  let newConfig = { ...currentConfig }

  if (input.webhookUrl !== undefined) {
    newConfig.webhookUrl = input.webhookUrl
  }
  if (input.signingSecret !== undefined && input.signingSecret !== '') {
    newConfig.signingSecret = input.signingSecret
  }

  // Re-validate the merged config
  const validation = provider.validateConfig(newConfig)
  if (!validation.ok) {
    throw badRequest(validation.error ?? 'Invalid provider configuration')
  }

  // Only re-encrypt if something changed
  if (
    newConfig.webhookUrl !== currentConfig.webhookUrl ||
    newConfig.signingSecret !== currentConfig.signingSecret
  ) {
    updates.configEncrypted = encryptConfig(JSON.stringify(newConfig))
  }

  const rows = await db
    .update(delegateAgents)
    .set(updates)
    .where(
      and(eq(delegateAgents.id, agentId), eq(delegateAgents.userId, userId)),
    )
    .returning()

  return toAgentDTO(rows[0], newConfig)
}

/** Delete a delegate agent. Strict ownership check. */
export async function deleteAgent(
  userId: string,
  agentId: string,
): Promise<void> {
  await getOwnedAgent(userId, agentId)
  await db
    .delete(delegateAgents)
    .where(
      and(eq(delegateAgents.id, agentId), eq(delegateAgents.userId, userId)),
    )
}

/** Send a test ping to an agent's webhook. Returns latency and status. */
export async function testAgent(
  userId: string,
  agentId: string,
): Promise<{ ok: boolean; statusCode?: number; latencyMs: number; error?: string }> {
  const agent = await getOwnedAgent(userId, agentId)
  const provider = getDelegateProvider(agent.provider)
  if (!provider) {
    throw badRequest(`Unknown provider: ${agent.provider}`)
  }
  const config = decryptAgentConfig(agent)
  return provider.sendTestPing(config, agent.name)
}

// ---------------------------------------------------------------------------
// Task delegation
// ---------------------------------------------------------------------------

/**
 * Delegate a task to an agent.
 *
 * Enforces one-delegation-per-task: rejects with 409 when status is
 * queued/running/done. Retry is allowed only from 'failed'.
 *
 * On dispatch failure, marks the delegation as 'failed' with the error
 * message and clears the callback token.
 */
export async function delegateTask(
  userId: string,
  taskId: string,
  agentId: string,
  instructions: string | null,
  baseUrl: string,
): Promise<DelegateTaskResult> {
  // Confirm task exists and is owned (404 check before conditional update)
  const task = await getOwnedTaskRow(userId, taskId)
  const agent = await getOwnedAgent(userId, agentId)

  const provider = getDelegateProvider(agent.provider)
  if (!provider) {
    throw badRequest(`Unknown provider: ${agent.provider}`)
  }

  const config = decryptAgentConfig(agent)
  const callbackToken = generateCallbackToken()
  const tokenHash = hashCallbackToken(callbackToken)
  const now = new Date()

  // Atomic conditional UPDATE: only succeed if the task is not already
  // delegated (status is NULL or 'failed'). A concurrent delegation that
  // already set queued/running/done matches zero rows.
  const claimed = await db
    .update(tasks)
    .set({
      delegateAgentId: agent.id,
      delegateAgentName: agent.name,
      delegationStatus: 'queued',
      delegationInstructions: instructions,
      delegationSummary: null,
      delegationTokenHash: tokenHash,
      delegatedAt: now,
      delegationCompletedAt: null,
      updatedAt: now,
    })
    .where(
      and(
        eq(tasks.id, taskId),
        eq(tasks.userId, userId),
        or(
          isNull(tasks.delegationStatus),
          eq(tasks.delegationStatus, 'failed'),
        ),
      ),
    )
    .returning()

  if (claimed.length === 0) {
    // Lost the race — re-read to report the current status.
    const current = await getOwnedTaskRow(userId, taskId)
    const status = current.delegationStatus
    throw conflict(
      `Task is already delegated (status: ${status}). Only failed delegations can be retried.`,
    )
  }

  // Build callback URL
  const callbackUrl = `${baseUrl}/api/v1/tasks/${taskId}/delegate/callback`

  // Dispatch webhook
  const dispatchResult = await provider.sendDelegation(config, {
    task: {
      id: task.id,
      title: task.title,
      notes: task.notes,
      scheduledDate: task.scheduledDate,
      recurrenceRule: task.recurrenceRule,
    },
    delegation: {
      agentName: agent.name,
      instructions,
      delegatedAt: now.toISOString(),
    },
    callback: {
      url: callbackUrl,
      token: callbackToken,
    },
  })

  if (!dispatchResult.ok) {
    // Mark as failed, clear token. Guard on the token hash we just set so
    // a late failure cannot clobber a newer delegation state.
    const failTime = new Date()
    await db
      .update(tasks)
      .set({
        delegationStatus: 'failed',
        delegationSummary: dispatchResult.error ?? 'Dispatch failed',
        delegationTokenHash: null,
        delegationCompletedAt: failTime,
        updatedAt: failTime,
      })
      .where(
        and(
          eq(tasks.id, taskId),
          eq(tasks.userId, userId),
          eq(tasks.delegationTokenHash, tokenHash),
        ),
      )

    await publishUserEvent(userId, {
      type: 'task.updated',
      at: failTime.toISOString(),
      data: { taskId, scheduledDate: task.scheduledDate },
    })

    const updated = await getOwnedTaskRow(userId, taskId)
    return {
      task: toTaskDTO(updated),
      dispatchError: dispatchResult.error,
    }
  }

  await publishUserEvent(userId, {
    type: 'task.updated',
    at: now.toISOString(),
    data: { taskId, scheduledDate: task.scheduledDate },
  })

  const updated = await getOwnedTaskRow(userId, taskId)
  return { task: toTaskDTO(updated) }
}

// ---------------------------------------------------------------------------
// Delegation callback
// ---------------------------------------------------------------------------

/**
 * Handle a delegation status callback from an agent.
 *
 * Authenticated solely via `Authorization: Bearer <callback_token>`.
 * The token is verified against the stored SHA-256 hash using
 * constant-time comparison. Token is cleared on terminal states.
 */
export async function handleDelegationCallback(
  taskId: string,
  bearerToken: string,
  payload: CallbackPayload,
): Promise<TaskDTO> {
  // Validate payload
  if (
    payload.status !== 'running' &&
    payload.status !== 'done' &&
    payload.status !== 'failed'
  ) {
    throw badRequest("status must be 'running', 'done', or 'failed'")
  }
  if (payload.summary !== undefined && payload.summary.length > 10_000) {
    throw badRequest('summary must be 10000 characters or fewer')
  }

  // Load task (no user scope — auth is via callback token)
  const rows = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1)
  const task = rows[0]
  if (!task) throw notFound('Task not found')

  // Verify callback token
  if (!task.delegationTokenHash) {
    throw unauthorized('Invalid or revoked callback token')
  }
  if (!verifyCallbackToken(bearerToken, task.delegationTokenHash)) {
    throw unauthorized('Invalid or revoked callback token')
  }

  const expectedHash = task.delegationTokenHash

  // Reject transitions after terminal 'done'
  if (task.delegationStatus === 'done') {
    throw conflict('Delegation is already in a terminal state')
  }

  const now = new Date()

  // Guard every transition with a conditional UPDATE matching the token
  // hash we verified and a non-terminal status. A concurrent callback or
  // re-delegation that already changed the row matches zero rows.
  const guard = and(
    eq(tasks.id, taskId),
    eq(tasks.delegationTokenHash, expectedHash),
    ne(tasks.delegationStatus, 'done'),
  )

  if (payload.status === 'running') {
    const updated = await db
      .update(tasks)
      .set({
        delegationStatus: 'running',
        delegationSummary: payload.summary ?? task.delegationSummary,
        updatedAt: now,
      })
      .where(guard)
      .returning()

    if (updated.length === 0) {
      throw conflict('Delegation state changed concurrently')
    }

    await publishUserEvent(task.userId, {
      type: 'task.updated',
      at: now.toISOString(),
      data: { taskId, scheduledDate: task.scheduledDate },
    })

    return toTaskDTO(updated[0])
  }

  if (payload.status === 'failed') {
    const updated = await db
      .update(tasks)
      .set({
        delegationStatus: 'failed',
        delegationSummary: payload.summary ?? null,
        delegationCompletedAt: now,
        delegationTokenHash: null,
        updatedAt: now,
      })
      .where(guard)
      .returning()

    if (updated.length === 0) {
      throw conflict('Delegation state changed concurrently')
    }

    await publishUserEvent(task.userId, {
      type: 'task.updated',
      at: now.toISOString(),
      data: { taskId, scheduledDate: task.scheduledDate },
    })

    return toTaskDTO(updated[0])
  }

  // status === 'done'
  const updated = await db
    .update(tasks)
    .set({
      delegationStatus: 'done',
      delegationSummary: payload.summary ?? null,
      delegationCompletedAt: now,
      delegationTokenHash: null,
      updatedAt: now,
    })
    .where(guard)
    .returning()

  if (updated.length === 0) {
    throw conflict('Delegation state changed concurrently')
  }

  // Auto-complete the task. completeTask publishes task.completed (and
  // task.created for a spawned recurrence), so no extra SSE here.
  await completeTask(taskId, task.userId, true)

  const finalRows = await db
    .select()
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1)
  return toTaskDTO(finalRows[0])
}
