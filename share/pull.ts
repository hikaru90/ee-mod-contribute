import type { ContributeStore, ContributionWithVotes } from '../store'
import type { HubResponse } from './hub'
import { z } from 'zod'
import { CONTRIBUTION_STATUSES } from '../types'
import { classifyHub, hubError, networkError, signedRequest } from './hub'
import { payloadHash, toHubPayload } from './payload'
import { ensureRegistered, REVOKED_MESSAGE, runShareTick, type ShareTickResult, type ShareWorkerDeps } from './worker'

/**
 * The way back from the central board (Cloud): the eigenEnterprise makers set a status on a shared
 * wish there (in progress, shipped in v0.5.90, declined, with a note), and the install pulls it into
 * its own board. After the push pass of the sharing tick, at most once every 30 minutes per process
 * (the hub allows 60 signed requests an hour per install; pushes share that budget):
 *
 *   GET {hub}/api/hub/contributions, empty body, signed like the PUT →
 *   200 { v: 1, statuses: [{ remote_id, status, version, note, updated_at }] }
 *
 * Only this install's wishes the makers set a status on. Each makers' change is applied once (its
 * updated_at is kept on the proposal): a later local change by the company's owner/admins stays until
 * the makers change it again. Applying marks the outbox row dirty like any status change; when the hub
 * had exactly the previous payload, the new payload's hash is recorded as what the hub has, so the next
 * push finds it `unchanged` and sends nothing (the hub already has the makers' status — no ping-pong).
 *
 * Answers: 2xx strict-parsed (a malformed reply fails loud: HubReplyError) · 404 an older hub without
 * the route — nothing to pull, logged once per process (only 404) · 403 revoked, as the PUT path:
 * nothing more is sent · 401 register again on the next pass · network, 429, 5xx: the next pull in 30
 * minutes · any other answer fails loud.
 */

export const HUB_STATUSES_PATH = '/api/hub/contributions'
export const PULL_INTERVAL_MS = 30 * 60_000

/** The hub's reply (strict: an extra or missing field is a contract break). */
export const hubStatusesV1 = z
  .object({
    v: z.literal(1),
    statuses: z.array(
      z
        .object({
          remote_id: z.uuid(),
          status: z.enum(CONTRIBUTION_STATUSES),
          /** The release it shipped in, e.g. v0.5.90 (the proposal's makers_version column: 1–64). */
          version: z.string().min(1).max(64).nullable(),
          /** The makers' note (makers_note: 1–1000). */
          note: z.string().min(1).max(1000).nullable(),
          updated_at: z.iso.datetime({ offset: true }),
        })
        .strict(),
    ),
  })
  .strict()
export type HubStatusesV1 = z.infer<typeof hubStatusesV1>
export type HubStatus = HubStatusesV1['statuses'][number]

/** The central board's reply broke the contract, or it refused the pull in a way no retry fixes. */
export class HubReplyError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'HubReplyError'
  }
}

/** Per process: when the last pull was attempted, and whether the old-hub 404 was logged. */
export type PullClock = { lastAt: Date | null; oldHubLogged: boolean }
export const newPullClock = (): PullClock => ({ lastAt: null, oldHubLogged: false })

export type PullLog = { debug(message: string): void; info(message: string): void }

export type PullDeps = ShareWorkerDeps & {
  contributions: Pick<ContributeStore, 'get' | 'update'>
  /** A kernel event without a person (ctx.events.emit): the makers did it, on the central board. */
  emit: (type: string, payload: Record<string, unknown>) => Promise<void>
  log: PullLog
  pullClock: PullClock
}

export type PullResult = {
  skipped: 'not_due' | 'off' | 'revoked' | 'not_configured' | 'never_shared' | 'not_registered' | null
  /** What the hub's answer meant: ok · old_hub (404) · revoked (403) · reregister (401) · retry (network, 429, 5xx). */
  outcome: 'ok' | 'old_hub' | 'revoked' | 'reregister' | 'retry' | null
  applied: number
  unchanged: number
  unknown: number
}

const skipped = (why: NonNullable<PullResult['skipped']>): PullResult => ({ skipped: why, outcome: null, applied: 0, unchanged: 0, unknown: 0 })
const answered = (outcome: NonNullable<PullResult['outcome']>): PullResult => ({ skipped: null, outcome, applied: 0, unchanged: 0, unknown: 0 })

/** The sharing tick: the push pass, then (when due) the pull. */
export async function runSharePass(d: PullDeps): Promise<ShareTickResult & { pull: PullResult }> {
  const push = await runShareTick(d)
  return { ...push, pull: await pullStatuses(d) }
}

