import { error } from '@sveltejs/kit'
import { CONTRIBUTION_STATUSES } from '$lib/contribute/types'
import type { PageServerLoad } from '$lib/module-kit/types'
import { liveHub } from '../../context'
import { canManage } from '../../http'
import { listProposals } from '../../service'
import { sharingStates, type ShareItemView } from '../../share/service'
import { CONTRIBUTE_DEPENDENCY } from '../../ui/board'

/**
 * The contribute.board embed (plan/phase-module-releases.md §11), placed by the core's /contribute
 * page (that URL stays core: /contribute/modules under it is the module hub's mount). The board of
 * improvements people proposed from the top bar — Requested, In progress, Shipped — with their
 * votes; the owner and admins also move proposals along and leave notes (the agent does the same
 * through the contribute.* tools) and see each proposal's sharing with the central board. On the
 * central board's install (contribute-hub on, port contribute-hub.board), the owner and admins also
 * get "All installs": what every install shared (`hub`; null for everyone else and everywhere else).
 */
export const load: PageServerLoad = async ({ locals, depends }) => {
  // The host page redirects a signed-out visitor to /login first; this never runs without a person.
  if (!locals.user) throw error(401, 'Sign in to see the Make a wish board.')
  // The board (and the top-bar composer) invalidate(CONTRIBUTE_DEPENDENCY) after a change: this
  // registers on the host page's load (loadEmbed runs in it), which reruns and hands the embed the
  // new board.
  depends(CONTRIBUTE_DEPENDENCY)
  const { contributeDeps } = await import('../../live')
  const [proposals, manage] = await Promise.all([listProposals(await contributeDeps(), locals.user.id), canManage(locals.user.id)])
  // The owner and admins see each proposal's sharing with the central board.
  let sharing: Record<string, ShareItemView> | null = null
  if (manage) {
    const { shareDeps } = await import('../../share/live')
    sharing = await sharingStates(await shareDeps(), proposals.map((p) => p.id))
  }
  return { proposals, canManage: manage, sharing, hub: manage ? await hubProposals() : null }
}

async function hubProposals() {
  const list = await liveHub()
  return list === null ? null : list(CONTRIBUTION_STATUSES)
}
