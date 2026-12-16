import type { ContributeInstallIdentity } from '../published/ports'

/**
 * Port `contribute.install-identity` (plan/phase-module-releases.md §11): the install's one signed
 * identity (plan/contribute-phone-home.md §4): the module hub's publish signer uses `installKey`.
 * (Traces are never sent anywhere, hubs-to-cloud D1: the trace-hub transport is gone.)
 */
export function installIdentityPort(): ContributeInstallIdentity {
  const deps = async () => (await import('./live')).shareDeps()
  return {
    async installKey() {
      const d = await deps()
      const { installKey } = await import('./worker')
      return installKey(d, await d.share.settings())
    },
  }
}
