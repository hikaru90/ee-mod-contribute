import type { HubProposalDto } from '$lib/contribute/hub-types'
import type { ContributionStatus } from '$lib/contribute/types'
import { KernelError } from '$lib/kernel/errors'
import type { OfficialModuleContext } from '$lib/module-host/context'
import type { ContributeHubBoard } from '$lib/ports/contribute-hub'

/**
 * The module context the module host gives Contribute (plan/phase-module-releases.md §11), bound by
 * official.ts (tools, ports and start all get the same one), and what Contribute reads through it.
 */
let context: OfficialModuleContext | null = null

export function bindContributeContext(ctx: OfficialModuleContext): void {
  context = ctx
}

function ctx(): OfficialModuleContext {
  if (!context)
    throw new Error('Contribute is not loaded: its module context is bound when the module host registers it (official.ts)')
  return context
}

/** Lists the central board's proposals, or null when this install is not the central board. */
export type HubLister = (statuses: readonly ContributionStatus[]) => Promise<HubProposalDto[]>

export const CONTRIBUTE_HUB_BOARD_PORT = 'contribute-hub.board'

/**
 * The central board's lister, looked up now through port contribute-hub.board; null when this
 * install is not the central board (contribute-hub switched off or not there: port_unavailable).
 */
export async function liveHub(): Promise<HubLister | null> {
  let board: ContributeHubBoard
  try {
    board = await ctx().ports.get<ContributeHubBoard>(CONTRIBUTE_HUB_BOARD_PORT)
  } catch (err) {
    if (err instanceof KernelError && err.code === 'port_unavailable') return null
    throw err
  }
  return (statuses) => board.list(statuses)
}
