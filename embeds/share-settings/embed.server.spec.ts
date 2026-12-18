import type { ShareDeps } from '../../share/service'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { roleMock, deps } = vi.hoisted(() => ({
  roleMock: vi.fn(async (_id: string): Promise<string | null> => 'admin'),
  deps: { current: null as unknown },
}))
vi.mock('../../share/live', () => ({ shareDeps: async () => deps.current }))

import { bindPageActions, bindPageHost, type PageReportContext } from 'eigen-sdk/official'
import { HUB_NOT_CONFIGURED } from '../../share/hub'
import { memoryInstallKeyStore } from '../../share/identity'
import { fixture } from '../../test-fixtures'
import { bindTestReaderLocale } from 'eigen-sdk/official/test-kernel'
import { actions, load } from './+embed.server'

bindTestReaderLocale('en', { people: { 'u-de': 'de' } })

/** The SDK page host as the core binds it (official-sdk.ts), in miniature: the member's role, the error shapes. */
const report = (error: string, ctx: Omit<PageReportContext, 'plain'>) => ({
  error,
  agent: { attempted: ctx.attempted, ...(ctx.input !== undefined ? { input: ctx.input } : {}), nextSteps: [...(ctx.nextSteps ?? [])] },
})
bindPageHost({
  member: async (id) => {
    const role = await roleMock(id)
    if (role !== 'owner' && role !== 'admin' && role !== 'member') return null
    return { id, role, roles: [], admin: role !== 'member' }
  },
  run: async () => {
    throw new Error('no registry in this spec')
  },
  errorReport: (err, ctx) => report(ctx.plain ? ctx.plain(err) : 'Something went wrong.', ctx),
})
bindPageActions({
  runAsClick: async () => {
    throw new Error('this embed runs no click as approval')
  },
  runAsPerson: async () => {
    throw new Error('this embed runs no tool as a person')
  },
  refusalReport: (error, ctx) => report(error, ctx),
})

function shareDeps(): ShareDeps {
  const f = fixture()
  return {
    share: f.share,
    contributions: f.store,
    keys: memoryInstallKeyStore(),
    hub: () => ({ ok: false, reason: 'not_configured', message: HUB_NOT_CONFIGURED }),
    transport: () => async () => {
      throw new Error('no hub in this spec')
    },
    scrub: async () => {
      throw new Error('no scrub in this spec')
    },
    appVersion: '0.5.9',
    companyName: async () => 'Acme Robotics',
    now: f.now,
    providerReady: async () => true,
  }
}

function ev(form?: FormData, user: { id: string } | null = { id: 'u-admin' }) {
  return {
    locals: { user },
    url: new URL('http://x/settings/company'),
    params: {},
    request: new Request('http://x/_embed/contribute/share-settings', { method: 'POST', body: form ?? new FormData() }),
  } as never
}

const sharingForm = (enabled: string, withdraw = false) => {
  const f = new FormData()
  f.set('enabled', enabled)
  if (withdraw) f.set('withdraw', 'on')
  return f
}

describe('contribute.share-settings embed (Settings → Company, plan/contribute-phone-home.md §5)', () => {
  beforeEach(() => {
    roleMock.mockResolvedValue('admin')
    deps.current = shareDeps()
  })

  it('sharing with the makers: the owner sees the status and switches it; an admin neither sees nor switches it', async () => {
    const status = async () => ((await load(ev())) as { status: unknown }).status
    expect(await status()).toBeNull()
    expect(await actions.setSharing!(ev(sharingForm('off')))).toMatchObject({
      status: 403,
      data: {
        action: 'setSharing',
        error: expect.stringContaining('only the owner'),
        agent: {
          input: { enabled: false, withdraw: false },
          nextSteps: expect.arrayContaining([expect.stringContaining('ContributeError code "forbidden"')]),
        },
      },
    })
    roleMock.mockResolvedValue('owner')
    expect(await status()).toMatchObject({ enabled: true, notConfigured: HUB_NOT_CONFIGURED, waiting: 0 })
    expect(await actions.setSharing!(ev(sharingForm('off')))).toEqual({ action: 'setSharing', ok: true })
    expect(((await status()) as { enabled: boolean }).enabled).toBe(false)
    expect(await actions.setSharing!(ev(sharingForm('maybe')))).toMatchObject({ status: 400 })
    expect(await actions.setSharing!(ev(sharingForm('on', true)))).toMatchObject({
      status: 400,
      data: { error: expect.stringContaining('withdraw') },
    })
    expect(await actions.setSharing!(ev(sharingForm('on')))).toEqual({ action: 'setSharing', ok: true })
  })

  it.each(['member', null])('a %s gets 403 — the card and the switch', async (role) => {
    roleMock.mockResolvedValue(role)
    await expect(load(ev())).rejects.toMatchObject({ status: 403 })
    await expect(actions.setSharing!(ev(sharingForm('off')))).rejects.toMatchObject({ status: 403, body: { message: 'Only the owner or an admin can change the company name and logo.' } })
    await expect(load(ev(undefined, { id: 'u-de' }))).rejects.toMatchObject({ status: 403, body: { message: 'Nur die Inhaberin oder der Inhaber oder ein Admin kann Firmenname und Logo ändern.' } })
  })
})
