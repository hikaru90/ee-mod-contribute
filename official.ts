// Make a wish (Contribute) as an official module (plan/phase-module-releases.md §10, §11): built by
// scripts/module-build into modules-dist/contribute/<version>/ and loaded by the core's module host at
// boot. Its endpoints (/api/contribute/**) are routes/. Its UI sits inside core pages as embeds/: the top
// bar's "Make a wish" button (contribute.wish-button), the board on /contribute (contribute.board; that
// URL stays a core page because /contribute/modules is the module hub's mount) and the sharing card in
// Settings → Company (contribute.share-settings). Its tables are its own (schema.ts), adopted into
// mod_contribute by the host. Internal and system: its id stays in SYSTEM_MODULE_IDS. On the SDK only
// (plan/phase-module-repos.md R1). The central board's receiving side is modules/contribute-hub: its port
// contribute-hub.board gives the "All installs" tab. Contribute gives the core the install's identity
// (contribute.install-identity) for the traces phone-home and the module hub's publish signer.
// start() provides the sharing pass as the module's job-queue tick; stop() takes it back.
import { defineOfficialModule, hubServices, type OfficialModuleContext } from 'eigen-sdk/official'
import { bindContributeContext } from './context'
import { contributeManifest } from './manifest'
import { installIdentityPort } from './share/identity-port'
import { createContributeTools } from './tools'

let unprovide: (() => void) | null = null

export default defineOfficialModule({
  manifest: contributeManifest,
  tools: (ctx: OfficialModuleContext) => {
    bindContributeContext(ctx)
    return createContributeTools()
  },
  ports: (ctx: OfficialModuleContext) => {
    bindContributeContext(ctx)
    return { 'contribute.install-identity': installIdentityPort() }
  },
  start: (ctx: OfficialModuleContext) => {
    bindContributeContext(ctx)
    unprovide?.()
    // The job-queue tick (one runner per tick, across processes), as the hub modules provide theirs.
    unprovide = hubServices(ctx).background.provideTick(async () => (await import('./share/live')).shareTick())
  },
  stop: () => {
    unprovide?.()
    unprovide = null
  },
})
