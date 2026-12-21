<script lang="ts">
  import type { ShareItemView } from '../share/service'
  import type { ContributeClient } from '../ui/client'
  import type { HubProposalDto } from '../types'
  import type { ContributionDto } from '../types'
  import { m } from '../ui/m'
  import { onMount } from 'svelte'
  import { oneOf, PillTabs, rememberedValue } from 'eigen-sdk/official/ui'
  import ContributeBoard from './contribute-board.svelte'
  import ContributeHubBoard from './contribute-hub-board.svelte'

  /**
   * /contribute's views: the company's own board, and — only on the central
   * board's install (contribute-hub on) and only for the owner and admins —
   * "All installs". `hub` is null everywhere else, and then there are no tabs.
   * Both arrive with the open proposals only; shipped (and the hub's declined)
   * load on demand.
   */
  type Props = {
    proposals: ContributionDto[]
    canManage: boolean
    /** Each proposal's sharing with the central board, for the owner and admins; null otherwise. */
    sharing: Record<string, ShareItemView> | null
    client: Pick<ContributeClient, 'vote' | 'update' | 'sentPayload' | 'dontShare' | 'list'>
    onchanged: () => Promise<void>
    hub: HubProposalDto[] | null
  }

  let { proposals, canManage, sharing, client, onchanged, hub }: Props = $props()

  type View = 'company' | 'hub'
  let view = $state<View>('company')
  /** Company · hub comes back when I return (owner 2026-12-21). */
  const rememberedView = rememberedValue('contribute-view', oneOf<View>(['company', 'hub']))
  onMount(() => {
    view = rememberedView.load() ?? view
  })
  function setView(next: View) {
    view = next
    rememberedView.save(next)
  }
  const VIEWS: { id: View; label: () => string }[] = [
    { id: 'company', label: m.contribute_view_company },
    { id: 'hub', label: m.contribute_view_hub },
  ]
</script>

{#if hub === null}
  <ContributeBoard {proposals} {canManage} {sharing} {client} {onchanged} />
{:else}
  <div class="flex flex-col gap-4">
    <PillTabs
      role="tablist"
      label={m.contribute_views_label()}
      tabs={VIEWS.map((v) => ({ id: v.id, label: v.label() }))}
      current={view}
      onselect={setView}
      tabTestId={(id) => `contribute-view-${id}`}
    />
    {#if view === 'company'}
      <ContributeBoard {proposals} {canManage} {sharing} {client} {onchanged} />
    {:else}
      <ContributeHubBoard proposals={hub} {client} />
    {/if}
  </div>
{/if}
