import type { OfficialModuleManifestFull } from 'eigen-sdk/official'

export const CONTRIBUTE_MODULE_ID = 'contribute'

/** The agent's hands on the board: read what people asked for, pick it up, ship it. */
export const CONTRIBUTE_TOOL_NAMES = ['contribute.list', 'contribute.get', 'contribute.propose', 'contribute.vote', 'contribute.update'] as const

/** The agent's proposals and votes wait on the company's approval mode (the manifest's approvalGated). */
export const CONTRIBUTE_WRITE_TOOLS = ['contribute.propose', 'contribute.vote'] as const

/**
 * Contribute — shown to people as "Make a wish" ("Wünsch dir was"; ported
 * from Eigen's Contribute board): everyone in the company proposes
 * improvements to the app from the top bar's "Make a wish" button and
 * votes on the board at /contribute. An agent picks proposals up later
 * through these tools (in-app assistant or `ee` CLI) and moves them along
 * requested → in progress → shipped, with a note people can read.
 * A system module (self-seeded active); internal: the board is reached from
 * the top bar, never a sidebar entry. An official module (plan/phase-module-releases.md §10): its id
 * stays in modules/index.ts SYSTEM_MODULE_IDS, since the loader's `system` seeding refuses an
 * internal module.
 */
export const contributeManifest: OfficialModuleManifestFull = {
  id: CONTRIBUTE_MODULE_ID,
  name: 'Make a wish',
  internal: true,
  version: '0.1.0',
  description: 'Ideas, bugs and polish requests from the people in your company, voted on and picked up by an agent.',
  tools: [...CONTRIBUTE_TOOL_NAMES],
  approvalGated: [...CONTRIBUTE_WRITE_TOOLS],
  permissions: { roles: ['admin', 'agent'] },
}
