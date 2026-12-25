import { betterAuth, APIError } from 'better-auth'
import { createAuthMiddleware } from 'better-auth/api'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { genericOAuth } from 'better-auth/plugins'
import { apiKey } from '@better-auth/api-key'
import { sql as drizzleSql } from 'drizzle-orm'
import postgres from 'postgres'
import { db } from '~/db'
import * as schema from '~/db/schema'
import { assertPassword } from '~/lib/password'
import { validateAvatarDataUrl } from '~/lib/avatar-upload'
import {
  getKluiAuthConfig,
  buildDiscoveryUrl,
  mapKluiAuthProfile,
  isKluiAuthAvatarUrl,
} from '~/lib/klui-auth'

/**
 * Runtime feature flags read from the environment.
 */

/** When 'false', new signups are rejected once at least one user exists. */
const ALLOW_SIGNUP = process.env.ALLOW_SIGNUP ?? 'true'

/** Base URL of the deployment, used by Better Auth for callbacks. */
const BETTER_AUTH_URL =
  process.env.BETTER_AUTH_URL ?? 'http://localhost:3003'

/** Database URL — used for the dedicated advisory-lock connection. */
const DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgres://postgres:postgres@localhost:5432/klui_todo'

/**
 * Secret used to sign session tokens.
 *
 * In production this MUST be a strong random value (32+ chars). The server
 * refuses to start with a missing, short, or placeholder secret when
 * `NODE_ENV === 'production'` — fail closed rather than sign tokens with a
 * known key. A safe dev fallback is used outside production.
 */
const DEV_SECRET = 'dev-only-secret-change-me-in-production'
const BETTER_AUTH_SECRET = process.env.BETTER_AUTH_SECRET ?? DEV_SECRET

if (process.env.NODE_ENV === 'production') {
  const secret = process.env.BETTER_AUTH_SECRET
  const PLACEHOLDER_PATTERNS = [
    'change-me',
    'changeme',
    'dev-only',
    'placeholder',
    'your-secret',
    'supersecret',
  ]
  const isPlaceholder =
    !secret ||
    PLACEHOLDER_PATTERNS.some((p) => secret.toLowerCase().includes(p))
  if (!secret || secret.length < 32 || isPlaceholder) {
    throw new Error(
      'FATAL: BETTER_AUTH_SECRET must be set to a strong random value ' +
        '(at least 32 characters, not a placeholder) when NODE_ENV=production. ' +
        'Generate one with: openssl rand -base64 32',
    )
  }
}

/**
 * Count the number of rows in the `user` table.
 * Used to determine first-user-admin and signup eligibility.
 */
async function countUsers(): Promise<number> {
  const result = await db.execute<{ count: number }>(
    drizzleSql`SELECT count(*)::int AS count FROM "user"`,
  )
  const row = Array.isArray(result)
    ? result[0]
    : (result as unknown as { rows: { count: number }[] }).rows?.[0]
  return Number(row?.count ?? 0)
}

// ---------------------------------------------------------------------------
// Signup serialization via PostgreSQL advisory lock
// ---------------------------------------------------------------------------

/**
 * Arbitrary advisory lock ID for serializing user creation.
 * Prevents concurrent signups on an empty DB from both seeing count=0 and
 * both being promoted to admin, or both bypassing ALLOW_SIGNUP=false.
 */
const SIGNUP_ADVISORY_LOCK_ID = 0x4b6c7549 // "KluI"

/**
 * Dedicated single-connection postgres client for the signup advisory lock.
 * Session-level advisory locks (`pg_advisory_lock`) are held per-connection,
 * so the lock and unlock MUST go through the same connection. A dedicated
 * `max: 1` client guarantees this.
 */
let signupLockClient: postgres.Sql | null = null
function getSignupLockClient(): postgres.Sql {
  if (!signupLockClient) {
    signupLockClient = postgres(DATABASE_URL, { max: 1 })
  }
  return signupLockClient
}

// ---------------------------------------------------------------------------
// In-process mutex + PG advisory lock
//
// The PG advisory lock alone is insufficient inside one Node process: all
// signups share the same `max: 1` connection, so a second signup calling
// `pg_advisory_lock` would queue on the same connection and a defensive
// `pg_advisory_unlock` would release the first signup's held lock. The
// in-process mutex serializes signups within this process; the PG advisory
// lock serializes across processes.
// ---------------------------------------------------------------------------

let signupMutexTail: Promise<void> = Promise.resolve()

