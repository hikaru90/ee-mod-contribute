<script lang="ts">
  /**
   * The Make a wish mark: three filled four-point sparkles (one large, two small).
   * Hand-drawn because lucide has no multi-star sparkle — its `sparkles` is one
   * star plus a cross and a dot (owner 12-21: "more sparkles than one").
   */
  let { class: className = '' }: { class?: string } = $props()
</script>

<svg viewBox="0 0 24 24" fill="currentColor" class={['wish-sparkles', className]} aria-hidden="true">
  <path
    d="M9.5 5Q11.2 11.8 18 13.5Q11.2 15.2 9.5 22Q7.8 15.2 1 13.5Q7.8 11.8 9.5 5Z M19 1Q19.8 4.2 23 5Q19.8 5.8 19 9Q18.2 5.8 15 5Q18.2 4.2 19 1Z M19.5 15.9Q20.02 17.98 22.1 18.5Q20.02 19.02 19.5 21.1Q18.98 19.02 16.9 18.5Q18.98 17.98 19.5 15.9Z"
  />
</svg>
