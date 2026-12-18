import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { contributeRoute, readJson } from '../../../../../http'
import { voteProposal } from '../../../../../service'

/** { direction: -1 | 0 | 1 } → { proposal }. */
export const POST: RequestHandler = ({ locals, params, request }) =>
  contributeRoute({ request, locals }, async (userId, d) => ({
    proposal: await voteProposal(d, userId, params.id, (await readJson(request)).direction),
  }))
