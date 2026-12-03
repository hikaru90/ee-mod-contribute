<script lang="ts">
  import type { ContributeClient } from '../ui/client'
  import ErrorNotice from '$lib/components/error-notice.svelte'
  import { groupHubProposals } from '$lib/contribute/hub-board'
  import type { HubProposalDto } from '$lib/contribute/hub-types'
  import { m } from '$lib/paraglide/messages.js'
  import { AREA_LABEL, KIND_LABEL, STATUS_LABEL } from '../ui/labels'

  /**
   * "All installs" (the central board, plan/contribute-phone-home.md §3): what
   * every install shared, grouped by status, then kind and area, with how many
   * installs asked and their summed score. Read-only: no voting and no authors
   * — there are none; only a random install id stands behind each proposal.
   * `proposals` are the open ones; shipped and declined load when asked for.
   */
  type Props = { proposals: HubProposalDto[]; client: Pick<ContributeClient, 'list'> }

  let { proposals, client }: Props = $props()

  /** Shipped and declined, once someone asked for them. */
  let closed = $state<HubProposalDto[] | null>(null)
  let loading = $state(false)
  let error = $state<string | null>(null)

  const groups = $derived(groupHubProposals([...proposals, ...(closed ?? [])]))
  const dayFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const day = (d: string) => dayFmt.format(new Date(`${d}T00:00:00Z`))
  const installsLabel = (n: number) =>
    n === 1 ? m.contribute_hub_installs_one({ count: n }) : m.contribute_hub_installs_other({ count: n })

  async function showClosed(): Promise<void> {
    loading = true
    error = null
    try {
      const [shipped, declined] = await Promise.all([client.list('shipped'), client.list('declined')])
      if (shipped.hub === null || declined.hub === null) throw new Error('The central board did not answer with its shared proposals.')
      closed = [...shipped.hub, ...declined.hub]
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    } finally {
      loading = false
    }
  }
</script>

<div class="flex flex-col gap-6" data-testid="hub-board">
  <p class="text-xs text-foreground/60">{m.contribute_hub_intro()}</p>
  {#if error}
    <ErrorNotice {error} attempted={m.contribute_hub_attempted()} />
  {/if}
  {#if groups.length === 0}
    <p class="py-10 text-center text-sm text-foreground/60">{m.contribute_hub_empty()}</p>
  {:else}
    {#each groups as g, i (g.key)}
      {#if i === 0 || groups[i - 1]!.status !== g.status}
        <h2 class="-mb-3 text-sm font-medium" data-testid="hub-status-{g.status}">{STATUS_LABEL[g.status]()}</h2>
      {/if}
      <section class="rounded-md border border-border" data-testid="hub-group">
        <header class="flex items-baseline justify-between gap-3 border-b border-border px-3 py-2">
          <span class="text-sm font-medium">{KIND_LABEL[g.kind]()} · {AREA_LABEL[g.area]()}</span>
          <span class="text-xs text-foreground/60 tabular-nums"
            >{installsLabel(g.installs)} · {m.contribute_hub_score({ score: g.score })}</span
          >
        </header>
        <ul class="divide-y divide-border">
          {#each g.proposals as p (`${p.installId}/${p.remoteId}`)}
            <li class="flex gap-3 px-3 py-2.5" data-testid="hub-row">
              <span class="w-8 shrink-0 text-right text-sm font-medium tabular-nums" aria-label={m.contribute_hub_score_label()}
                >{p.score}</span
              >
              <div class="min-w-0 flex-1">
                <p class="text-sm [overflow-wrap:anywhere]" lang="en">{p.summary}</p>
                <p class="mt-1 text-xs text-muted-foreground">
                  {m.contribute_hub_meta({ language: p.language, version: p.appVersion, day: day(p.createdDay) })}
                  {#if p.shippedDay}· {m.contribute_hub_shipped({ day: day(p.shippedDay) })}{/if}
                  · {m.contribute_hub_install({ id: p.installId.slice(0, 8) })}
                </p>
              </div>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  {/if}
  {#if closed === null}
    <button
      type="button"
      class="cursor-pointer self-start text-xs text-muted-foreground hover:text-foreground disabled:cursor-default"
      disabled={loading}
      onclick={() => void showClosed()}
      data-testid="hub-show-closed">{loading ? m.contribute_hub_loading() : m.contribute_hub_show_closed()}</button
    >
  {/if}
</div>
