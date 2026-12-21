<script lang="ts">
  import type { SentView, ShareItemView } from '../share/service'
  import type { ContributeClient } from '../ui/client'
  import ThumbsDown from '@lucide/svelte/icons/thumbs-down'
  import ThumbsUp from '@lucide/svelte/icons/thumbs-up'
  import { onMount } from 'svelte'
  import { appendVoiceTranscript, ErrorNotice, oneOf, rememberedValue, VoiceDictation } from 'eigen-sdk/official/ui'
  import type { ContributionDto, ContributionStatus } from '../types'
  import { CONTRIBUTION_STATUSES } from '../types'
  import { m } from '../ui/m'
  import { BOARD_TABS, inTab, nextVote, shippedIn, tabCounts, type BoardTab } from '../ui/board'
  import { AREA_LABEL, KIND_LABEL, STATUS_LABEL } from '../ui/labels'
  import { SHARE_STATE_LABEL } from '../ui/share-fields'

  /**
   * The Make a wish board (module `contribute`; Eigen's board tabs): Requested · In progress ·
   * Shipped, most wanted first. Only the open proposals arrive with the page; Shipped loads from
   * the server the first time its tab opens (owner wish: shipped stays hidden unless asked for). Everyone votes with "Want this" / "Don’t need this" (a second click takes the vote
   * back; shipped is closed). The owner and admins move a proposal along and
   * leave the note people read — the agent does the same through the tools.
   * Changes show at once, then the page reloads the server's truth.
   *
   * The owner and admins also see each proposal's sharing with the
   * eigenEnterprise makers (Waiting · Shared · Not shared · Failed), the exact
   * payload ("Show what was sent") and can stop one ("Don't share").
   */
  type Props = {
    proposals: ContributionDto[]
    canManage: boolean
    /** Sharing state per proposal id; null when this person does not manage the board. */
    sharing: Record<string, ShareItemView> | null
    client: Pick<ContributeClient, 'vote' | 'update' | 'sentPayload' | 'dontShare' | 'list'>
    /** Something changed: reload the board from the server. */
    onchanged: () => Promise<void>
  }

  let { proposals, canManage, sharing, client, onchanged }: Props = $props()

  let tab = $state<BoardTab>('requested')
  /** The open tab comes back when I return (owner 2026-12-21). */
  const rememberedTab = rememberedValue('contribute-board-tab', oneOf(BOARD_TABS))
  onMount(() => {
    const stored = rememberedTab.load()
    if (stored && stored !== tab) void openTab(stored)
  })
  /** The shipped proposals and their sharing, once the Shipped tab asked the server for them. */
  let shipped = $state<{ proposals: ContributionDto[]; sharing: Record<string, ShareItemView> | null } | null>(null)
  let shippedLoading = $state(false)
  /** This person's latest change per proposal, shown until the reload lands. */
  let overrides = $state<Record<string, ContributionDto>>({})
  let busy = $state<string | null>(null)
  let noteVoiceActive = $state(false)
  let error = $state<string | null>(null)
  let editingNote = $state<{ id: string; text: string } | null>(null)

  /** "Show what was sent", opened per proposal. */
  let sentOpen = $state<Record<string, SentView>>({})
  /** This person's "Don't share", shown until the reload lands. */
  let shareOverrides = $state<Record<string, ShareItemView>>({})

  const shown = $derived(
    [...new Map([...proposals, ...(shipped?.proposals ?? [])].map((p) => [p.id, p])).values()].map(
      (p) => overrides[p.id] ?? p,
    ),
  )
  const allSharing = $derived(sharing === null ? null : { ...(shipped?.sharing ?? {}), ...sharing })
  const counts = $derived(tabCounts(shown))
  const rows = $derived(inTab(shown, tab))

  const TAB_LABEL: Record<BoardTab, () => string> = {
    requested: m.wish_status_requested,
    in_progress: m.wish_status_in_progress,
    shipped: m.wish_status_shipped,
  }
  const EMPTY: Record<BoardTab, () => string> = {
    requested: m.wish_board_empty_requested,
    in_progress: m.wish_board_empty_in_progress,
    shipped: m.wish_board_empty_shipped,
  }
  const dateFmt = new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })

  async function fetchShipped(): Promise<void> {
    const data = await client.list('shipped')
    shipped = { proposals: data.proposals, sharing: data.sharing }
  }

  async function openTab(t: BoardTab): Promise<void> {
    tab = t
    rememberedTab.save(t)
    if (t !== 'shipped' || shipped !== null || shippedLoading) return
    shippedLoading = true
    error = null
    try {
      await fetchShipped()
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    } finally {
      shippedLoading = false
    }
  }

  /** The page reloads the open proposals; the shipped ones (once loaded) are fetched again here. */
  async function reload(): Promise<void> {
    await Promise.all([onchanged(), shipped !== null ? fetchShipped() : Promise.resolve()])
  }

  async function run(id: string, act: () => Promise<ContributionDto>): Promise<void> {
    busy = id
    error = null
    try {
      overrides[id] = await act()
      await reload()
      delete overrides[id]
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    } finally {
      busy = null
    }
  }

  function vote(p: ContributionDto, clicked: -1 | 1): void {
    void run(p.id, () => client.vote(p.id, nextVote(p.myVote, clicked)))
  }

  function setStatus(p: ContributionDto, status: ContributionStatus): void {
    if (status !== p.status) void run(p.id, () => client.update(p.id, { status }))
  }

  async function toggleSent(id: string): Promise<void> {
    if (sentOpen[id]) {
      delete sentOpen[id]
      return
    }
    busy = id
    error = null
    try {
      sentOpen[id] = await client.sentPayload(id)
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    } finally {
      busy = null
    }
  }

  async function dontShare(id: string): Promise<void> {
    busy = id
    error = null
    try {
      shareOverrides[id] = await client.dontShare(id)
      delete sentOpen[id]
      await reload()
      delete shareOverrides[id]
    } catch (err) {
      error = err instanceof Error ? err.message : String(err)
    } finally {
      busy = null
    }
  }

  function saveNote(p: ContributionDto): void {
    if (!editingNote) return
    const text = editingNote.text.trim()
    editingNote = null
    if (text === (p.note ?? '')) return
    void run(p.id, () => client.update(p.id, { note: text === '' ? null : text }))
  }
