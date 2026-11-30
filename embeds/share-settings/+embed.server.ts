import { fail } from '@sveltejs/kit'
import type { Actions, PageServerLoad } from '$lib/module-kit/types'
import { requireCapability } from '$lib/server/auth/require-capability'
import { errorReport, refusalReport } from '$lib/server/errors/report'
import { ContributeError } from '../../errors'
import { setSharing, shareStatus } from '../../share/service'

/**
 * The contribute.share-settings embed (plan/phase-module-releases.md §11; plan/contribute-phone-home.md
 * §5): the card in the core's Settings → Company where the owner decides whether proposals from the
 * Make a wish board are shared with the eigenEnterprise makers — on by default, the exact field
 * list, and where sending stands. Owner only (`status` is null for an admin: nothing renders).
 */

const REASON = 'Only the owner or an admin can change the company name and logo.'
const ATTEMPTED = 'Turning sharing of Make a wish wishes with the makers on or off (Settings → Company)'
const WHERE = 'setSharing (modules/contribute/share/service.ts)'

const shareDeps = async () => (await import('../../share/live')).shareDeps()

export const load: PageServerLoad = async ({ locals }) => {
  const { role } = await requireCapability(locals, 'company.manage', REASON)
  return { status: role === 'owner' ? await shareStatus(await shareDeps()) : null }
}

export const actions: Actions = {
  setSharing: async ({ locals, request }) => {
    const { user, role } = await requireCapability(locals, 'company.manage', REASON)
    const form = await request.formData()
    const enabled = form.get('enabled')
    if (enabled !== 'on' && enabled !== 'off')
      return fail(400, {
        action: 'setSharing',
        ...refusalReport('Choose on or off.', {
          attempted: ATTEMPTED,
          input: { enabled },
          nextSteps: [`${WHERE} refused the request before anything was saved; the sentence says why.`],
        }),
      })
    const input = { enabled: enabled === 'on', withdraw: form.get('withdraw') === 'on' }
    try {
      await setSharing(await shareDeps(), { id: user.id, isOwner: role === 'owner' }, input)
    } catch (err) {
      if (err instanceof ContributeError) {
        console.error('[settings/company] setSharing failed', err)
        return fail(err.code === 'forbidden' ? 403 : err.code === 'invalid' ? 400 : 502, {
          action: 'setSharing',
          ...errorReport(err, {
            attempted: ATTEMPTED,
            input,
            plain: () => err.message,
            nextSteps: [
              `${WHERE} failed with ContributeError code "${err.code}" (forbidden: not the owner; invalid: bad input; anything else: the central board did not answer as expected).`,
            ],
          }),
        })
      }
      throw err
    }
    return { action: 'setSharing', ok: true }
  },
}
