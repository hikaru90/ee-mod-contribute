import { describe, expect, it } from 'vitest'
import type { ToolContext } from 'eigen-sdk/official'
import type { ContributionDto, HubProposalDto } from './types'
import { CONTRIBUTE_TOOL_NAMES } from './manifest'
import { shareProposal } from './service'
import { fixture } from './test-fixtures'
import { createContributeTools } from './tools'
import { bindTestReaderLocale } from 'eigen-sdk/official/test-kernel'

// Ana reads German; everyone else (and the agent: the company) English.
bindTestReaderLocale('en', { people: { ana: 'de' } })

const agentCtx: ToolContext = { principal: { id: 'agent-1', kind: 'agent', roles: ['agent'] }, requestId: 'r1' }
const humanCtx = (id: string): ToolContext => ({ principal: { id, kind: 'human', roles: ['admin'] }, requestId: 'r2' })

async function seeded() {
  const f = fixture()
  const a = await shareProposal(f.deps, 'ana', { title: 'Dark mode', kind: 'idea', area: 'everywhere' })
  const b = await shareProposal(f.deps, 'ben', { title: 'Typo on login', kind: 'polish', area: 'settings' })
  const tools = Object.fromEntries(
    createContributeTools({
      deps: async () => f.deps,
      actor: async (ctx) => ({ id: ctx.principal.id, kind: ctx.principal.kind === 'human' ? 'human' : 'agent', canManage: ctx.principal.id !== 'ben' }),
      // Not the central board: no contribute-hub.board port here.
      hub: async () => null,
    }).map((t) => [t.name, t]),
  )
  return { f, a, b, tools }
}