</script>

<div class="flex flex-col gap-4" data-testid="contribute-board">
  <div class="flex gap-1 border-b border-border" role="tablist" aria-label={m.wish_board_label()}>
    {#each BOARD_TABS as t (t)}
      <button
        type="button"
        role="tab"
        aria-selected={tab === t}
        class="-mb-px cursor-pointer border-b-2 px-3 py-2 text-sm {tab === t
          ? 'border-primary font-medium text-foreground'
          : 'border-transparent text-foreground/60 hover:text-foreground'}"
        onclick={() => void openTab(t)}
        data-testid="contribute-tab-{t}"
      >
        {TAB_LABEL[t]()}
        {#if t !== 'shipped' || shipped !== null}<span class="text-muted-foreground">{counts[t]}</span>{/if}
      </button>
    {/each}
  </div>

  {#if error}
    <ErrorNotice
      {error}
      attempted={m.wish_board_attempted()}
    />
  {/if}

  {#if tab === 'shipped' && shipped === null}
    <p class="py-10 text-center text-sm text-foreground/60" data-testid="contribute-shipped-loading">
      {shippedLoading ? m.contribute_shipped_loading() : ''}
    </p>
  {:else if rows.length === 0}
    <p class="py-10 text-center text-sm text-foreground/60">{EMPTY[tab]()}</p>
  {:else}
    <ul class="divide-y divide-border rounded-md border border-border">
      {#each rows as p (p.id)}
        {@const closed = p.status === 'shipped'}
        {@const share = shareOverrides[p.id] ?? allSharing?.[p.id]}
        {@const version = shippedIn(p)}
        <li class="flex gap-3 p-3" data-testid="contribute-row">
          <div class="min-w-0 flex-1">
            <p class="text-sm whitespace-pre-line [overflow-wrap:anywhere]">{p.title}</p>
            <p class="mt-1 text-xs text-muted-foreground">
              {KIND_LABEL[p.kind]()} · {AREA_LABEL[p.area]()} · {p.own ? m.wish_board_you() : p.authorName} · {dateFmt.format(
                new Date(p.createdAt),
              )}
              {#if p.shippedAt}· {m.contribute_shipped_on({ date: dateFmt.format(new Date(p.shippedAt)) })}{/if}
            </p>
            <div class="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label={m.contribute_vote_group()}>
              <button
                type="button"
                class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium disabled:cursor-default disabled:opacity-50 {p.myVote ===
                1
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-border text-foreground/80 hover:bg-muted'}"
                aria-label={m.contribute_want_this()}
                aria-pressed={p.myVote === 1}
                disabled={closed || busy === p.id}
                onclick={() => vote(p, 1)}
              >
                <ThumbsUp class="size-3.5" aria-hidden="true" />
                {m.contribute_want_this()}
              </button>
              <span class="text-xs text-muted-foreground tabular-nums"
                ><span class="font-medium text-foreground" data-testid="contribute-score">{p.score}</span>
                {Math.abs(p.score) === 1 ? m.contribute_vote_word_one() : m.contribute_vote_word_other()}</span
              >
              <button
                type="button"
                class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2 text-xs disabled:cursor-default disabled:opacity-50 {p.myVote ===
                -1
                  ? 'bg-muted font-medium text-foreground'
                  : 'text-muted-foreground hover:bg-muted'}"
                aria-label={m.contribute_dont_need()}
                aria-pressed={p.myVote === -1}
                disabled={closed || busy === p.id}
                onclick={() => vote(p, -1)}
              >
                <ThumbsDown class="size-3.5" aria-hidden="true" />
                {m.contribute_dont_need()}
              </button>
            </div>
            {#if editingNote?.id === p.id}
              <div class="mt-2 flex flex-col gap-2">
                <label class="sr-only" for="note-{p.id}">{m.contribute_note_label()}</label>
                <textarea
                  id="note-{p.id}"
                  rows="2"
                  maxlength="1000"
                  class="w-full rounded-md border border-input bg-transparent px-2 py-1.5 text-xs outline-none focus-visible:border-ring"
                  bind:value={editingNote.text}></textarea>
                <div class="flex items-center gap-3">
                  {#if !noteVoiceActive}
                    <button
                      type="button"
                      class="cursor-pointer text-xs font-medium text-primary"
                      onclick={() => saveNote(p)}>{m.contribute_note_save()}</button
                    >
                    <button
                      type="button"
                      class="cursor-pointer text-xs text-foreground/60"
                      onclick={() => (editingNote = null)}>{m.contribute_cancel()}</button
                    >
                  {/if}
                  <VoiceDictation
                    bind:active={noteVoiceActive}
                    class={noteVoiceActive ? '' : 'ml-auto'}
                    testid="contribute-note-voice"
                    ontranscript={(t) => {
                      if (editingNote) editingNote.text = appendVoiceTranscript(editingNote.text, t)
                    }}
                  />
                </div>
              </div>
            {:else if p.note}
              <p
                class="mt-2 rounded-md bg-primary/[0.04] px-2.5 py-1.5 text-xs text-foreground/80"
                data-testid="contribute-note"
              >
                {p.note}
              </p>
            {/if}
            {#if p.makers?.note}
              <p
                class="mt-2 rounded-md bg-primary/[0.04] px-2.5 py-1.5 text-xs text-foreground/80"
                data-testid="contribute-makers-note"
              >
                {m.contribute_makers_note({ note: p.makers.note })}
              </p>
            {/if}
            {#if share}
              <div
                class="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs"
                data-testid="contribute-sharing"
              >
                <span
                  class="rounded-full px-2 py-0.5 text-[13px] {share.state === 'failed'
                    ? 'bg-destructive/10 text-destructive'
                    : 'bg-primary/[0.06] text-foreground/70'}"
                  data-testid="contribute-share-state"
                  >{SHARE_STATE_LABEL[share.state]()}{share.withdrawing
                    ? ` · ${m.contribute_share_withdrawing()}`
                    : ''}</span
                >
                {#if share.error}
                  <span
                    class="text-foreground/60 [overflow-wrap:anywhere]"
                    data-testid="contribute-share-error">{share.error}</span
                  >
                {/if}
                <button
                  type="button"
                  class="cursor-pointer text-muted-foreground hover:text-foreground"
                  disabled={busy === p.id}
                  onclick={() => void toggleSent(p.id)}
                  >{sentOpen[p.id] ? m.contribute_sent_hide() : m.contribute_sent_show()}</button
                >
                {#if share.state !== 'not_shared'}
                  <button
                    type="button"
                    class="cursor-pointer text-muted-foreground hover:text-destructive"
                    disabled={busy === p.id}
                    onclick={() => void dontShare(p.id)}>{m.contribute_dont_share()}</button
                  >
                {/if}
              </div>
              {#if sentOpen[p.id]}
                {@const sent = sentOpen[p.id]}
                <div
                  class="mt-2 rounded-md border border-border p-2 text-xs"
                  data-testid="contribute-sent"
                >
                  {#if sent.payload}
                    <p class="text-foreground/60">
                      {sent.isOnHub ? m.contribute_sent_on_hub() : m.contribute_sent_next()}
                    </p>
                    <pre
                      class="mt-1 overflow-x-auto text-[13px] whitespace-pre-wrap [overflow-wrap:anywhere]"
                      data-testid="contribute-sent-payload">{JSON.stringify(
                        sent.payload,
                        null,
                        2,
                      )}</pre>
                  {:else}
                    <p class="text-foreground/60">
                      {m.contribute_sent_nothing()}
                    </p>
                  {/if}
                </div>
              {/if}
            {/if}
            {#if canManage && editingNote?.id !== p.id}
              <button
                type="button"
                class="mt-1.5 cursor-pointer text-xs text-muted-foreground hover:text-foreground"
                onclick={() => (editingNote = { id: p.id, text: p.note ?? '' })}
                >{p.note ? m.contribute_note_edit() : m.contribute_note_add()}</button
              >
            {/if}
          </div>

          {#if canManage}
            <div class="shrink-0">
              <label class="sr-only" for="status-{p.id}">{m.contribute_status_label()}</label>
              <select
                id="status-{p.id}"
                class="h-8 rounded-md border border-input bg-background px-2 text-xs"
                value={p.status}
                disabled={busy === p.id}
                onchange={(e) =>
                  setStatus(p, (e.currentTarget as HTMLSelectElement).value as ContributionStatus)}
              >
                {#each CONTRIBUTION_STATUSES as s (s)}<option value={s}>{STATUS_LABEL[s]()}</option
                  >{/each}
              </select>
              {#if version}
                <p class="mt-1 text-right text-xs text-muted-foreground" data-testid="contribute-shipped-in">
                  {m.contribute_shipped_in({ version })}
                </p>
              {/if}
            </div>
          {:else}
            <span
              class="shrink-0 self-start rounded-full bg-primary/[0.06] px-2 py-0.5 text-xs text-foreground/70"
              data-testid={version ? 'contribute-shipped-in' : undefined}
              >{version ? m.contribute_shipped_in({ version }) : STATUS_LABEL[p.status]()}</span
            >
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
