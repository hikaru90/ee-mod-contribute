import type { ContributeDeps } from './service'
import { json } from '@sveltejs/kit'
import { readerLocale } from 'eigen-sdk/official'
import { contributeMessages } from './messages'
import { ContributeError, ERROR_STATUS } from './errors'

/**
 * Shared plumbing for /api/contribute/*: signed-in only, the live deps, and
 * ContributeError → HTTP status, written in the reader's language (readerLocale). Anything else (the gateway's own errors —
 * no AI provider, no credits) is a 500 with its message, logged.
 */
export async function contributeRoute(
  event: { request: Request; locals: { user?: { id: string } | null } },
  run: (userId: string, deps: ContributeDeps) => Promise<unknown>,
  live: () => Promise<ContributeDeps> = async () => (await import('./live')).contributeDeps(),
): Promise<Response> {
  const user = event.locals.user
  if (!user) return json({ error: contributeMessages.t('contribute_err_sign_in', await readerLocale(event)) }, { status: 401 })
  try {
    const out = await run(user.id, await live())
    return out instanceof Response ? out : json(out ?? { ok: true })
  } catch (err) {
    if (err instanceof ContributeError) return json({ error: err.in(await readerLocale(event)).message, code: err.code }, { status: ERROR_STATUS[err.code] })
    console.error('[contribute] request failed', err)
    return json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 })
  }
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
  let body: unknown
  try {
    body = await request.json()
  } catch {
    throw new ContributeError('invalid', 'contribute_err_json_body')
  }
  if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>
  throw new ContributeError('invalid', 'contribute_err_json_body')
}

/** Owner and admins manage the board (status, note). */
export async function canManage(userId: string): Promise<boolean> {
  return (await import('./context')).isAdmin(userId)
}
