import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

/**
 * Development migration runner (used via `npm run db:migrate`).
 * Production/container startup uses `scripts/migrate.mjs` instead.
 */
const DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgres://postgres:postgres@localhost:5432/klui_todo'

async function main() {
  const sql = postgres(DATABASE_URL, { max: 1 })
  const db = drizzle(sql)

  console.log('[db:migrate] Running migrations from ./drizzle ...')
  await migrate(db, { migrationsFolder: './drizzle' })
  console.log('[db:migrate] Done.')
  await sql.end()
}

main().catch((err) => {
  console.error('[db:migrate] Failed:', err)
  process.exit(1)
})
