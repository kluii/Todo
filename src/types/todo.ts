/**
 * Shared domain contracts for Klui Todo.
 */

// ---------------------------------------------------------------------------
// User & Auth
// ---------------------------------------------------------------------------

/** Server-wide user role. */
export type UserRole = 'admin' | 'user'

/** Public user DTO — safe to expose to any authenticated client. */
export interface UserDTO {
  id: string
  name: string
  email: string
  role: UserRole
  /** Custom uploaded profile picture as a validated data URL, or null. */
  image: string | null
  createdAt: string
}

/** Result of resolving a request to its owning user (session or API key). */
export interface ResolvedUser {
  id: string
  name: string
  email: string
  role: UserRole
  image: string | null
}

// ---------------------------------------------------------------------------
// API Keys
// ---------------------------------------------------------------------------

export interface ApiKeySummary {
  id: string
  name: string | null
  start: string | null
  prefix: string | null
  enabled: boolean
  expiresAt: string | null
  createdAt: string
  lastRequest: string | null
}

export interface ApiKeyWithSecret extends ApiKeySummary {
  secret: string
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

/** Recurrence rule for a repeating task. */
export type RecurrenceRule = 'daily' | 'weekdays' | 'weekly' | 'monthly'

/** Delegation status for a task delegated to an external agent. */
export type DelegationStatus = 'queued' | 'running' | 'done' | 'failed'

/** Task DTO returned by all REST and MCP endpoints. */
export interface TaskDTO {
  id: string
  userId: string
  title: string
  notes: string
  completed: boolean
  completedAt: string | null
  /** ISO date string `YYYY-MM-DD`. */
  scheduledDate: string
  /** ASCII fractional rank for ordering within the day. */
  position: string
  recurrenceRule: RecurrenceRule | null
  createdViaMcp: boolean
  /** ID of the delegate agent this task was delegated to, if any. */
  delegateAgentId: string | null
  /** Display name of the delegate agent at delegation time. */
  delegateAgentName: string | null
  /** Current delegation status, or null when not delegated. */
  delegationStatus: DelegationStatus | null
  /** Instructions given to the delegate agent. */
  delegationInstructions: string | null
  /** Summary returned by the delegate agent on completion/failure. */
  delegationSummary: string | null
  /** ISO timestamp when the task was delegated. */
  delegatedAt: string | null
  /** ISO timestamp when the delegation reached a terminal state. */
  delegationCompletedAt: string | null
  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// Delegate agents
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

/** Public metadata for a registered delegate provider. */
export interface DelegateProviderDTO {
  id: string
  label: string
  description: string
}

/** Result of a test ping to a delegate agent's webhook. */
export interface DelegateTestResult {
  ok: boolean
  statusCode?: number
  latencyMs: number
  error?: string
}

/** Input for creating a delegate agent. */
export interface CreateDelegateAgentInput {
  provider: string
  name: string
  webhookUrl: string
  signingSecret: string
}

/** Input for updating a delegate agent. Empty signingSecret keeps the current one. */
export interface UpdateDelegateAgentInput {
  name?: string
  webhookUrl?: string
  signingSecret?: string
}

/** Result of delegating a task to an agent. */
export interface DelegateTaskResult {
  task: TaskDTO
  dispatchError?: string
}

// ---------------------------------------------------------------------------
// Public runtime config
// ---------------------------------------------------------------------------

export interface PublicConfigDTO {
  allowSignup: boolean
  hasUsers: boolean
  /** True when Klui Auth OIDC SSO is configured (all 3 env vars set). */
  kluiAuthEnabled: boolean
  /** Normalized Klui Auth issuer URL, or null when SSO is disabled. */
  kluiAuthIssuer: string | null
}

// ---------------------------------------------------------------------------
// SSE events
// ---------------------------------------------------------------------------

/** Shape of an event pushed to SSE subscribers. */
export interface TodoEvent {
  /** Event type discriminant, e.g. 'task.created', 'task.completed'. */
  type: string
  /** ISO timestamp of when the event occurred. */
  at: string
  /** Event-specific payload. */
  data?: Record<string, unknown>
}
