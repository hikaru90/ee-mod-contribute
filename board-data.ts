import type { HubLister } from './context'
import type { ContributeDeps } from './service'
import type { ShareItemView } from './share/service'
import type { HubProposalDto } from '$lib/contribute/hub-types'
import type { ContributionDto, ContributionStatus } from '$lib/contribute/types'
import { listProposals } from './service'

/**
 * What the /contribute board reads, in the statuses asked for: the company's proposals, whether
 * this person manages the board, each proposal's sharing (managers only) and — on the central
 * board's install, for managers — what every install shared (`hub`). The embed's first load asks
 * for the open ones (requested + in progress); the Shipped tab and the hub's closed proposals ask
 * GET /api/contribute?status=… when someone opens them. Same filter as contribute.list.
 */
export type BoardData = {
  proposals: ContributionDto[]
  canManage: boolean
  sharing: Record<string, ShareItemView> | null
  hub: HubProposalDto[] | null
}

export type BoardSources = {
  deps: () => Promise<ContributeDeps>
  canManage: (userId: string) => Promise<boolean>
  sharing: (ids: readonly string[]) => Promise<Record<string, ShareItemView>>
  hub: () => Promise<HubLister | null>
}

export async function boardData(src: BoardSources, userId: string, statuses: readonly ContributionStatus[]): Promise<BoardData> {
  const [proposals, manage] = await Promise.all([listProposals(await src.deps(), userId, statuses), src.canManage(userId)])
  if (!manage) return { proposals, canManage: false, sharing: null, hub: null }
  const [sharing, list] = await Promise.all([src.sharing(proposals.map((p) => p.id)), src.hub()])
  return { proposals, canManage: true, sharing, hub: list === null ? null : await list(statuses) }
}

/** The live sources: the app's store, the admin check, the sharing outbox and port contribute-hub.board. */
export const liveBoardSources: BoardSources = {
  deps: async () => (await import('./live')).contributeDeps(),
  canManage: async (userId) => (await import('./http')).canManage(userId),
  sharing: async (ids) => {
    const [{ shareDeps }, { sharingStates }] = await Promise.all([import('./share/live'), import('./share/service')])
    return sharingStates(await shareDeps(), ids)
  },
  hub: async () => (await import('./context')).liveHub(),
}
