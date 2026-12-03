import { error } from '@sveltejs/kit'
import { OPEN_STATUSES } from '$lib/contribute/types'
import type { PageServerLoad } from '$lib/module-kit/types'
import { boardData, liveBoardSources } from '../../board-data'
import { CONTRIBUTE_DEPENDENCY } from '../../ui/board'

/**
 * The contribute.board embed (plan/phase-module-releases.md §11), placed by the core's /contribute
 * page (that URL stays core: /contribute/modules under it is the module hub's mount). The board of
 * improvements people proposed from the top bar — Requested, In progress, Shipped — with their
 * votes; the owner and admins also move proposals along and leave notes (the agent does the same
 * through the contribute.* tools) and see each proposal's sharing with the central board. On the
 * central board's install (contribute-hub on, port contribute-hub.board), the owner and admins also
 * get "All installs": what every install shared (`hub`; null for everyone else and everywhere else).
 *
 * Only the open proposals load here (requested + in progress), for the hub too: the Shipped tab and
 * the hub's closed proposals are fetched from GET /api/contribute?status=… when someone opens them.
 */
export const load: PageServerLoad = async ({ locals, depends }) => {
  // The host page redirects a signed-out visitor to /login first; this never runs without a person.
  if (!locals.user) throw error(401, 'Sign in to see the Make a wish board.')
  // The board (and the top-bar composer) invalidate(CONTRIBUTE_DEPENDENCY) after a change: this
  // registers on the host page's load (loadEmbed runs in it), which reruns and hands the embed the
  // new board.
  depends(CONTRIBUTE_DEPENDENCY)
  return boardData(liveBoardSources, locals.user.id, OPEN_STATUSES)
}
