import { describe, expect, it, vi } from 'vitest'

const { boardData } = vi.hoisted(() => ({
  boardData: vi.fn(async (_src: unknown, _userId: string, statuses: readonly string[]) => ({
    proposals: [],
    canManage: false,
    sharing: null,
    hub: null,
    statuses,
  })),
}))
vi.mock('../../../board-data', () => ({ boardData, liveBoardSources: {} }))
vi.mock('../../../live', () => ({ contributeDeps: async () => ({}) }))

import { bindTestReaderLocale } from 'eigen-sdk/official/test-kernel'
import { GET } from './+server'

bindTestReaderLocale('en')

const get = (query: string, user: { id: string } | null = { id: 'ana' }) =>
  GET({ request: new Request('http://x/api/contribute'), locals: { user }, url: new URL(`http://x/api/contribute${query}`) } as never) as Promise<Response>

describe('GET /api/contribute', () => {
  it('defaults to the open proposals (requested + in progress)', async () => {
    const res = await get('')
    expect(res.status).toBe(200)
    expect((await res.json()).statuses).toEqual(['requested', 'in_progress'])
  })

  it('shipped and declined only when named', async () => {
    expect((await (await get('?status=shipped')).json()).statuses).toEqual(['shipped'])
    expect((await (await get('?status=declined')).json()).statuses).toEqual(['declined'])
    expect((await (await get('?status=all')).json()).statuses).toEqual(['requested', 'in_progress', 'shipped', 'declined'])
  })

  it('an unknown status is a 400 naming the choices; signed out is a 401', async () => {
    const bad = await get('?status=done')
    expect(bad.status).toBe(400)
    expect((await bad.json()).error).toMatch(/status must be one of/)
    expect((await get('', null)).status).toBe(401)
  })
})
