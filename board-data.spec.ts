import { describe, expect, it } from 'vitest'
import type { HubProposalDto } from '$lib/contribute/hub-types'
import type { ContributionStatus } from '$lib/contribute/types'
import { boardData, type BoardSources } from './board-data'
import { parseListStatus, shareProposal, updateProposal } from './service'
import { fixture } from './test-fixtures'

const owner = { id: 'owner', kind: 'human' as const, canManage: true }

async function seeded(opts: { manage: boolean; hub: boolean }) {
  const f = fixture()
  const open = await shareProposal(f.deps, 'ana', { title: 'Dark mode', kind: 'idea', area: 'everywhere' })
  const done = await shareProposal(f.deps, 'ben', { title: 'Faster sign-in', kind: 'idea', area: 'everywhere' })
  await updateProposal(f.deps, owner, done.id, { status: 'shipped' })
  const askedHub: (readonly ContributionStatus[])[] = []
  const shared = [{ installId: 'i-1', remoteId: 'r-1', status: 'requested' }] as unknown as HubProposalDto[]
  const src: BoardSources = {
    deps: async () => f.deps,
    canManage: async () => opts.manage,
    sharing: async (ids) => Object.fromEntries(ids.map((id) => [id, { state: 'waiting' as const, error: null, withdrawing: false }])),
    hub: async () =>
      opts.hub
        ? async (statuses) => {
            askedHub.push(statuses)
            return shared
          }
        : null,
  }
  return { open, done, src, askedHub, shared }
}

describe('the board read (embed + GET /api/contribute)', () => {
  it('by default: only requested + in progress, for the company and the central board alike', async () => {
    const { open, src, askedHub, shared } = await seeded({ manage: true, hub: true })
    const data = await boardData(src, 'ana', parseListStatus(undefined))
    expect(data.proposals.map((p) => p.id)).toEqual([open.id])
    expect(Object.keys(data.sharing!)).toEqual([open.id])
    expect(data.hub).toEqual(shared)
    expect(askedHub).toEqual([['requested', 'in_progress']])
  })

  it('shipped only when asked for, with its sharing and the hub filtered the same way', async () => {
    const { done, src, askedHub } = await seeded({ manage: true, hub: true })
    const data = await boardData(src, 'ana', parseListStatus('shipped'))
    expect(data.proposals.map((p) => p.id)).toEqual([done.id])
    expect(Object.keys(data.sharing!)).toEqual([done.id])
    expect(askedHub).toEqual([['shipped']])
  })

  it('a member sees no sharing and no hub, whatever the install', async () => {
    const { src, askedHub } = await seeded({ manage: false, hub: true })
    expect(await boardData(src, 'ben', parseListStatus('all'))).toMatchObject({ canManage: false, sharing: null, hub: null })
    expect(askedHub).toEqual([])
  })

  it('a manager off the central board gets hub: null', async () => {
    const { src } = await seeded({ manage: true, hub: false })
    expect((await boardData(src, 'ana', parseListStatus('open'))).hub).toBeNull()
  })

  it('the status value is parsed like every field: the tool’s choices, unknown ones fail loud', () => {
    expect(parseListStatus('open')).toEqual(['requested', 'in_progress'])
    expect(parseListStatus('declined')).toEqual(['declined'])
    expect(parseListStatus('all')).toEqual(['requested', 'in_progress', 'shipped', 'declined'])
    expect(() => parseListStatus('done')).toThrow(/status must be one of/)
  })
})
