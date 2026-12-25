import { createHash, randomBytes } from 'node:crypto'
import { eq, and, desc } from 'drizzle-orm'
import { db } from '~/db'
import { apikey } from '~/db/schema'
import type { ApiKeySummary, ApiKeyWithSecret, ResolvedUser } from '~/types/todo'
import { badRequest, notFound } from './errors'

/**
 * API key service — manages user API keys for programmatic access.
 *
 * Uses the same storage format as the Better Auth API key plugin:
 * - Keys are SHA-256 hashed (base64url, no padding) before storage.
 * - The plaintext key is only returned once at creation time.
 * - `referenceId` links the key to its owning user.
 *
 * Agents authenticating with `Authorization: Bearer <key>` inherit the
 * owning user's identity via `resolveRequestUser`.
 */

/** Default key length (matches Better Auth default). */
const KEY_LENGTH = 64
/** Default prefix for generated keys. */
const KEY_PREFIX = 'klui_'
/** Number of leading characters stored for identification (includes prefix). */
const START_LENGTH = 10

/**
 * Hash an API key the same way Better Auth does:
 * SHA-256 digest, base64url-encoded without padding.
 */
async function hashKey(key: string): Promise<string> {
  const digest = createHash('SHA-256').update(key, 'utf8').digest()
  return digest
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** Generate a random API key with the configured prefix. */
function generateKey(): string {
  const bytes = randomBytes(KEY_LENGTH)
  const raw = bytes
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
    .slice(0, KEY_LENGTH)
  return `${KEY_PREFIX}${raw}`
}

function toSummary(row: typeof apikey.$inferSelect): ApiKeySummary {
  return {
    id: row.id,
    name: row.name,
    start: row.start,
    prefix: row.prefix,
    enabled: row.enabled,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    lastRequest: row.lastRequest?.toISOString() ?? null,
  }
}

/**
 * List all API keys belonging to a user.
 */
export async function listUserApiKeys(
  user: ResolvedUser,
): Promise<ApiKeySummary[]> {
  const rows = await db
    .select()
    .from(apikey)
    .where(eq(apikey.referenceId, user.id))
    .orderBy(desc(apikey.createdAt))

  return rows.map(toSummary)
}

/**
 * Create a new API key for a user.
 *
 * @param user - The authenticated caller (becomes the key owner).
 * @param input - Key name.
 * @returns The key summary plus the plaintext secret (shown once).
 */
export async function createUserApiKey(
  user: ResolvedUser,
  input: { name: string },
): Promise<ApiKeyWithSecret> {
  const name = input.name?.trim()
  if (!name) throw badRequest('Key name is required')
  if (name.length > 32) throw badRequest('Key name must be 32 characters or fewer')

  const secret = generateKey()
  const hashed = await hashKey(secret)
  const now = new Date()

  const rows = await db
    .insert(apikey)
    .values({
      id: crypto.randomUUID(),
      configId: 'default',
      referenceId: user.id,
      name,
      start: secret.slice(0, START_LENGTH),
      prefix: KEY_PREFIX,
      key: hashed,
      enabled: true,
      rateLimitEnabled: true,
      rateLimitTimeWindow: 60_000,
      rateLimitMax: 120,
      requestCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    .returning()

  return {
    ...toSummary(rows[0]),
    secret,
  }
}

/**
 * Revoke (delete) an API key.
 *
 * @param user - The authenticated caller (must own the key).
 * @param keyId - The ID of the key to revoke.
 * @throws 404 when the key doesn't exist or doesn't belong to the caller.
 */
export async function revokeUserApiKey(
  user: ResolvedUser,
  keyId: string,
): Promise<void> {
  const rows = await db
    .select({ id: apikey.id })
    .from(apikey)
    .where(and(eq(apikey.id, keyId), eq(apikey.referenceId, user.id)))
    .limit(1)

  if (!rows[0]) throw notFound('API key not found')

  await db
    .delete(apikey)
    .where(and(eq(apikey.id, keyId), eq(apikey.referenceId, user.id)))
}
