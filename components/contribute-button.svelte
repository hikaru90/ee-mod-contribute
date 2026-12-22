<script lang="ts">
  import WishSparkles from './wish-sparkles.svelte'
  import { invalidate, Popover, resolve } from 'eigen-sdk/official/ui'
  import { m } from '../ui/m'
  import { CONTRIBUTE_DEPENDENCY } from '../ui/board'
  import { contributeClient } from '../ui/client'
  import ContributeComposer from './contribute-composer.svelte'

  /**
   * The top bar's "Make a wish" button ("Wünsch dir was"; module `contribute`,
   * top right, every signed-in page): opens the composer where anyone in the company proposes an improvement
   * to the app. Proposals land on the board at /contribute, where an agent
   * picks them up.
   */
  let open = $state(false)
  /** The draft lives here, not in the composer: an outside click closes the popover and unmounts it. */
  let draft = $state('')
  const client = contributeClient()
</script>

<Popover.Root bind:open>
  <!-- The top bar's lit build (surface-rim, like Chat and the bell beside it, 36px like every control in the
       bar) on the one accent fill: the same build as the accent Button, at the bar's height. -->
  <Popover.Trigger
    class="surface-rim relative flex size-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md bg-accent-wish text-sm font-medium text-accent-wish-foreground outline-none hover:bg-accent-wish/90 focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-primary data-[state=open]:text-primary-foreground lg:w-auto lg:pr-4 lg:pl-3"
    aria-label={m.wish_trigger_label()}
    data-testid="contribute-trigger"
  >
    <WishSparkles class="size-4 shrink-0" />
    <span class="hidden lg:inline">{m.wish_name()}</span>
  </Popover.Trigger>
  <Popover.Content align="end" side="bottom" sideOffset={6} class="w-[min(24rem,calc(100vw-1.5rem))] p-4">
    <ContributeComposer
      {client}
      bind:text={draft}
      boardHref={resolve('/contribute')}
      onnavigate={() => (open = false)}
      onchanged={() => void invalidate(CONTRIBUTE_DEPENDENCY)}
    />
  </Popover.Content>
</Popover.Root>
