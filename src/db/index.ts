import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from './schema'

/**
 * Database connection URL. Falls back to a local default for development.
 * In production this is always provided via the `DATABASE_URL` env var.
 */
const DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgres://postgres:postgres@localhost:5432/klui_todo'

/**
 * Raw postgres.js client. Used for LISTEN/NOTIFY in `src/services/events.service.ts`
 * and for running migrations in `scripts/migrate.mjs`.
 */
export const sql = postgres(DATABASE_URL, { max: 10 })

/**
 * Drizzle ORM instance bound to the full schema.
 * Use this for all typed queries throughout the app.
 */
export const db = drizzle(sql, { schema })

export { schema }
