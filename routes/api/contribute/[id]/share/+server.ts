import type { RequestHandler } from 'eigen-sdk/official/ui/types'
import { canManage, contributeRoute } from '../../../../../http'

/**
 * Sharing of one proposal with the central board (owner/admins):
 * GET → "Show what was sent" { sharing, payload, isOnHub, sentAt };
 * DELETE → "Don't share" { sharing } (withdrawn from the hub if it was sent).
 */

const shareDeps = async () => (await import('../../../../../share/live')).shareDeps()

export const GET: RequestHandler = ({ locals, params, request }) =>
  contributeRoute({ request, locals }, async (userId) => {
    const { sentPayload } = await import('../../../../../share/service')
    return sentPayload(await shareDeps(), { id: userId, canManage: await canManage(userId) }, params.id)
  })

export const DELETE: RequestHandler = ({ locals, params, request }) =>
  contributeRoute({ request, locals }, async (userId) => {
    const { dontShare } = await import('../../../../../share/service')
    return { sharing: await dontShare(await shareDeps(), { id: userId, canManage: await canManage(userId) }, params.id) }
  })