describe('contribute.* tools', () => {
  it('match the manifest', () => {
    expect(createContributeTools().map((t) => t.name)).toEqual([...CONTRIBUTE_TOOL_NAMES])
  })

  it('the agent lists open proposals, picks one up and ships it', async () => {
    const { a, b, tools } = await seeded()
    const listed = (await tools['contribute.list'].handler(agentCtx, {})) as { proposals: ContributionDto[] }
    expect(listed.proposals.map((p) => p.id).sort()).toEqual([a.id, b.id].sort())
    expect(listed.proposals.every((p) => p.myVote === 0)).toBe(true)

    const picked = (await tools['contribute.update'].handler(agentCtx, { id: a.id, status: 'in_progress', note: 'On it' })) as ContributionDto
    expect(picked).toMatchObject({ status: 'in_progress', note: 'On it' })
    await tools['contribute.update'].handler(agentCtx, { id: a.id, status: 'shipped' })

    const open = (await tools['contribute.list'].handler(agentCtx, {})) as { proposals: ContributionDto[] }
    expect(open.proposals.map((p) => p.id)).toEqual([b.id])
    const shipped = (await tools['contribute.list'].handler(agentCtx, { status: 'shipped' })) as { proposals: ContributionDto[] }
    expect(shipped.proposals.map((p) => p.id)).toEqual([a.id])
    expect(((await tools['contribute.get'].handler(agentCtx, { id: a.id })) as ContributionDto).status).toBe('shipped')
  })

  it('a person sees their own votes; a non-admin person cannot update', async () => {
    const { a, tools } = await seeded()
    const listed = (await tools['contribute.list'].handler(humanCtx('ana'), { status: 'all' })) as { proposals: ContributionDto[] }
    expect(listed.proposals.find((p) => p.id === a.id)).toMatchObject({ myVote: 1, own: true })
    await expect(tools['contribute.update'].handler(humanCtx('ben'), { id: a.id, status: 'shipped' })).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('on the central board, lists what every install shared next to this company’s proposals', async () => {
    const f = fixture()
    const own = await shareProposal(f.deps, 'ana', { title: 'Dark mode', kind: 'idea', area: 'everywhere' })
    const shared = [{ installId: 'i-1', remoteId: 'r-1', summary: 'Assign tasks to members', status: 'requested' }] as unknown as HubProposalDto[]
    const asked: (readonly string[])[] = []
    const tools = Object.fromEntries(
      createContributeTools({
        deps: async () => f.deps,
        actor: async (ctx) => ({ id: ctx.principal.id, kind: 'human', canManage: ctx.principal.id !== 'ben' }),
        hub: async () => async (statuses) => {
          asked.push(statuses)
          return shared
        },
      }).map((t) => [t.name, t]),
    )

    const listed = (await tools['contribute.list'].handler(humanCtx('ana'), {})) as { proposals: ContributionDto[]; allInstalls?: HubProposalDto[] }
    expect(listed.proposals.map((p) => p.id)).toEqual([own.id])
    expect(listed.allInstalls).toEqual(shared)
    expect(asked).toEqual([['requested', 'in_progress']])
    // Shipped ones from every install only when named, like the company's own.
    await tools['contribute.list'].handler(humanCtx('ana'), { status: 'shipped' })
    expect(asked.at(-1)).toEqual(['shipped'])

    // Like the "All installs" tab: only people who manage the board see it.
    const plain = (await tools['contribute.list'].handler(humanCtx('ben'), {})) as Record<string, unknown>
    expect('allInstalls' in plain).toBe(false)
  })

  it('on any other install, lists only this company’s proposals', async () => {
    const f = fixture()
    await shareProposal(f.deps, 'ana', { title: 'Dark mode', kind: 'idea', area: 'everywhere' })
    const list = createContributeTools({ deps: async () => f.deps, hub: async () => null }).find((t) => t.name === 'contribute.list')!
    const listed = (await list.handler(agentCtx, {})) as Record<string, unknown>
    expect('allInstalls' in listed).toBe(false)
  })

  it('tells agents shipped and declined only come with an explicit status', () => {
    const list = createContributeTools().find((t) => t.name === 'contribute.list')!
    expect(list.summary).toMatch(/shipped and declined ones come only with an explicit status/)
  })

  it('says what it did in plain words', () => {
    const update = createContributeTools().find((t) => t.name === 'contribute.update')!
    const out = { title: 'Dark mode' } as ContributionDto
    expect(update.activity!({ id: 'x', status: 'in_progress' }, out)).toBe('Marked “Dark mode” in progress')
    expect(update.activity!({ id: 'x', note: 'hi' }, undefined)).toBe('Updated the note on a proposal')
  })

  it('a person proposes an improvement and votes on proposals, as on the board (UI parity); the agent on its own does neither', async () => {
    const { a, tools } = await seeded()
    expect(tools['contribute.propose']).toMatchObject({ auditClass: 'mutate', approvalRisk: 'internal' })
    expect(tools['contribute.vote']).toMatchObject({ auditClass: 'mutate', approvalRisk: 'internal' })
    const made = (await tools['contribute.propose'].handler(humanCtx('ben'), { title: 'Export to CSV', kind: 'idea', area: 'everywhere' })) as ContributionDto
    expect(made).toMatchObject({ title: 'Export to CSV', status: 'requested', own: true, myVote: 1 })
    const voted = (await tools['contribute.vote'].handler(humanCtx('ben'), { id: a.id, direction: -1 })) as ContributionDto
    expect(voted.myVote).toBe(-1)
    await expect(tools['contribute.propose'].handler(agentCtx, { title: 'X', kind: 'idea', area: 'everywhere' })).rejects.toMatchObject({ code: 'forbidden' })
    await expect(tools['contribute.vote'].handler(agentCtx, { id: a.id, direction: 1 })).rejects.toMatchObject({ code: 'forbidden', message: 'A person votes, not the agent on its own.' })
    // A refusal is written in the caller's language (toolLocale).
    await expect(tools['contribute.vote'].handler(humanCtx('ana'), { id: '00000000-0000-4000-8000-999999999999', direction: 1 })).rejects.toMatchObject({ code: 'not_found', message: 'Vorschlag nicht gefunden' })
  })
})
