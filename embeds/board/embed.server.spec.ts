import { describe, expect, it, vi } from 'vitest'

const { boardData } = vi.hoisted(() => ({
  boardData: vi.fn(async () => ({ proposals: [], canManage: false, sharing: null, hub: null })),
}))
vi.mock('../../board-data', () => ({ boardData, liveBoardSources: { live: true } }))

import { CONTRIBUTE_DEPENDENCY } from '../../ui/board'
import { load } from './+embed.server'

describe('contribute.board embed load', () => {
  it('depends on CONTRIBUTE_DEPENDENCY and loads only the open proposals (shipped waits for its tab)', async () => {
    const depends = vi.fn()
    const data = await load({
      locals: { user: { id: 'u-member' } },
      url: new URL('http://x/contribute'),
      params: {},
      parent: async () => ({}),
      depends,
    } as never)
    expect(depends).toHaveBeenCalledWith(CONTRIBUTE_DEPENDENCY)
    expect(data).toEqual({ proposals: [], canManage: false, sharing: null, hub: null })
    expect(boardData).toHaveBeenCalledWith({ live: true }, 'u-member', ['requested', 'in_progress'])
  })
})
