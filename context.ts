import { authOf, toolErrorCode, type ContributeHubBoard, type OfficialModuleContext } from 'eigen-sdk/official'
import type { ContributionStatus, HubProposalDto } from './types'

/**
 * The module context the module host gives Contribute (plan/phase-module-repos.md R3), bound by
 * official.ts (tools, ports and start all get the same one), and what Contribute reads through it.
 * Route files and embeds get a request event, not a context: they read it here (loaded() throws
 * until the host registered the module).
 */
let context: OfficialModuleContext | null = null

export function bindContributeContext(ctx: OfficialModuleContext): void {
  context = ctx
}

export function contributeContext(): OfficialModuleContext {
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
    board = await contributeContext().ports.get<ContributeHubBoard>(CONTRIBUTE_HUB_BOARD_PORT)
  } catch (err) {
    // The host's KernelError is not this bundle's class: a refusal is recognised by name and code.
    if (toolErrorCode(err) === 'port_unavailable') return null
    throw err
  }
  return (statuses) => board.list(statuses)
}

/** Owner and admins manage the board (status, note); null role = no member. */
export async function isAdmin(userId: string): Promise<boolean> {
  const role = await authOf(contributeContext()).roleOf(userId)
  return role === 'owner' || role === 'admin'
}