/**
 * Run `fn` while holding the signup serialization lock.
 *
 * Acquires the in-process mutex, then the PG session advisory lock on the
 * dedicated connection, runs `fn`, and releases both in a `finally` block:
 * - the PG advisory lock is unlocked ONLY if it was actually acquired, and
 *   unlock errors are swallowed so cleanup never masks the original error;
 * - the in-process mutex is ALWAYS released, so a failing `fn` (duplicate
 *   email, weak password, `ALLOW_SIGNUP=false`) can never deadlock the queue.
 */
async function withSignupLock<T>(fn: () => Promise<T>): Promise<T> {
  // In-process mutex: chain onto the tail and wait for our turn.
  let releaseMutex!: () => void
  const myTurn = new Promise<void>((r) => {
    releaseMutex = r
  })
  const prev = signupMutexTail
  signupMutexTail = signupMutexTail.then(() => myTurn)
  await prev

  const client = getSignupLockClient()
  let pgLockHeld = false
  try {
    await client`SELECT pg_advisory_lock(${SIGNUP_ADVISORY_LOCK_ID})`
    pgLockHeld = true
    return await fn()
  } finally {
    if (pgLockHeld) {
      await client`SELECT pg_advisory_unlock(${SIGNUP_ADVISORY_LOCK_ID})`.catch(
        () => {},
      )
    }
    releaseMutex()
  }
}

/**
 * Check whether a request pathname targets the email signup endpoint.
 * Trailing slashes are normalized first so `/api/auth/sign-up/email/`
 * cannot bypass the signup serialization lock.
 */
export function isEmailSignupPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '').endsWith('/sign-up/email')
}

// ---------------------------------------------------------------------------
// Password policy middleware
// ---------------------------------------------------------------------------

/**
 * Endpoints that accept a new password, mapped to the body field name.
 * Better Auth does NOT pass `password` through `databaseHooks.user.create.before`,
 * so the policy is enforced here at the HTTP layer instead.
 */
const PASSWORD_ENDPOINTS: Record<string, string> = {
  '/sign-up/email': 'password',
  '/change-password': 'newPassword',
  '/reset-password': 'newPassword',
}

/**
 * Better Auth `hooks.before` middleware enforcing the server-side password
 * policy on every endpoint that sets a password. Returns HTTP 400 with the
 * failed rules when the password is weak.
 */
const passwordPolicyMiddleware = createAuthMiddleware(async (ctx) => {
  const field = ctx.path ? PASSWORD_ENDPOINTS[ctx.path] : undefined
  if (!field) return

  const body = ctx.body as Record<string, unknown> | undefined
  const password = body?.[field]
  if (typeof password !== 'string' || password.length === 0) return

  try {
    assertPassword(password)
  } catch (err) {
    throw new APIError('BAD_REQUEST', {
      message: err instanceof Error ? err.message : 'Weak password',
    })
  }
})

/**
 * Klui Auth OIDC SSO configuration, resolved once at module load.
 * When all three env vars are set, the genericOAuth plugin is registered
 * and email/password auth remains enabled for local API key compatibility.
 */
const kluiAuth = getKluiAuthConfig(process.env)

/**
 * Better Auth server instance.
 *
 * Configures:
 * - Email + password authentication (signup collects name, email, password)
 * - Drizzle adapter backed by PostgreSQL
 * - API key plugin for programmatic access
 * - Optional Klui Auth OIDC SSO via genericOAuth (when env vars are set)
 * - TanStack Start cookie integration (must be the last plugin)
 * - First-user-admin promotion via `databaseHooks.user.create.before`
 * - `ALLOW_SIGNUP` enforcement in the same hook
 * - Signup serialization via `withSignupLock` (in-process mutex + PG
 *   advisory lock), applied at the HTTP layer in src/routes/api/auth/$.ts
 * - Server-side password policy via `hooks.before` middleware
 * - Custom PFP magic-byte validation in `databaseHooks.user.create.before`
 *   and `user.update.before`
 */
