import type { InstallKeyStore } from './identity'
import type { ShareDeps } from './service'
import { installOf } from 'eigen-sdk/official'
import { contributeContext } from '../context'
import { dbContributeStore } from '../db-store'
import { contributeDb } from '../live'
import { backgroundScrub } from './background-scrub'
import { dbShareStore } from './db-store'
import { fetchHubTransport, hubConfig } from './hub'
import { SEAL_PURPOSE, sealedInstallKeyStore } from './identity'
import { newPullClock, runSharePass, type PullResult } from './pull'
import { oneAtATime, type ShareTickResult } from './worker'

/**
 * Live wiring of sharing with the central board, through the SDK context: the DB stores on the
 * module's own connection (mod_contribute), the sealed install key beside the company root key
 * (ctx.install: resolved at use, fails loud without COMPANY_KEYS_DIR/EE_STATE_DIR or
 * TENANT_MASTER_KEY), the hub origin from CONTRIBUTE_HUB_URL (no default), and the scrub through the
 * gateway on the company's AI provider (the owner's), attributed to the owner.
 */

/** The central board itself (contribute-hub active) does not send to itself (plan §3). */
export const HUB_MODULE_ID = 'contribute-hub'

const keys: InstallKeyStore = {
  async load() {
    return (await keyStore()).load()
  },
  async save(key) {
    return (await keyStore()).save(key)
  },
}

async function keyStore(): Promise<InstallKeyStore> {
  const install = installOf(contributeContext())
  // Fails loud now without TENANT_MASTER_KEY (as before: no key store without it).
  install.sealer(SEAL_PURPOSE)
  return sealedInstallKeyStore(await install.keysDir(), () => install.sealer(SEAL_PURPOSE))
}

async function scrub(title: string) {
  const ctx = contributeContext()
  return backgroundScrub(title, {
    ownerId: () => installOf(ctx).company.ownerId(),
    onCompanyProvider: (fn) => ctx.llm.onCompanyProvider(fn),
    withDbUser: (userId, fn) => ctx.people.asPerson(userId, () => fn()),
    chat: (input) => ctx.llm.chat(input),
  })
}

let depsPromise: Promise<ShareDeps> | null = null

export function shareDeps(): Promise<ShareDeps> {
  depsPromise ??= (async (): Promise<ShareDeps> => {
    const install = installOf(contributeContext())
    const db = contributeDb()
    return {
      share: dbShareStore(db),
      contributions: dbContributeStore(db),
      keys,
      hub: () => hubConfig(install.makersHubUrl()),
      transport: (origin) => fetchHubTransport(origin),
      scrub,
      appVersion: install.appVersion,
      companyName: () => install.company.name(),
      now: () => new Date(),
      providerReady: () => install.company.providerReady(),
    }
  })().catch((err) => {
    depsPromise = null
    throw err
  })
  return depsPromise
}

/** Whether this install is the central board (then it shares nothing). */
export async function isHubInstall(): Promise<boolean> {
  return contributeContext().activations.get(HUB_MODULE_ID)
}

/** When this process last pulled the makers' statuses (pull.ts: at most every 30 minutes per process). */
const pullClock = newPullClock()

/**
 * One pass for the job-queue tick (and the e2e harness trigger); one at a time per process: the push,
 * then the makers' statuses pulled back (applied to the board with the live contribute store, each
 * status change a kernel event without a person: the makers did it on the central board).
 */
export const shareTick: () => Promise<(ShareTickResult & { pull: PullResult }) | null> = oneAtATime(async () => {
  if (await isHubInstall()) return null
  const ctx = contributeContext()
  const deps = await shareDeps()
  const out = await runSharePass({
    ...deps,
    contributions: dbContributeStore(contributeDb(ctx)),
    emit: (type, payload) => ctx.events.emit(type, payload),
    log: { debug: (m) => console.debug(m), info: (m) => console.info(m) },
    pullClock,
  })
  if (out.claimed > 0 || out.pull.applied > 0) console.info('[contribute.share] tick', out)
  return out
})
