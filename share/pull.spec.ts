import { describe, expect, it } from 'vitest'
import { hubRegisterV1 } from 'eigen-sdk/official'
import { verifyHubRequest } from 'eigen-sdk/official/hub-signing'
import { getProposal, shareProposal, updateProposal } from '../service'
import { fixture } from '../test-fixtures'
import type { HubRequest, HubResponse } from './hub'
import { memoryInstallKeyStore } from './identity'
import { HUB_STATUSES_PATH, HubReplyError, newPullClock, PULL_INTERVAL_MS, pullStatuses, runSharePass, type PullDeps } from './pull'
import { runShareTick } from './worker'

const owner = { id: 'owner', kind: 'human' as const, canManage: true }
const UNKNOWN = '99999999-9999-4999-8999-999999999999'

type Answer = number | Error | { status: number; text: string }

/**
 * A fake central board: register is unsigned, everything else must carry a valid signature over
 * method, path, timestamp and body. PUT/DELETE answer 200; GET answers from `pulls` (default: no statuses).
 */
function fakeHub() {
  const requests: HubRequest[] = []
  const pulls: Answer[] = []
  const registers: number[] = []
  let publicKey: string | null = null
  const transport = async (req: HubRequest): Promise<HubResponse> => {
    requests.push(req)
    if (req.method === 'POST') {
      publicKey = hubRegisterV1.parse(JSON.parse(req.body)).public_key
      return { status: registers.shift() ?? 201, text: '' }
    }
    const v = verifyHubRequest({ method: req.method, path: req.path, body: req.body, headers: req.headers, publicKey: publicKey!, now: Number(req.headers['x-ee-timestamp']) })
    if (!v.ok) throw new Error(`fake hub: bad signature (${v.reason})`)
    if (req.method !== 'GET') return { status: 200, text: '' }
    const next = pulls.shift() ?? { status: 200, text: JSON.stringify({ v: 1, statuses: [] }) }
    if (next instanceof Error) throw next
    return typeof next === 'number' ? { status: next, text: `nope ${next}` } : next
  }
  return {
    requests,
    pulls,
    registers,
    transport,
    gets: () => requests.filter((r) => r.method === 'GET'),
    puts: () => requests.filter((r) => r.method === 'PUT'),
  }
}

const reply = (statuses: unknown[]) => ({ status: 200, text: JSON.stringify({ v: 1, statuses }) })
const status = (remoteId: string, over: Record<string, unknown> = {}) => ({
  remote_id: remoteId,
  status: 'shipped',
  version: 'v0.5.90',
  note: 'In the December release.',
  updated_at: '2026-11-10T12:00:00.000Z',
  ...over,
})

function setup(opts: { sharing?: boolean } = {}) {
  const f = fixture([], { sharing: opts.sharing })
  const hub = fakeHub()
  const events: Array<{ type: string; payload: Record<string, unknown> }> = []
  const logs: Array<{ level: 'debug' | 'info'; message: string }> = []
  const deps: PullDeps = {
    share: f.share,
    contributions: f.store,
    keys: memoryInstallKeyStore(),
    hub: () => ({ ok: true, url: 'https://hub.test' }),
    transport: () => hub.transport,
    scrub: async () => ({ summary: 'Export the board as CSV.', language: 'en', removed: [] }),
    appVersion: '0.5.89',
    companyName: async () => 'Acme Robotics',
    now: f.now,
    emit: async (type, payload) => {
      events.push({ type, payload })
    },
    log: { debug: (message) => logs.push({ level: 'debug', message }), info: (message) => logs.push({ level: 'info', message }) },
    pullClock: newPullClock(),
  }
  const propose = (title = 'CSV export of the board') => shareProposal(f.deps, 'ana', { title, kind: 'idea', area: 'contribute' })
  return { f, hub, deps, events, logs, propose }
}

