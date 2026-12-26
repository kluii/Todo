/**
 * Typed API client for Klui Todo REST endpoints.
 *
 * Thin wrappers around `fetch` with JSON encoding/decoding and credentials
 * included. Errors are thrown as `ApiError` with the HTTP status and
 * server-provided message.
 */

import type {
  ApiKeySummary,
  ApiKeyWithSecret,
  CreateDelegateAgentInput,
  DelegateAgentDTO,
  DelegateProviderDTO,
  DelegateTaskResult,
  DelegateTestResult,
  PublicConfigDTO,
  TaskDTO,
  TodoEvent,
  UpdateDelegateAgentInput,
  UserDTO,
} from '~/types/todo'

// ---------------------------------------------------------------------------
// Error type
// ---------------------------------------------------------------------------

/** Error thrown when an API call fails. */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

// ---------------------------------------------------------------------------
// Fetch wrapper
// ---------------------------------------------------------------------------

async function request<T>(
  path: string,
  options: {
    method?: string
    body?: unknown
  } = {},
): Promise<T> {
  const { method = 'GET', body } = options

  const init: RequestInit = {
    method,
    credentials: 'include',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }

  const res = await fetch(path, init)

  if (!res.ok) {
    let message = `Request failed with status ${res.status}`
    try {
      const data = (await res.json()) as { message?: string; error?: string }
      message = data.message ?? data.error ?? message
    } catch {
      // Non-JSON error body — keep default message.
    }
    throw new ApiError(res.status, message)
  }

  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

/** GET /api/config — public runtime configuration. */
export function getConfig(): Promise<PublicConfigDTO> {
  return request<PublicConfigDTO>('/api/config')
}

// ---------------------------------------------------------------------------
// Current user
// ---------------------------------------------------------------------------

/** GET /api/me — authenticated user profile. */
export async function getMe(): Promise<UserDTO> {
  const { user } = await request<{ user: UserDTO }>('/api/me')
  return user
}

/** PATCH /api/me — update profile fields (display name). */
export async function updateMe(patch: { name?: string }): Promise<UserDTO> {
  const { user } = await request<{ user: UserDTO }>('/api/me', {
    method: 'PATCH',
    body: patch,
  })
  return user
}

/** POST /api/me/avatar — upload a custom profile picture (data URL). */
export async function uploadAvatar(dataUrl: string): Promise<UserDTO> {
  const { user } = await request<{ user: UserDTO }>('/api/me/avatar', {
    method: 'POST',
    body: { dataUrl },
  })
  return user
}

/** DELETE /api/me/avatar — remove custom PFP, revert to generated avatar. */
export async function removeAvatar(): Promise<UserDTO> {
  const { user } = await request<{ user: UserDTO }>('/api/me/avatar', {
    method: 'DELETE',
  })
  return user
}

// ---------------------------------------------------------------------------
// API Keys
// ---------------------------------------------------------------------------

/** GET /api/keys — list the current user's API keys. */
export async function listApiKeys(): Promise<ApiKeySummary[]> {
  const { keys } = await request<{ keys: ApiKeySummary[] }>('/api/keys')
  return keys
}

/** POST /api/keys — create a named API key. Returns the plaintext key once. */
export async function createApiKey(
  name: string,
): Promise<ApiKeyWithSecret> {
  const { key } = await request<{ key: ApiKeyWithSecret }>('/api/keys', {
    method: 'POST',
    body: { name },
  })
  return key
}

/** DELETE /api/keys/:keyId — revoke an API key. */
export async function revokeApiKey(keyId: string): Promise<void> {
  await request<{ ok: true }>(`/api/keys/${encodeURIComponent(keyId)}`, {
    method: 'DELETE',
  })
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

/** GET /api/v1/tasks?from=&to= — list tasks in a date range. */
export async function listTasks(
  from: string,
  to: string,
): Promise<TaskDTO[]> {
  const params = new URLSearchParams({ from, to })
  const { tasks } = await request<{ tasks: TaskDTO[] }>(
    `/api/v1/tasks?${params.toString()}`,
  )
  return tasks
}

/** POST /api/v1/tasks — create a task. */
export async function createTask(input: {
  title: string
  scheduled_date: string
  notes?: string
  recurrence_rule?: 'daily' | 'weekdays' | 'weekly' | 'monthly' | null
}): Promise<TaskDTO> {
  const { task } = await request<{ task: TaskDTO }>('/api/v1/tasks', {
    method: 'POST',
    body: input,
  })
  return task
}

/** PATCH /api/v1/tasks/:id — update title, notes, recurrence, or completion. */
export async function updateTask(
  taskId: string,
  patch: {
    title?: string
    notes?: string
    recurrence_rule?: 'daily' | 'weekdays' | 'weekly' | 'monthly' | null
    completed?: boolean
  },
): Promise<TaskDTO> {
  const { task } = await request<{ task: TaskDTO }>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}`,
    { method: 'PATCH', body: patch },
  )
  return task
}

/** DELETE /api/v1/tasks/:id — delete a task. */
export async function deleteTask(taskId: string): Promise<void> {
  await request<{ ok: true }>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}`,
    { method: 'DELETE' },
  )
}

