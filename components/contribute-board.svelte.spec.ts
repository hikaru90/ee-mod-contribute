import type { SentView, ShareItemView } from '../share/service'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from 'vitest-browser-svelte'
import { page } from 'vitest/browser'
import type { ContributionDto } from '../types'
import ContributeBoard from './contribute-board.svelte'

const locale = vi.hoisted(() => ({ current: 'en' as 'en' | 'de' }))
// The UI language the module's strings read (the core's paraglide locale in the app).
vi.mock('eigen-sdk/official/ui/locale', () => ({ uiLocale: () => locale.current }))
const setLocale = (l: 'en' | 'de', _opts?: { reload: boolean }) => {
  locale.current = l
}

const dto = (over: Partial<ContributionDto>): ContributionDto => ({
  id: 'p1',
  title: 'Dark mode',
  kind: 'idea',
  area: 'everywhere',
  status: 'requested',
  score: 3,
  myVote: 0,
  own: false,
  authorId: 'ana',
  authorName: 'Ana Lind',
  note: null,
  createdAt: '2026-11-01T10:00:00Z',
  updatedAt: '2026-11-01T10:00:00Z',
  shippedAt: null,
  makers: null,
  ...over,
})

/** What the page loads: the open proposals only (requested + in progress). */
const proposals = [
  dto({ id: 'a', title: 'Dark mode', score: 3 }),
  dto({ id: 'b', title: 'Typo on login', kind: 'polish', area: 'settings', score: 1, own: true, myVote: 1 }),
  dto({ id: 'c', title: 'Search in Drive', status: 'in_progress', note: 'Picked up — building it now.' }),
]
const shippedOne = dto({ id: 'd', title: 'Faster sign-in', status: 'shipped', shippedAt: '2026-11-05T10:00:00Z' })
const listShipped = () => vi.fn(async () => ({ proposals: [shippedOne], canManage: false, sharing: null, hub: null }))

