import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { boardData, liveBoardSources } from '../../../board-data'
import { contributeRoute, readJson } from '../../../http'
import { parseListStatus, shareProposal } from '../../../service'

/**
 * The board, most wanted first: `?status=` takes contribute.list's choices — missing or "open" =
 * requested + in progress; shipped and declined only when named ("shipped", "declined", "all").
 * → { proposals, canManage, sharing (managers), hub (managers on the central board, same filter) }.
 */
export const GET: RequestHandler = ({ locals, url, request }) =>
  contributeRoute({ request, locals }, async (userId) =>
    boardData(liveBoardSources, userId, parseListStatus(url.searchParams.get('status') ?? undefined)),
  )

/** Share a proposal with the judge's reading: { title, kind, area } → { proposal }. */
export const POST: RequestHandler = ({ locals, request }) =>
  contributeRoute({ request, locals }, async (userId, d) => {
    const b = await readJson(request)
    return { proposal: await shareProposal(d, userId, { title: b.title, kind: b.kind, area: b.area }) }
  })