describe("pulling the makers' statuses back from the central board", () => {
  it('after the push pass, signed GET with an empty body, at most once every 30 minutes per process', async () => {
    const s = setup()
    await s.propose()
    const first = await runSharePass(s.deps)
    expect(first).toMatchObject({ sent: 1, pull: { skipped: null, outcome: 'ok' } })
    // The push went first, then the pull.
    expect(s.hub.requests.map((r) => r.method)).toEqual(['POST', 'PUT', 'GET'])
    const get = s.hub.gets()[0]
    expect(get).toMatchObject({ method: 'GET', path: HUB_STATUSES_PATH, body: '' })
    expect(Object.keys(get.headers).sort()).toEqual(['x-ee-install', 'x-ee-signature', 'x-ee-timestamp'])

    // Ticks keep coming (every minute or so): no second pull inside the 30 minutes.
    for (let i = 0; i < 29; i++) {
      s.f.tick(60_000)
      expect((await runSharePass(s.deps)).pull.skipped).toBe('not_due')
    }
    expect(s.hub.gets()).toHaveLength(1)
    s.f.tick(PULL_INTERVAL_MS - 29 * 60_000)
    expect((await runSharePass(s.deps)).pull.outcome).toBe('ok')
    expect(s.hub.gets()).toHaveLength(2)
  })

  it('a failed pull counts too: the next one waits the full 30 minutes (the hub limits 60 requests an hour)', async () => {
    const s = setup()
    await s.propose()
    s.hub.pulls.push(503)
    expect((await runSharePass(s.deps)).pull).toMatchObject({ outcome: 'retry' })
    s.f.tick(60_000)
    expect((await pullStatuses(s.deps)).skipped).toBe('not_due')
    s.f.tick(PULL_INTERVAL_MS)
    s.hub.pulls.push(new Error('ECONNREFUSED'))
    expect(await pullStatuses(s.deps)).toMatchObject({ outcome: 'retry' })
    expect(s.logs.at(-1)?.message).toContain('could not be reached: ECONNREFUSED')
    expect(s.hub.gets()).toHaveLength(2)
  })

  it('nothing to ask while nothing was ever shared, sharing is off, or the hub is not configured', async () => {
    const never = setup()
    expect((await pullStatuses(never.deps)).skipped).toBe('never_shared')
    const off = setup({ sharing: false })
    await off.f.share.setInstallId('11111111-1111-4111-8111-111111111111', off.f.now())
    expect((await pullStatuses(off.deps)).skipped).toBe('off')
    const nc = setup()
    await nc.propose()
    await runShareTick(nc.deps)
    nc.deps.hub = () => ({ ok: false, reason: 'not_configured', message: 'not configured' })
    expect((await pullStatuses(nc.deps)).skipped).toBe('not_configured')
    expect([...never.hub.requests, ...off.hub.requests, ...nc.hub.gets()]).toHaveLength(0)
  })

  it('shipped: the board shows the release and the makers’ note; the status change is an event of the makers, not a person', async () => {
    const s = setup()
    const p = await s.propose()
    await runSharePass(s.deps)
    s.f.tick(PULL_INTERVAL_MS)
    s.hub.pulls.push(reply([status(p.id)]))
    expect(await pullStatuses(s.deps)).toMatchObject({ outcome: 'ok', applied: 1, unchanged: 0, unknown: 0 })

    const dto = await getProposal(s.f.deps, 'ana', p.id)
    expect(dto).toMatchObject({
      status: 'shipped',
      makers: { version: 'v0.5.90', note: 'In the December release.', updatedAt: '2026-11-10T12:00:00.000Z' },
    })
    expect(dto.shippedAt).not.toBeNull()
    // The company's own note is untouched: the makers' note is its own field.
    expect(dto.note).toBeNull()
    expect(s.events).toEqual([
      {
        type: 'contribute.status_changed',
        payload: { id: p.id, title: 'CSV export of the board', from: 'requested', to: 'shipped', by: 'makers', version: 'v0.5.90' },
      },
    ])
    // Nothing in the person-attributed audit (fixture.events is the audit with a principal).
    expect(s.f.events.filter((e) => e.type === 'contribute.status_changed')).toHaveLength(0)
  })

  it('in progress, then shipped: each makers’ change is applied once, in order', async () => {
    const s = setup()
    const p = await s.propose()
    s.hub.pulls.push(reply([status(p.id, { status: 'in_progress', version: null, note: null, updated_at: '2026-11-10T11:00:00Z' })]))
    expect((await runSharePass(s.deps)).pull).toMatchObject({ applied: 1 })
    expect(await getProposal(s.f.deps, null, p.id)).toMatchObject({ status: 'in_progress', shippedAt: null, makers: { version: null, note: null } })
    s.f.tick(PULL_INTERVAL_MS)
    s.hub.pulls.push(reply([status(p.id, { updated_at: '2026-11-10T13:00:00Z' })]))
    expect((await runSharePass(s.deps)).pull).toMatchObject({ applied: 1 })
    expect(await getProposal(s.f.deps, null, p.id)).toMatchObject({ status: 'shipped', makers: { version: 'v0.5.90' } })
    expect(s.events.map((e) => e.payload.to)).toEqual(['in_progress', 'shipped'])
  })

  it('no ping-pong: the next push finds the makers’ status unchanged and sends nothing; the same reply again changes nothing', async () => {
    const s = setup()
    const p = await s.propose()
    await runSharePass(s.deps)
    expect(s.hub.puts()).toHaveLength(1)
    s.f.tick(PULL_INTERVAL_MS)
    s.hub.pulls.push(reply([status(p.id)]))
    expect((await runSharePass(s.deps)).pull.applied).toBe(1)

    // The next pass: the row was marked dirty by the status change, but the hub has this status already.
    s.f.tick(60_000)
    expect(await runSharePass(s.deps)).toMatchObject({ claimed: 1, unchanged: 1, sent: 0 })
    expect(s.hub.puts()).toHaveLength(1)
    expect((await s.f.share.entry(p.id))?.state).toBe('sent')

    // 30 minutes later the hub answers the same: nothing is written, nothing becomes due, no event.
    s.f.tick(PULL_INTERVAL_MS)
    s.hub.pulls.push(reply([status(p.id)]))
    expect((await runSharePass(s.deps)).pull).toMatchObject({ applied: 0, unchanged: 1 })
    s.f.tick(60_000)
    expect(await runSharePass(s.deps)).toMatchObject({ skipped: 'nothing_due', claimed: 0 })
    expect(s.hub.puts()).toHaveLength(1)
    expect(s.events).toHaveLength(1)
  })

  it('a vote after the makers’ status still goes out (with that status); a local change after it is not undone by the next pull', async () => {
    const s = setup()
    const p = await s.propose()
    await runSharePass(s.deps)
    s.f.tick(PULL_INTERVAL_MS)
    s.hub.pulls.push(reply([status(p.id, { status: 'in_progress', version: null })]))
    await runSharePass(s.deps)
    await s.f.store.setVote(p.id, 'ben', 1)
    s.f.tick(60_000)
    expect(await runSharePass(s.deps)).toMatchObject({ sent: 1 })
    expect(JSON.parse(s.hub.puts()[1].body)).toMatchObject({ status: 'in_progress', score: 2 })

    // The owner moves it back here; the makers' status (same updated_at) is not applied again.
    await updateProposal(s.f.deps, owner, p.id, { status: 'requested' })
    s.f.tick(PULL_INTERVAL_MS)
    s.hub.pulls.push(reply([status(p.id, { status: 'in_progress', version: null })]))
    expect((await runSharePass(s.deps)).pull).toMatchObject({ applied: 0, unchanged: 1 })
    expect((await getProposal(s.f.deps, null, p.id)).status).toBe('requested')
  })

  it('a wish this install does not have is ignored, with a debug line', async () => {
    const s = setup()
    const p = await s.propose()
    s.hub.pulls.push(reply([status(UNKNOWN), status(p.id, { status: 'declined', version: null })]))
    expect((await runSharePass(s.deps)).pull).toMatchObject({ applied: 1, unknown: 1 })
    expect(s.logs).toContainEqual({ level: 'debug', message: expect.stringContaining(UNKNOWN) })
    expect((await getProposal(s.f.deps, null, p.id)).status).toBe('declined')
  })

  it('404 from an older hub without the route: nothing to pull, logged once per process, nothing else happens', async () => {
    const s = setup()
    const p = await s.propose()
    s.hub.pulls.push(404)
    expect((await runSharePass(s.deps)).pull).toMatchObject({ outcome: 'old_hub', applied: 0 })
    s.f.tick(PULL_INTERVAL_MS)
    s.hub.pulls.push(404)
    expect((await runSharePass(s.deps)).pull).toMatchObject({ outcome: 'old_hub' })
    expect(s.logs.filter((l) => l.message.includes('HTTP 404'))).toHaveLength(1)
    const settings = await s.f.share.settings()
    expect([settings.revokedAt, settings.lastError]).toEqual([null, null])
    expect((await getProposal(s.f.deps, null, p.id)).status).toBe('requested')
  })

  it('403: the hub refused this install — revoked, as on a send; nothing more is sent or pulled', async () => {
    const s = setup()
    const p = await s.propose()
    s.hub.pulls.push(403)
    expect((await runSharePass(s.deps)).pull).toMatchObject({ outcome: 'revoked' })
    const settings = await s.f.share.settings()
    expect(settings.revokedAt).not.toBeNull()
    expect(settings.lastError).toContain('refused this install (HTTP 403)')
    const before = s.hub.requests.length
    await s.f.store.setVote(p.id, 'ben', 1)
    s.f.tick(PULL_INTERVAL_MS)
    expect(await runSharePass(s.deps)).toMatchObject({ skipped: 'revoked', pull: { skipped: 'revoked' } })
    expect(s.hub.requests).toHaveLength(before)
  })

  it('401: registers again before the next pull', async () => {
    const s = setup()
    await s.propose()
    s.hub.pulls.push(401)
    expect((await runSharePass(s.deps)).pull).toMatchObject({ outcome: 'reregister' })
    expect((await s.f.share.settings()).registeredAt).toBeNull()
    s.f.tick(PULL_INTERVAL_MS)
    expect((await pullStatuses(s.deps)).outcome).toBe('ok')
    expect(s.hub.requests.slice(-2).map((r) => r.method)).toEqual(['POST', 'GET'])
  })

  it('a malformed reply fails loud and changes nothing', async () => {
    const bad = [
      { status: 200, text: 'not json' },
      { status: 200, text: JSON.stringify({ v: 2, statuses: [] }) },
      { status: 200, text: JSON.stringify({ v: 1 }) },
      { status: 200, text: JSON.stringify({ v: 1, statuses: [], extra: true }) },
      reply([{ ...status('x'), remote_id: 'not-a-uuid' }]),
      reply([status(UNKNOWN, { status: 'done' })]),
      reply([status(UNKNOWN, { updated_at: 'yesterday' })]),
      reply([status(UNKNOWN, { version: '' })]),
      reply([{ ...status(UNKNOWN), surprise: 1 }]),
      reply([(({ note: _n, ...rest }) => rest)(status(UNKNOWN))]),
    ]
    for (const answer of bad) {
      const s = setup()
      const p = await s.propose()
      await runShareTick(s.deps)
      s.hub.pulls.push(answer)
      await expect(pullStatuses(s.deps)).rejects.toThrow(HubReplyError)
      expect((await getProposal(s.f.deps, null, p.id)).status).toBe('requested')
    }
  })

  it('another refusal (say 400) fails loud too — only 404 means "nothing to pull"', async () => {
    const s = setup()
    await s.propose()
    await runShareTick(s.deps)
    s.hub.pulls.push(400)
    await expect(pullStatuses(s.deps)).rejects.toThrow(/Pulling the makers' statuses failed\. The central board answered HTTP 400/)
  })
})
