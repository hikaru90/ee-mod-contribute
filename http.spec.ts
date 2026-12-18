import { describe, expect, it } from 'vitest'
import { ContributeError } from './errors'
import { contributeRoute, readJson } from './http'
import { fixture } from './test-fixtures'
import { bindTestReaderLocale } from 'eigen-sdk/official/test-kernel'

bindTestReaderLocale('en', { people: { ben: 'de' } })
const ev = (user: { id: string } | null) => ({ request: new Request('http://x/api/contribute'), locals: { user } })

const live = async () => fixture().deps

describe('contributeRoute', () => {
  it('401 without a signed-in person', async () => {
    const res = await contributeRoute(ev(null), async () => ({}), live)
    expect(res.status).toBe(401)
    expect(await res.json()).toEqual({ error: 'sign in first' })
  })

  it('answers in the reader’s language (readerLocale)', async () => {
    const res = await contributeRoute(ev({ id: 'ben' }), async () => {
      throw new ContributeError('not_found', 'contribute_err_not_found')
    }, live)
    expect(await res.json()).toEqual({ error: 'Vorschlag nicht gefunden', code: 'not_found' })
  })

  it('maps ContributeError codes to statuses and passes results through as JSON', async () => {
    const codes = { invalid: 400, forbidden: 403, not_found: 404, conflict: 409, upstream: 502 } as const
    for (const [code, status] of Object.entries(codes)) {
      const res = await contributeRoute(ev({ id: 'ana' }), async () => {
        throw new ContributeError(code as keyof typeof codes, 'contribute_err_not_found')
      }, live)
      expect(res.status).toBe(status)
      expect(await res.json()).toEqual({ error: 'proposal not found', code })
    }
    const ok = await contributeRoute(ev({ id: 'ana' }), async (userId) => ({ userId }), live)
    expect(await ok.json()).toEqual({ userId: 'ana' })
  })

  it('an unexpected error (e.g. no AI provider) is a 500 with its message', async () => {
    const res = await contributeRoute(ev({ id: 'ana' }), async () => {
      throw new Error('No AI provider is set up')
    }, live)
    expect(res.status).toBe(500)
    expect(await res.json()).toEqual({ error: 'No AI provider is set up' })
  })

  it('readJson refuses non-objects', async () => {
    await expect(readJson(new Request('http://x', { method: 'POST', body: '[1]' }))).rejects.toThrow(/JSON object/)
    await expect(readJson(new Request('http://x', { method: 'POST', body: 'nope' }))).rejects.toThrow(/JSON object/)
    expect(await readJson(new Request('http://x', { method: 'POST', body: '{"a":1}' }))).toEqual({ a: 1 })
  })
})
