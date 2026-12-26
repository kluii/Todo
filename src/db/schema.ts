import {
  boolean,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core'
import { sql } from 'drizzle-orm'


/* -------------------------------------------------------------------------- */
/*  Better Auth core tables                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Application user account.
 *
 * Extends Better Auth's default `user` model with:
 * - `role` — server-wide role (`admin` | `user`). The very first registered
 *   user is promoted to `admin` automatically (see `src/lib/auth.ts`).
 * - `image` — optional custom profile picture as a validated data URL
 *   (PNG/JPEG/WebP, <= 512 KB). When null, a generated minidenticon
 *   avatar is used.
 */
export const user = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  role: text('role', { enum: ['admin', 'user'] })
    .notNull()
    .default('user'),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/**
 * Better Auth session table. Each row is an active login session tied to a
 * user via `userId`. Sessions expire at `expiresAt`.
 */
export const session = pgTable(
  'session',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    token: text('token').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('session_user_id_idx').on(t.userId)],
)

/**
 * Better Auth account table. Stores OAuth provider links and credential
 * (email/password) accounts. Password hashes live here when `providerId` is
 * `credential`.
 */
export const account = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    providerId: text('provider_id').notNull(),
    accountId: text('account_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp('refresh_token_expires_at', {
      withTimezone: true,
    }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('account_user_id_idx').on(t.userId)],
)

/**
 * Better Auth verification table. Holds email-verification and
 * password-reset tokens keyed by `identifier`.
 */
export const verification = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
})

/**
 * API keys created by users via the Better Auth API key plugin
 * (`@better-auth/api-key`). Each key belongs to a user (`referenceId`) and
 * stores only the hashed key value — the plaintext is shown once at creation.
 */
export const apikey = pgTable(
  'apikey',
  {
    id: text('id').primaryKey(),
    configId: text('config_id').notNull(),
    referenceId: text('reference_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name'),
    start: text('start'),
    prefix: text('prefix'),
    key: text('key').notNull(),
    refillInterval: integer('refill_interval'),
    refillAmount: integer('refill_amount'),
    lastRefillAt: timestamp('last_refill_at', { withTimezone: true }),
    enabled: boolean('enabled').notNull().default(true),
    rateLimitEnabled: boolean('rate_limit_enabled').notNull().default(true),
    rateLimitTimeWindow: integer('rate_limit_time_window'),
    rateLimitMax: integer('rate_limit_max'),
    requestCount: integer('request_count').notNull().default(0),
    remaining: integer('remaining'),
    lastRequest: timestamp('last_request', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    permissions: text('permissions'),
    metadata: text('metadata'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('apikey_reference_id_idx').on(t.referenceId),
    index('apikey_key_idx').on(t.key),
  ],
)

/* -------------------------------------------------------------------------- */
/*  Delegate domain tables                                                     */
/* -------------------------------------------------------------------------- */

/**
 * A registered delegate agent. Stores the provider type and an AES-256-GCM
 * encrypted JSON config blob (e.g. `{ webhookUrl, signingSecret }` for
 * OpenBot). The plaintext config never leaves the server — only masked
 * DTOs are returned to clients.
 */
export const delegateAgents = pgTable(
  'delegate_agents',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    name: text('name').notNull(),
    configEncrypted: text('config_encrypted').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index('delegate_agents_user_id_idx').on(t.userId)],
)

/* -------------------------------------------------------------------------- */
/*  Todo domain tables                                                         */
/* -------------------------------------------------------------------------- */

/**
 * A personal todo task. Every task belongs to exactly one user and one
 * scheduled date (no backlog / undated tasks). `position` uses ASCII
 * fractional ranking (see `src/services/lexorank.ts`) so tasks can be
 * reordered within a day without rewriting every row.
 *
 * `recurrenceRule` when set causes `completeTask` to spawn the next
 * occurrence on the following valid date (daily / weekdays / weekly /
 * monthly with month-end clamping).
 */
export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`gen_random_uuid()`),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    notes: text('notes').notNull().default(''),
    completed: boolean('completed').notNull().default(false),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    scheduledDate: date('scheduled_date').notNull(),
    position: text('position').notNull(),
    recurrenceRule: text('recurrence_rule', {
      enum: ['daily', 'weekdays', 'weekly', 'monthly'],
    }),
    createdViaMcp: boolean('created_via_mcp').notNull().default(false),
    delegateAgentId: uuid('delegate_agent_id').references(
      () => delegateAgents.id,
      { onDelete: 'set null' },
    ),
    delegateAgentName: text('delegate_agent_name'),
    delegationStatus: text('delegation_status', {
      enum: ['queued', 'running', 'done', 'failed'],
    }),
    delegationInstructions: text('delegation_instructions'),
    delegationSummary: text('delegation_summary'),
    delegationTokenHash: text('delegation_token_hash'),
    delegatedAt: timestamp('delegated_at', { withTimezone: true }),
    delegationCompletedAt: timestamp('delegation_completed_at', {
      withTimezone: true,
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index('tasks_user_date_position_idx').on(
      t.userId,
      t.scheduledDate,
      t.position,
    ),
    index('tasks_user_id_idx').on(t.userId),
  ],
)

/* -------------------------------------------------------------------------- */
/*  Exported schema aggregate (for Better Auth Drizzle adapter)                */
/* -------------------------------------------------------------------------- */

export const schema = {
  user,
  session,
  account,
  verification,
  apikey,
  tasks,
  delegateAgents,
}
