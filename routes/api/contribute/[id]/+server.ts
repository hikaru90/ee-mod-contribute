import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { canManage, contributeRoute, readJson } from '../../../../http'
import { updateProposal } from '../../../../service'

/** Owner/admin: { status?, note? } → { proposal }. */
export const PATCH: RequestHandler = ({ locals, params, request }) =>
  contributeRoute({ request, locals }, async (userId, d) => {
    const b = await readJson(request)
    const actor = { id: userId, kind: 'human' as const, canManage: await canManage(userId) }
    return { proposal: await updateProposal(d, actor, params.id, { status: b.status, note: b.note }) }
  })