/** PATCH /api/v1/tasks/:id/move — move a task to a new date and/or position. */
export async function moveTask(
  taskId: string,
  input: {
    scheduled_date?: string
    position?: string
    after_task_id?: string
    before_task_id?: string
  },
): Promise<TaskDTO> {
  const { task } = await request<{ task: TaskDTO }>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/move`,
    { method: 'PATCH', body: input },
  )
  return task
}

// ---------------------------------------------------------------------------
// Delegate agents
// ---------------------------------------------------------------------------

/** GET /api/v1/delegate/providers — list available delegate providers. */
export async function listDelegateProviders(): Promise<DelegateProviderDTO[]> {
  const { providers } = await request<{ providers: DelegateProviderDTO[] }>(
    '/api/v1/delegate/providers',
  )
  return providers
}

/** GET /api/v1/delegate/agents — list the current user's delegate agents. */
export async function listDelegateAgents(): Promise<DelegateAgentDTO[]> {
  const { agents } = await request<{ agents: DelegateAgentDTO[] }>(
    '/api/v1/delegate/agents',
  )
  return agents
}

/** POST /api/v1/delegate/agents — create a delegate agent. */
export async function createDelegateAgent(
  input: CreateDelegateAgentInput,
): Promise<DelegateAgentDTO> {
  const { agent } = await request<{ agent: DelegateAgentDTO }>(
    '/api/v1/delegate/agents',
    { method: 'POST', body: input },
  )
  return agent
}

/** PATCH /api/v1/delegate/agents/:id — update a delegate agent. */
export async function updateDelegateAgent(
  agentId: string,
  input: UpdateDelegateAgentInput,
): Promise<DelegateAgentDTO> {
  const { agent } = await request<{ agent: DelegateAgentDTO }>(
    `/api/v1/delegate/agents/${encodeURIComponent(agentId)}`,
    { method: 'PATCH', body: input },
  )
  return agent
}

/** DELETE /api/v1/delegate/agents/:id — delete a delegate agent. */
export async function deleteDelegateAgent(agentId: string): Promise<void> {
  await request<{ ok: true }>(
    `/api/v1/delegate/agents/${encodeURIComponent(agentId)}`,
    { method: 'DELETE' },
  )
}

/** POST /api/v1/delegate/agents/:id/test — send a test ping to an agent. */
export async function testDelegateAgent(
  agentId: string,
): Promise<DelegateTestResult> {
  return request<DelegateTestResult>(
    `/api/v1/delegate/agents/${encodeURIComponent(agentId)}/test`,
    { method: 'POST' },
  )
}

/** POST /api/v1/tasks/:id/delegate — delegate a task to an agent. */
export async function delegateTask(
  taskId: string,
  input: { agentId: string; instructions?: string },
): Promise<DelegateTaskResult> {
  return request<DelegateTaskResult>(
    `/api/v1/tasks/${encodeURIComponent(taskId)}/delegate`,
    { method: 'POST', body: input },
  )
}

// ---------------------------------------------------------------------------
// SSE Events
// ---------------------------------------------------------------------------

/**
 * Subscribe to user events via SSE at `/api/v1/events`.
 *
 * @param onEvent - Callback invoked for each parsed TodoEvent.
 * @param onStatusChange - Callback for connection status changes.
 * @returns Cleanup function that closes the EventSource.
 */
export function subscribeTodoEvents(
  onEvent: (event: TodoEvent) => void,
  onStatusChange?: (connected: boolean) => void,
): () => void {
  const es = new EventSource('/api/v1/events', { withCredentials: true })

  es.onopen = () => onStatusChange?.(true)
  es.onerror = () => onStatusChange?.(false)

  es.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as TodoEvent
      onEvent(parsed)
    } catch {
      // Ignore malformed events.
    }
  }

  return () => {
    es.close()
    onStatusChange?.(false)
  }
}
