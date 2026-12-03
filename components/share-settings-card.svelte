<script lang="ts">
  import type { ShareStatusView } from '../share/service'
  import { enhance } from '$app/forms'
  import { resolve } from '$app/paths'
  import ErrorNotice from '$lib/components/error-notice.svelte'
  import { Button } from '$lib/components/ui/button'
  import type { AgentReport } from '$lib/errors/agent-report'
  import { m } from '$lib/paraglide/messages.js'
  import { NEVER_SHARED, SHARED_FIELDS } from '../ui/share-fields'

  /**
   * Settings → Company, owner only (plan/contribute-phone-home.md §5): share
   * wishes from the Make a wish board (module `contribute`) with the eigenEnterprise makers. On by
   * default; the exact field list; where sending stands (waiting, last error,
   * not configured, refused, no AI provider). Turning it off can also delete
   * everything already sent from the central board.
   */
  type Props = {
    status: ShareStatusView
    /** The setSharing action's answer, if this was the last action. */
    result: { error?: string; agent?: AgentReport; ok?: boolean } | null
  }
  let { status, result }: Props = $props()

  let withdraw = $state(false)
  let busy = $state(false)
  const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  const when = (iso: string) => dateFmt.format(new Date(iso))
</script>

<section class="space-y-4 rounded-lg border border-border p-4" data-testid="share-settings">
  <div class="flex items-start justify-between gap-3">
    <div>
      <h3 class="text-sm font-medium">{m.contribute_share_heading()}</h3>
      <p class="mt-0.5 text-xs text-foreground/60">{m.contribute_share_intro()}</p>
    </div>
    <span
      class="shrink-0 rounded-full px-2 py-0.5 text-[13px] font-medium {status.enabled
        ? 'bg-primary/10 text-primary'
        : 'bg-foreground/[0.06] text-foreground/60'}"
      data-testid="share-enabled">{status.enabled ? m.contribute_share_on() : m.contribute_share_off()}</span
    >
  </div>

  <div class="grid gap-3 text-xs sm:grid-cols-2">
    <div>
      <p class="font-medium">{m.contribute_share_what_sent()}</p>
      <ul class="mt-1 list-disc space-y-0.5 pl-4 text-foreground/70" data-testid="share-fields">
        {#each Object.values(SHARED_FIELDS) as line (line)}<li>{line()}</li>{/each}
      </ul>
    </div>
    <div>
      <p class="font-medium">{m.contribute_share_never_sent()}</p>
      <ul class="mt-1 list-disc space-y-0.5 pl-4 text-foreground/70">
        {#each NEVER_SHARED as line (line)}<li>{line()}</li>{/each}
      </ul>
      <p class="mt-2 text-foreground/60">
        {m.contribute_share_board_before()}
        <a class="underline" href={resolve('/contribute')}>{m.contribute_share_board_link()}</a>
        {m.contribute_share_board_after()}
      </p>
    </div>
  </div>

  <div class="space-y-1 text-xs" role="status" data-testid="share-status">
    {#if status.notConfigured}
      <p class="text-destructive" data-testid="share-not-configured">
        {m.contribute_share_not_configured()}
      </p>
    {/if}
    {#if status.revoked}
      <p class="text-destructive" data-testid="share-revoked">
        {m.contribute_share_revoked({ when: when(status.revoked.at) })}
      </p>
    {/if}
    {#if status.enabled && !status.providerReady}
      <p class="text-destructive" data-testid="share-no-provider">
        {m.contribute_share_no_provider_before()}
        <a class="underline" href={resolve('/settings/llm')}>{m.contribute_share_no_provider_link()}</a>{m.contribute_share_no_provider_after()}
      </p>
    {/if}
    <p class="text-foreground/70" data-testid="share-counts">
      {status.waiting === 1
        ? m.contribute_share_waiting_one({ count: status.waiting })
        : m.contribute_share_waiting_other({ count: status.waiting })} · {m.contribute_share_sent_count({
        count: status.sent,
      })}{#if status.failed > 0}
        · {m.contribute_share_failed_count({ count: status.failed })}{/if}{#if status.withdrawing > 0}
        · {m.contribute_share_withdrawing_count({ count: status.withdrawing })}{/if}
    </p>
    {#if status.lastError}
      <p class="text-foreground/70 [overflow-wrap:anywhere]" data-testid="share-last-error">
        {m.contribute_share_last_problem({ when: when(status.lastError.at), message: status.lastError.message })}
      </p>
    {/if}
  </div>

  <form
    method="post"
    action="?/setSharing"
    class="space-y-2"
    use:enhance={() => {
      busy = true
      return async ({ update }) => {
        await update({ reset: false })
        busy = false
        withdraw = false
      }
    }}
  >
    <input type="hidden" name="enabled" value={status.enabled ? 'off' : 'on'} />
    {#if status.enabled}
      <label class="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          name="withdraw"
          bind:checked={withdraw}
          data-testid="share-withdraw"
        />
        {m.contribute_share_withdraw_label()}
      </label>
    {/if}
    <Button
      type="submit"
      size="sm"
      variant={status.enabled ? 'outline' : 'default'}
      disabled={busy}
      data-testid="share-toggle"
    >
      {status.enabled
        ? withdraw
          ? m.contribute_share_turn_off_delete()
          : m.contribute_share_turn_off()
        : m.contribute_share_turn_on()}
    </Button>
    {#if result?.error}
      <ErrorNotice
        class="text-xs"
        error={result.error}
        agent={result.agent ?? null}
        attempted={m.contribute_share_attempted()}
      />
    {:else if result?.ok}
      <p class="text-xs text-foreground/60" role="status">{m.contribute_share_saved()}</p>
    {/if}
  </form>
</section>
