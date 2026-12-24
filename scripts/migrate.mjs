#!/usr/bin/env node
/**
 * Standalone migration runner for Docker/container startup.
 *
 * Reads all .sql files from ./drizzle/ in lexicographic order and executes
 * them against DATABASE_URL using the postgres.js driver. Tracks applied
 * migrations in a __drizzle_migrations table so re-runs are safe.
 *
 * Uses only the `postgres` package (a production dependency) — no drizzle-orm
 * or tsx needed at runtime.
 */
import postgres from 'postgres'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DRIZZLE_DIR = join(__dirname, '..', 'drizzle')

const DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgres://postgres:postgres@localhost:5432/klui_todo'

const sql = postgres(DATABASE_URL, { max: 1 })

async function main() {
  // Ensure the migrations tracking table exists.
  await sql`
    CREATE TABLE IF NOT EXISTS __drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )
  `

  const files = readdirSync(DRIZZLE_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()

  if (files.length === 0) {
    console.log('[migrate] No migration files found.')
    await sql.end()
    return
  }

  for (const file of files) {
    const path = join(DRIZZLE_DIR, file)
    const content = readFileSync(path, 'utf-8')

    // SHA-256 hash for idempotency tracking. The previous base64-slice
    // approach could collide on files sharing a long common prefix.
    const hash = createHash('sha256').update(content).digest('hex')

    const existing = await sql`
      SELECT id FROM __drizzle_migrations WHERE hash = ${hash} LIMIT 1
    `
    if (existing.length > 0) {
      console.log(`[migrate] Skipping ${file} (already applied)`)
      continue
    }

    console.log(`[migrate] Applying ${file}...`)
    // Split on statement-breakpoint and execute each statement.
    const statements = content
      .split('--> statement-breakpoint')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)

    for (const stmt of statements) {
      await sql.unsafe(stmt)
    }

    await sql`
      INSERT INTO __drizzle_migrations (hash, created_at)
      VALUES (${hash}, ${Date.now()})
    `
    console.log(`[migrate] Applied ${file}`)
  }

  console.log('[migrate] All migrations complete.')
  await sql.end()
}

main().catch((err) => {
  console.error('[migrate] Failed:', err)
  process.exit(1)
})