describe('contribute-board.svelte', () => {
  // The board remembers its tab and view per browser (owner 2026-12-21): every test starts fresh.
  beforeEach(() => localStorage.clear())

  it('shows the tabs with counts and the requested proposals first; Shipped loads only when its tab opens', async () => {
    const list = listShipped()
    render(ContributeBoard, { proposals, canManage: false, sharing: null, client: { vote: vi.fn(), update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list }, onchanged: vi.fn(async () => {}) })
    await expect.element(page.getByTestId('contribute-tab-requested')).toHaveTextContent('Requested 2')
    await expect.element(page.getByTestId('contribute-tab-in_progress')).toHaveTextContent('In progress 1')
    // No count for Shipped before it is asked for: nothing shipped came with the page.
    await expect.element(page.getByTestId('contribute-tab-shipped')).toHaveTextContent(/^\s*Shipped\s*$/)
    expect(page.getByTestId('contribute-row').elements()).toHaveLength(2)
    await expect.element(page.getByText('Polish · Settings · you')).toBeInTheDocument()
    await page.getByTestId('contribute-tab-in_progress').click()
    await expect.element(page.getByTestId('contribute-note')).toHaveTextContent('Picked up — building it now.')
    expect(list).not.toHaveBeenCalled()
    await page.getByTestId('contribute-tab-shipped').click()
    expect(list).toHaveBeenCalledWith('shipped')
    await expect.element(page.getByText('Faster sign-in')).toBeInTheDocument()
    await expect.element(page.getByTestId('contribute-tab-shipped')).toHaveTextContent('Shipped 1')
    await expect.element(page.getByRole('button', { name: 'Want this' })).toBeDisabled()
    expect(page.getByLabelText('Status').elements()).toHaveLength(0)
    // Opening the tab again does not ask twice.
    await page.getByTestId('contribute-tab-requested').click()
    await page.getByTestId('contribute-tab-shipped').click()
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('a change made while Shipped is loaded reloads the open board and the shipped list', async () => {
    const list = listShipped()
    const update = vi.fn(async (id: string) => dto({ id, status: 'requested' }))
    const onchanged = vi.fn(async () => {})
    render(ContributeBoard, { proposals, canManage: true, sharing: null, client: { vote: vi.fn(), update, sentPayload: vi.fn(), dontShare: vi.fn(), list }, onchanged })
    await page.getByTestId('contribute-tab-shipped').click()
    await expect.element(page.getByText('Faster sign-in')).toBeInTheDocument()
    await page.getByLabelText('Status').first().selectOptions('Requested')
    expect(update).toHaveBeenCalledWith('d', { status: 'requested' })
    expect(onchanged).toHaveBeenCalled()
    await expect.poll(() => list.mock.calls.length).toBe(2)
  })

  it('a failed Shipped load says why', async () => {
    const list = vi.fn(async () => {
      throw new Error('sign in first')
    })
    render(ContributeBoard, { proposals, canManage: false, sharing: null, client: { vote: vi.fn(), update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list }, onchanged: vi.fn(async () => {}) })
    await page.getByTestId('contribute-tab-shipped').click()
    await expect.element(page.getByRole('alert')).toHaveTextContent('sign in first')
  })

  it("a wish the eigenEnterprise makers shipped says the release, and their note shows (pulled from the central board)", async () => {
    const makers = { version: 'v0.5.90', note: 'Thanks — it is in.', updatedAt: '2026-11-06T10:00:00Z' }
    const shippedByMakers = dto({ id: 'e', title: 'CSV export', status: 'shipped', shippedAt: '2026-11-06T10:00:00Z', makers })
    const list = vi.fn(async () => ({ proposals: [shippedByMakers, shippedOne], canManage: false, sharing: null, hub: null }))
    render(ContributeBoard, { proposals, canManage: false, sharing: null, client: { vote: vi.fn(), update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list }, onchanged: vi.fn(async () => {}) })
    await page.getByTestId('contribute-tab-shipped').click()
    await expect.element(page.getByTestId('contribute-shipped-in')).toHaveTextContent('Shipped in v0.5.90')
    // Only the one with a release from the makers; the other reads plain Shipped.
    expect(page.getByTestId('contribute-shipped-in').elements()).toHaveLength(1)
    await expect.element(page.getByTestId('contribute-makers-note')).toHaveTextContent('From the eigenEnterprise makers: Thanks — it is in.')
  })

  it('…and in German', async () => {
    setLocale('de')
    try {
      const shippedByMakers = dto({ id: 'e', status: 'shipped', shippedAt: '2026-11-06T10:00:00Z', makers: { version: 'v0.5.90', note: 'Ist drin.', updatedAt: '2026-11-06T10:00:00Z' } })
      const list = vi.fn(async () => ({ proposals: [shippedByMakers], canManage: false, sharing: null, hub: null }))
      render(ContributeBoard, { proposals, canManage: false, sharing: null, client: { vote: vi.fn(), update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list }, onchanged: vi.fn(async () => {}) })
      await page.getByTestId('contribute-tab-shipped').click()
      await expect.element(page.getByTestId('contribute-shipped-in')).toHaveTextContent('Ausgeliefert in v0.5.90')
      await expect.element(page.getByTestId('contribute-makers-note')).toHaveTextContent('Von den eigenEnterprise-Machern: Ist drin.')
    } finally {
      setLocale('en')
    }
  })

  it('the makers’ release shows under the status for the owner/admins too', async () => {
    const shippedByMakers = dto({ id: 'e', status: 'shipped', shippedAt: '2026-11-06T10:00:00Z', makers: { version: 'v0.5.90', note: null, updatedAt: '2026-11-06T10:00:00Z' } })
    const list = vi.fn(async () => ({ proposals: [shippedByMakers], canManage: true, sharing: null, hub: null }))
    render(ContributeBoard, { proposals, canManage: true, sharing: null, client: { vote: vi.fn(), update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list }, onchanged: vi.fn(async () => {}) })
    await page.getByTestId('contribute-tab-shipped').click()
    await expect.element(page.getByTestId('contribute-shipped-in')).toHaveTextContent('Shipped in v0.5.90')
    expect(page.getByTestId('contribute-makers-note').elements()).toHaveLength(0)
  })

  it('votes, takes a vote back, and reloads the board', async () => {
    const vote = vi.fn(async (id: string, direction: -1 | 0 | 1) => dto({ id, title: 'Dark mode', score: 3 + direction, myVote: direction }))
    const onchanged = vi.fn(async () => {})
    render(ContributeBoard, { proposals, canManage: false, sharing: null, client: { vote, update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list: vi.fn() }, onchanged })
    await page.getByRole('button', { name: 'Want this' }).first().click()
    expect(vote).toHaveBeenCalledWith('a', 1)
    expect(onchanged).toHaveBeenCalled()
    // b is the person's own (+1): clicking up again takes it back
    await page.getByRole('button', { name: 'Want this' }).nth(1).click()
    expect(vote).toHaveBeenLastCalledWith('b', 0)
  })

  it('the vote says what it does in words, its count beside it, and shows my choice (wish 628e00f8)', async () => {
    render(ContributeBoard, { proposals, canManage: false, sharing: null, client: { vote: vi.fn(), update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list: vi.fn() }, onchanged: vi.fn(async () => {}) })
    const want = page.getByRole('button', { name: 'Want this' })
    await expect.element(want.first()).toHaveTextContent('Want this')
    await expect.element(page.getByTestId('contribute-score').first()).toHaveTextContent('3')
    await expect.element(want.first()).toHaveAttribute('aria-pressed', 'false')
    await expect.element(want.nth(1)).toHaveAttribute('aria-pressed', 'true')
    await expect.element(page.getByRole('button', { name: 'Don’t need this' }).first()).toHaveTextContent('Don’t need this')
  })

  it('the makers move a proposal along and leave a note', async () => {
    const update = vi.fn(async (id: string, patch: { status?: ContributionDto['status']; note?: string | null }) =>
      dto({ id, status: patch.status ?? 'requested', note: patch.note ?? null }),
    )
    render(ContributeBoard, { proposals, canManage: true, sharing: null, client: { vote: vi.fn(), update, sentPayload: vi.fn(), dontShare: vi.fn(), list: vi.fn() }, onchanged: vi.fn(async () => {}) })
    await page.getByLabelText('Status').first().selectOptions('In progress')
    expect(update).toHaveBeenCalledWith('a', { status: 'in_progress' })
    // the reload brings back the server's truth (unchanged props here): a is still Requested
    await page.getByRole('button', { name: 'Add a note' }).nth(1).click()
    await page.getByLabelText('Note').fill('We are on it')
    await page.getByRole('button', { name: 'Save note' }).click()
    expect(update).toHaveBeenLastCalledWith('b', { note: 'We are on it' })
  })

  it('a failed vote says why', async () => {
    const vote = vi.fn(async () => {
      throw new Error('this proposal has shipped — voting is closed')
    })
    render(ContributeBoard, { proposals, canManage: false, sharing: null, client: { vote, update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list: vi.fn() }, onchanged: vi.fn(async () => {}) })
    await page.getByRole('button', { name: 'Don’t need this' }).first().click()
    await expect.element(page.getByRole('alert')).toHaveTextContent('voting is closed')
  })

  it('the owner/admins see each proposal\'s sharing, the exact payload, and can stop one', async () => {
    const view = (state: ShareItemView['state'], over: Partial<ShareItemView> = {}): ShareItemView => ({ state, error: null, withdrawing: false, ...over })
    const sharing = { a: view('shared'), b: view('failed', { error: 'The central board answered HTTP 422' }), c: view('waiting'), d: view('not_shared') }
    const payload = { v: 1 as const, remote_id: 'a', summary: 'Dark theme for the whole app.', language: 'en', kind: 'idea' as const, area: 'everywhere' as const, status: 'requested' as const, score: 3, app_version: '0.5.9', created_day: '2026-11-01', shipped_day: null }
    const sentPayload = vi.fn(async (): Promise<SentView> => ({ sharing: view('shared'), payload, isOnHub: true, sentAt: '2026-11-01T10:00:00Z' }))
    const dontShare = vi.fn(async () => view('not_shared', { withdrawing: true }))
    const onchanged = vi.fn(async () => {})
    render(ContributeBoard, { proposals, canManage: true, sharing, client: { vote: vi.fn(), update: vi.fn(), sentPayload, dontShare, list: vi.fn() }, onchanged })
    const states = page.getByTestId('contribute-share-state')
    await expect.element(states.first()).toHaveTextContent('Shared')
    await expect.element(states.nth(1)).toHaveTextContent('Failed')
    await expect.element(page.getByTestId('contribute-share-error')).toHaveTextContent('HTTP 422')

    await page.getByRole('button', { name: 'Show what was sent' }).first().click()
    expect(sentPayload).toHaveBeenCalledWith('a')
    await expect.element(page.getByTestId('contribute-sent')).toHaveTextContent('Exactly what the eigenEnterprise makers have')
    expect(JSON.parse(page.getByTestId('contribute-sent-payload').element().textContent!)).toEqual(payload)
    await page.getByRole('button', { name: 'Hide what was sent' }).click()
    expect(page.getByTestId('contribute-sent').elements()).toHaveLength(0)

    await page.getByRole('button', { name: "Don't share" }).first().click()
    expect(dontShare).toHaveBeenCalledWith('a')
    expect(onchanged).toHaveBeenCalled()
  })

  it('people who do not manage the board see no sharing', async () => {
    render(ContributeBoard, { proposals, canManage: false, sharing: null, client: { vote: vi.fn(), update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list: vi.fn() }, onchanged: vi.fn(async () => {}) })
    await expect.element(page.getByTestId('contribute-tab-requested')).toBeInTheDocument()
    expect(page.getByTestId('contribute-sharing').elements()).toHaveLength(0)
  })

  describe('Make a wish (board bcd930e2, 3786cf54)', () => {
    afterEach(() => setLocale('en', { reload: false }))
    const client = { vote: vi.fn(), update: vi.fn(), sentPayload: vi.fn(), dontShare: vi.fn(), list: vi.fn() }

    it('an empty board points to Make a wish at the top right', async () => {
      render(ContributeBoard, { proposals: [], canManage: false, sharing: null, client, onchanged: vi.fn(async () => {}) })
      await expect.element(page.getByRole('tablist', { name: 'Wishes' })).toBeInTheDocument()
      await expect.element(page.getByText('No wishes yet. Use Make a wish at the top right to propose an improvement.')).toBeInTheDocument()
    })

    it('speaks German: tabs, kind and area, the empty state', async () => {
      setLocale('de', { reload: false })
      render(ContributeBoard, { proposals, canManage: false, sharing: null, client, onchanged: vi.fn(async () => {}) })
      await expect.element(page.getByTestId('contribute-tab-requested')).toHaveTextContent('Gewünscht 2')
      await expect.element(page.getByTestId('contribute-tab-in_progress')).toHaveTextContent('In Arbeit 1')
      await expect.element(page.getByText('Feinschliff · Einstellungen · du', { exact: false })).toBeInTheDocument()
      await expect.element(page.getByRole('button', { name: 'Will ich' }).first()).toBeInTheDocument()
      await expect.element(page.getByRole('button', { name: 'Brauche ich nicht' }).first()).toBeInTheDocument()
    })
  })
})
