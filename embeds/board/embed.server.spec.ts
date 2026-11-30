import { describe, expect, it, vi } from 'vitest'

vi.mock('../../live', () => ({ contributeDeps: async () => ({}) }))
vi.mock('../../http', () => ({ canManage: async () => false }))
vi.mock('../../service', () => ({ listProposals: async () => [] }))
vi.mock('../../context', () => ({ liveHub: async () => null }))

import { CONTRIBUTE_DEPENDENCY } from '../../ui/board'
import { load } from './+embed.server'

describe('contribute.board embed load', () => {
  it("depends on CONTRIBUTE_DEPENDENCY, so the board's invalidate(CONTRIBUTE_DEPENDENCY) after a change reruns it", async () => {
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
  })
})
