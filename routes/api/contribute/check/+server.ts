import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { contributeRoute, readJson } from '../../../../http'
import { checkProposal } from '../../../../service'

/** The judge's reading of a draft: { title } → { kind, area, duplicateOf }. Creates nothing. */
export const POST: RequestHandler = ({ locals, request }) =>
  contributeRoute({ request, locals }, async (userId, d) => checkProposal(d, userId, (await readJson(request)).title))
