import { installOf } from 'eigen-sdk/official'
import { contributeContext } from '../context'
import type { ContributeInstallIdentity } from '../published/ports'
import { hubConfig } from './hub'

/**
 * Port `contribute.install-identity` (plan/phase-module-releases.md §11): the install's one signed
 * identity (plan/contribute-phone-home.md §4) for the core's other phone-homes. The traces exporter
 * sends through `traceHub` (plan/traces-phone-home.md §3: identity, registration and transport are
 * Contribute's, CONTRIBUTE_HUB_URL, no default); the module hub's publish signer uses `installKey`.
 */
export function installIdentityPort(): ContributeInstallIdentity {
  const deps = async () => (await import('./live')).shareDeps()
  return {
    async installKey() {
      const d = await deps()
      const { installKey } = await import('./worker')
      return installKey(d, await d.share.settings())
    },
    traceHub: {
      config: () => {
        // What shareDeps().hub() reads: CONTRIBUTE_HUB_URL, no store needed. Called only once the
        // module is loaded (the core asks the port), so the bound context is there.
        const c = hubConfig(installOf(contributeContext()).makersHubUrl())
        return c.ok ? { ok: true } : { ok: false, message: c.message }
      },
      async ready() {
        const d = await deps()
        const { ensureRegistered } = await import('./worker')
        const settings = await d.share.settings()
        if (settings.revokedAt) return { ok: false, revoked: true, message: settings.lastError ?? 'The makers’ hub refused this install.' }
        const c = d.hub()
        if (!c.ok) return { ok: false, revoked: false, message: c.message }
        const key = await ensureRegistered(d, settings, d.transport(c.url))
        if (key) return { ok: true }
        const after = await d.share.settings()
        return { ok: false, revoked: after.revokedAt !== null, message: after.lastError ?? 'Registering this install with the makers’ hub failed.' }
      },
      async send(req) {
        const d = await deps()
        const { installKey } = await import('./worker')
        const { signedRequest } = await import('./hub')
        const c = d.hub()
        if (!c.ok) throw new Error(c.message)
        const key = await installKey(d, await d.share.settings())
        return d.transport(c.url)(signedRequest(key, req.method, req.path, req.body, d.now()))
      },
      async unauthorized() {
        const d = await deps()
        await d.share.setRegistered(null, d.now())
      },
    },
  }
}
