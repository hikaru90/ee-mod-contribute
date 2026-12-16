import { boolean, integer, pgTable, primaryKey, smallint, text, timestamp, uuid } from 'drizzle-orm/pg-core'

/**
 * Make a wish's tables, owned by the module (plan/phase-module-repos.md R4): the proposals and their
 * votes (core migration 0121), the sharing outbox and the single sharing row (0136). Company-level
 * tables (no RLS): access is decided in the contribute service (service.ts).
 *
 * Where they live: the core migrations created them in the company schema before module schemas
 * existed; the host adopts them into mod_contribute with their data when it provisions the module
 * (src/lib/server/module-db-adopt.ts), leaving a compatibility view in the company schema for a
 * rollback to an older core. The module reaches them on its own connection (`ctx.data.db()`,
 * search_path mod_contribute, so the names here and in share/db-store.ts's SQL stay unqualified).
 * No column references the core's "user": author_id and user_id are plain member ids (a removed
 * member's proposals and votes stay, shown as "Former member"), so nothing cascaded from "user"
 * and the module needs no member lifecycle hook. The central board's tables (hub_*, migration 0137)
 * are contribute-hub's. The module's own migrations (migrations/, from 0001) add to them.
 */

export const contributions = pgTable('contributions', {
  id: uuid('id').primaryKey().defaultRandom(),
  title: text('title').notNull(),
  kind: text('kind', { enum: ['idea', 'bug', 'polish'] }).notNull(),
  area: text('area', {
    enum: ['dashboard', 'assistant', 'messages', 'website', 'email', 'brand', 'memory', 'drive', 'settings', 'contribute', 'everywhere'],
  }).notNull(),
  status: text('status', { enum: ['requested', 'in_progress', 'shipped', 'declined'] })
    .default('requested')
    .notNull(),
  authorId: text('author_id').notNull(),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  shippedAt: timestamp('shipped_at', { withTimezone: true }),
  /**
   * The eigenEnterprise makers' status, pulled back from the central board (module migration 0001,
   * share/pull.ts): the release it shipped in (`v0.5.90`), their note (not `note`, which is this
   * company's own), and when they set it (each makers' change is applied once).
   */
  makersVersion: text('makers_version'),
  makersNote: text('makers_note'),
  makersUpdatedAt: timestamp('makers_updated_at', { withTimezone: true }),
})

export const contributionVotes = pgTable(
  'contribution_votes',
  {
    contributionId: uuid('contribution_id')
      .notNull()
      .references(() => contributions.id, { onDelete: 'cascade' }),
    userId: text('user_id').notNull(),
    direction: smallint('direction').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.contributionId, t.userId], name: 'contribution_votes_pk' })],
)

/** Phone-home, install side (migration 0136, plan/contribute-phone-home.md §5). */
export const contributeOutbox = pgTable('contribute_outbox', {
  contributionId: uuid('contribution_id')
    .primaryKey()
    .references(() => contributions.id, { onDelete: 'cascade' }),
  state: text('state', { enum: ['pending', 'scrubbed', 'sent', 'failed', 'excluded'] })
    .default('pending')
    .notNull(),
  summary: text('summary'),
  language: text('language'),
  lastSentHash: text('last_sent_hash'),
  attempts: integer('attempts').default(0).notNull(),
  nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).defaultNow().notNull(),
  lastError: text('last_error'),
  sentAt: timestamp('sent_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})

/** The single sharing row (id = 1); on by default (owner, Q6). The private key is in the secrets store. */
export const contributeShareSettings = pgTable('contribute_share_settings', {
  id: smallint('id').primaryKey().default(1),
  enabled: boolean('enabled').default(true).notNull(),
  installId: uuid('install_id'),
  registeredAt: timestamp('registered_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  lastError: text('last_error'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
})
