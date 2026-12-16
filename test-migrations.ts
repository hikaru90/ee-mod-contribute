import type postgres from 'postgres'
import { readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * For the Postgres specs: the test DB (the core's, migrated with its drizzle/) has this module's tables
 * from core migrations 0121/0136, but not the module's own migrations (migrations/, run by the host's
 * module migrator on a box). This applies them, in journal order, the way the host splits them
 * (`--> statement-breakpoint`). Each file is written to be re-runnable (ADD COLUMN IF NOT EXISTS), so
 * a shared test DB takes them every run.
 */
export async function applyOwnMigrations(sql: postgres.Sql): Promise<void> {
  const dir = path.join(import.meta.dirname, 'migrations')
  const journal = JSON.parse(readFileSync(path.join(dir, 'meta/_journal.json'), 'utf8')) as { entries: { tag: string }[] }
  for (const { tag } of journal.entries) {
    const file = readFileSync(path.join(dir, `${tag}.sql`), 'utf8')
    for (const stmt of file.split('--> statement-breakpoint')) {
      if (stmt.replace(/--[^\n]*/g, '').trim()) await sql.unsafe(stmt)
    }
  }
}
