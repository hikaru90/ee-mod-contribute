<script lang="ts">
  import type { ShareStatusView } from '../../share/service'
  import type { PageAgentReport as AgentReport } from 'eigen-sdk/official'
  import ShareSettingsCard from '../../components/share-settings-card.svelte'

  /**
   * Settings → Company's "Share wishes with the eigenEnterprise makers" card (contribute.share-settings,
   * plan/phase-module-releases.md §11), owner only: nothing for an admin. Its switch posts to this
   * embed's own setSharing action.
   */
  type Props = {
    data: { status: ShareStatusView | null }
    form: { error?: string; agent?: AgentReport; ok?: boolean } | null
  }
  let { data, form }: Props = $props()
</script>

{#if data.status}
  <ShareSettingsCard status={data.status} result={form} />
{/if}