export async function pullStatuses(d: PullDeps): Promise<PullResult> {
  const now = d.now()
  const last = d.pullClock.lastAt
  if (last && now.getTime() - last.getTime() < PULL_INTERVAL_MS) return skipped('not_due')
  const settings = await d.share.settings()
  if (!settings.enabled) return skipped('off')
  if (settings.revokedAt) return skipped('revoked')
  // Nothing was ever shared from here: the hub has no wish of this install.
  if (!settings.installId) return skipped('never_shared')
  const config = d.hub()
  if (!config.ok) return skipped('not_configured')

  // Counted from the attempt (success or not), so pushes + pulls stay well under the hub's hourly limit.
  d.pullClock.lastAt = now
  const hub = d.transport(config.url)
  const key = await ensureRegistered(d, settings, hub)
  if (!key) return skipped((await d.share.settings()).revokedAt ? 'revoked' : 'not_registered')

  let res: HubResponse
  try {
    res = await hub(signedRequest(key, 'GET', HUB_STATUSES_PATH, '', d.now()))
  } catch (err) {
    d.log.info(`[contribute.share] pull: ${networkError(err)}; the next pull is in 30 minutes`)
    return answered('retry')
  }
  if (res.status === 404) {
    if (!d.pullClock.oldHubLogged) {
      d.pullClock.oldHubLogged = true
      d.log.info('[contribute.share] pull: the central board has no status route (HTTP 404, an older hub); nothing to pull')
    }
    return answered('old_hub')
  }
  const outcome = classifyHub(res.status)
  if (outcome === 'revoked') {
    await d.share.setRevoked(d.now(), REVOKED_MESSAGE.replace('{status}', String(res.status)))
    return answered('revoked')
  }
  if (outcome === 'unauthorized') {
    await d.share.setRegistered(null, d.now())
    return answered('reregister')
  }
  if (outcome === 'retry') {
    d.log.info(`[contribute.share] pull: ${hubError(res)}; the next pull is in 30 minutes`)
    return answered('retry')
  }
  if (outcome === 'refused') throw new HubReplyError(`Pulling the makers' statuses failed. ${hubError(res)}`)

  const reply = parseReply(res.text)
  const out = answered('ok')
  for (const s of reply.statuses) out[await applyStatus(d, s)]++
  return out
}

function parseReply(text: string): HubStatusesV1 {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new HubReplyError(`The central board's statuses are not JSON: ${JSON.stringify(text.slice(0, 200))}`)
  }
  const parsed = hubStatusesV1.safeParse(json)
  if (!parsed.success) throw new HubReplyError(`The central board's statuses break the contract: ${z.prettifyError(parsed.error)}`.slice(0, 1000))
  return parsed.data
}

/** The hash of the payload the hub would get for this proposal now, or null when it was never scrubbed. */
async function hashFor(d: PullDeps, c: ContributionWithVotes, scrubbed: { summary: string | null; language: string | null }): Promise<string | null> {
  if (!scrubbed.summary || !scrubbed.language) return null
  return payloadHash(toHubPayload(c, { summary: scrubbed.summary, language: scrubbed.language }, d.appVersion, await d.companyName()))
}

async function applyStatus(d: PullDeps, s: HubStatus): Promise<'applied' | 'unchanged' | 'unknown'> {
  const id = s.remote_id.toLowerCase()
  const c = await d.contributions.get(id)
  if (!c) {
    d.log.debug(`[contribute.share] pull: no local wish ${id}; its makers' status is ignored`)
    return 'unknown'
  }
  const setAt = new Date(s.updated_at)
  if (c.makersUpdatedAt && c.makersUpdatedAt.getTime() >= setAt.getTime()) return 'unchanged'

  const entry = await d.share.entry(id)
  // The hub had exactly this proposal's current payload: after applying, it has the new one too.
  const inSync = entry !== null && entry.state === 'sent' && entry.lastSentHash !== null && entry.lastSentHash === (await hashFor(d, c, entry))

  const at = d.now()
  const shippedAt = s.status === 'shipped' ? (c.status === 'shipped' ? c.shippedAt : at) : null
  const patch = { status: s.status, shippedAt, makersVersion: s.version, makersNote: s.note, makersUpdatedAt: setAt, updatedAt: at }
  await d.contributions.update(id, patch)
  if (inSync) {
    const hash = await hashFor(d, { ...c, ...patch }, entry)
    if (hash) await d.share.adoptHubHash(id, hash)
  }
  if (s.status !== c.status) {
    await d.emit('contribute.status_changed', {
      id,
      title: c.title,
      from: c.status,
      to: s.status,
      by: 'makers',
      version: s.version,
    })
  }
  return 'applied'
}
