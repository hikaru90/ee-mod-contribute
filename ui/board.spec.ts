import { describe, expect, it } from 'vitest'
import type { ContributionDto } from '../types'
import { inTab, nextVote, shippedIn, tabCounts } from './board'

const p = (id: string, status: ContributionDto['status']) => ({ id, status }) as ContributionDto

describe('board helpers', () => {
  const all = [p('a', 'requested'), p('b', 'shipped'), p('c', 'requested'), p('d', 'in_progress'), p('e', 'declined')]

  it('splits into tabs in server order and counts them; declined is on no tab', () => {
    expect(inTab(all, 'requested').map((x) => x.id)).toEqual(['a', 'c'])
    expect(tabCounts(all)).toEqual({ requested: 2, in_progress: 1, shipped: 1 })
  })

  it('a second click on the same arrow takes the vote back', () => {
    expect(nextVote(0, 1)).toBe(1)
    expect(nextVote(1, 1)).toBe(0)
    expect(nextVote(1, -1)).toBe(-1)
    expect(nextVote(-1, -1)).toBe(0)
  })

  it("the release a wish shipped in, only when it is shipped and the makers named one", () => {
    const makers = { version: 'v0.5.90', note: null, updatedAt: '2026-11-10T12:00:00Z' }
    expect(shippedIn({ status: 'shipped', makers })).toBe('v0.5.90')
    expect(shippedIn({ status: 'shipped', makers: { ...makers, version: null } })).toBeNull()
    expect(shippedIn({ status: 'shipped', makers: null })).toBeNull()
    // Moved back here after the makers shipped it: no "Shipped in".
    expect(shippedIn({ status: 'in_progress', makers })).toBeNull()
  })
})
