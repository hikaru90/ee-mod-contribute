<script lang="ts">
  import type { ShareItemView } from '../../share/service'
  import { invalidate } from '$app/navigation'
  import type { HubProposalDto } from '$lib/contribute/hub-types'
  import type { ContributionDto } from '$lib/contribute/types'
  import ContributeViews from '../../components/contribute-views.svelte'
  import { CONTRIBUTE_DEPENDENCY } from '../../ui/board'
  import { contributeClient } from '../../ui/client'

  /**
   * /contribute ("Make a wish")'s board: what people wished for, voted on, and picked up by an
   * agent. The contribute.board embed, placed by the core's /contribute page under its header.
   */
  type Props = {
    data: {
      proposals: ContributionDto[]
      canManage: boolean
      sharing: Record<string, ShareItemView> | null
      hub: HubProposalDto[] | null
    }
  }
  let { data }: Props = $props()
  const client = contributeClient()
</script>

<ContributeViews
  proposals={data.proposals}
  hub={data.hub}
  canManage={data.canManage}
  sharing={data.sharing}
  {client}
  onchanged={() => invalidate(CONTRIBUTE_DEPENDENCY)}
/>
