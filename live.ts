import type { ContributeAudit, ContributeDeps } from './service'
import type { Directory } from './store'
import { drizzle } from 'drizzle-orm/postgres-js'
import { installOf, type OfficialModuleContext } from 'eigen-sdk/official'
import { contributeContext } from './context'
import { dbContributeStore, type ContributeDb } from './db-store'
import * as schema from './schema'

/**
 * Live wiring, all through the SDK context the core's module host injects (plan/phase-module-repos.md
 * R1, R3): the DB store on the module's own connection (ctx.data.db(): the module role, schema
 * mod_contribute, company-level tables, no RLS), the company's people for names, the gateway for the
 * judge (on the company's AI provider — the owner's — not the proposer's own settings), the company
 * name from the founding journey, and kernel events (with who did it) for the activity feed.
 */

let depsPromise: Promise<ContributeDeps> | null = null

/** The module's tables on its own connection (shared by the board and sharing). */
export function contributeDb(ctx: OfficialModuleContext = contributeContext()): ContributeDb {
  return drizzle(ctx.data.db(), { schema })
}

export function contributeDeps(): Promise<ContributeDeps> {
  depsPromise ??= (async (): Promise<ContributeDeps> => {
    const ctx = contributeContext()
    const install = installOf(ctx)
    const directory: Directory = {
      names: () => install.people.displayNames(),
      formerLabel: () => install.people.formerMemberLabel(),
    }
    const audit: ContributeAudit = ({ type, principalId, payload }) => install.activity.emit(type, principalId, payload)
    return {
      store: dbContributeStore(contributeDb(ctx)),
      directory,
      // The judge runs on the company's AI provider (the owner's), whoever proposes.
      chat: (input) => ctx.llm.onCompanyProvider(() => ctx.llm.chat(input)),
      companyName: () => install.company.name(),
      audit,
    }
  })().catch((err) => {
    depsPromise = null
    throw err
  })
  return depsPromise
}