export const auth = betterAuth({
  appName: 'Klui Todo',
  baseURL: BETTER_AUTH_URL,
  secret: BETTER_AUTH_SECRET,

  advanced: {
    /**
     * Unique cookie prefix so Todo's session cookie never collides with
     * Klui Auth or Klui Board cookies when multiple Klui apps are tested
     * on the same LAN IP across different ports.
     */
    cookiePrefix: 'klui-todo',
  },

  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: schema.user,
      session: schema.session,
      account: schema.account,
      verification: schema.verification,
      apikey: schema.apikey,
    },
  }),

  emailAndPassword: {
    /**
     * Disabled at the API level when Klui Auth SSO is enabled — prevents
     * local email signup/signin bypass. When SSO is not configured, email
     * + password auth remains fully enabled.
     */
    enabled: !kluiAuth.enabled,
    /** Signup collects display name, email, and password. */
    requireEmailVerification: false,
    minPasswordLength: 10,
    maxPasswordLength: 128,
  },

  user: {
    additionalFields: {
      role: {
        type: 'string',
        required: true,
        defaultValue: 'user',
        input: false,
      },
    },
  },

  hooks: {
    before: passwordPolicyMiddleware,
  },

  databaseHooks: {
    user: {
      create: {
        /**
         * Before a user row is inserted:
         * 1. Reject signups when `ALLOW_SIGNUP=false` and users already exist.
         * 2. Promote the very first user to `admin`; everyone else is `user`.
         * 3. Strip any invalid `image` (bad data URL, SVG, oversized payload)
         *    so signup cannot bypass PFP validation.
         *
         * Concurrent signups are serialized by `withSignupLock` at the HTTP
         * layer (see src/routes/api/auth/$.ts), which holds the lock across
         * the whole handler — this hook, the INSERT, and everything between.
         */
        before: async (user) => {
          const existing = await countUsers()

          // When Klui Auth SSO is enabled, the identity provider controls
          // who can sign up — ALLOW_SIGNUP only gates local email signups.
          if (!kluiAuth.enabled && ALLOW_SIGNUP === 'false' && existing > 0) {
            throw new APIError('FORBIDDEN', {
              message:
                'Signups are disabled on this instance. Contact an administrator.',
            })
          }

          const data = {
            ...user,
            role: existing === 0 ? 'admin' : 'user',
          }

          // Signup cannot bypass PFP validation: an invalid `image` (bad
          // data URL, SVG, oversized payload) is stripped rather than
          // stored, so the account is still created with a clean avatar.
          // HTTPS avatar URLs from the Klui Auth issuer are trusted and
          // bypass data-URL validation.
          if (user.image) {
            if (isKluiAuthAvatarUrl(user.image, kluiAuth.issuer)) {
              // Trusted SSO avatar — allow as-is.
            } else {
              const avatar = validateAvatarDataUrl(user.image)
              if (!avatar.valid) {
                data.image = null
              }
            }
          }

          return { data }
        },
      },
      update: {
        /**
         * Before a user row is updated: reject any `image` that fails PFP
         * validation with a 400, so `/api/auth/update-user` cannot store
         * arbitrary URLs, SVG, or oversized payloads as the avatar.
         */
        before: async (user) => {
          if (user.image) {
            // HTTPS avatar URLs from the Klui Auth issuer are trusted and
            // bypass data-URL validation (SSO profile sync).
            if (!isKluiAuthAvatarUrl(user.image, kluiAuth.issuer)) {
              const avatar = validateAvatarDataUrl(user.image)
              if (!avatar.valid) {
                throw new APIError('BAD_REQUEST', {
                  message: avatar.error ?? 'Invalid avatar image',
                })
              }
            }
          }
          return { data: user }
        },
      },
    },
  },

  plugins: [
    apiKey({
      rateLimit: {
        enabled: true,
        timeWindow: 60_000,
        maxRequests: 100,
      },
    }),
    /**
     * Klui Auth OIDC SSO via genericOAuth.
     *
     * The plugin is always registered so the client-side types include
     * `signIn.social` with the `klui` provider. When SSO is not configured,
     * the config array is empty and no provider is active.
     *
     * `overrideUserInfo` keeps name, email, and avatar synced on every login.
     */
    genericOAuth({
      config:
        kluiAuth.enabled && kluiAuth.issuer && kluiAuth.clientId && kluiAuth.clientSecret
          ? [
              {
                providerId: 'klui',
                clientId: kluiAuth.clientId,
                clientSecret: kluiAuth.clientSecret,
                discoveryUrl: buildDiscoveryUrl(kluiAuth.issuer) ?? undefined,
                scopes: ['openid', 'profile', 'email'],
                pkce: true,
                overrideUserInfo: true,
                mapProfileToUser: (profile) =>
                  mapKluiAuthProfile(profile, kluiAuth.issuer!),
              },
            ]
          : [],
    }),
    /** Must be the last plugin — handles cookie setting for TanStack Start. */
    tanstackStartCookies(),
  ],
})

export type Auth = typeof auth

// Exported for unit testing the signup serialization lock.
export {
  withSignupLock,
  SIGNUP_ADVISORY_LOCK_ID,
}
