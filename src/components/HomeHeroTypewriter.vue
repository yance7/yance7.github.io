<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { buildHomeHeroIntroTimeline, getTypewriterReveal } from '../utils/homeHeroIntro'

const props = defineProps<{
  greeting: string
  statement: string
  fontState: 'loading' | 'ready' | 'fallback'
  introStartedAt: number | null
}>()
const emit = defineEmits<{ complete: [] }>()

const timeline = computed(() => buildHomeHeroIntroTimeline(props.greeting, props.statement))
const elapsed = ref(Infinity)
const finalState = computed(() => elapsed.value >= timeline.value.typingMs)
const activeLine = computed(() => finalState.value ? null
  : elapsed.value < timeline.value.statementStartsMs ? 'greeting' : 'statement')
const greetingRevealed = computed(() => getTypewriterReveal(timeline.value.greeting, elapsed.value))
const statementRevealed = computed(() => getTypewriterReveal(timeline.value.statement, elapsed.value - timeline.value.statementStartsMs))
let frame = 0

watch(() => props.introStartedAt, (startedAt) => {
  window.cancelAnimationFrame(frame)
  if (startedAt === null) {
    elapsed.value = Infinity
    return
  }
  let start = startedAt
  elapsed.value = 0
  function update(now: number) {
    const { greeting, statementStartsMs, statement } = timeline.value
    const nextElapsed = now - start
    const secondGlyphOffset = statement.starts[1] ?? statement.totalMs
    // Late frames still show the complete greeting before starting the second line.
    if (nextElapsed >= statementStartsMs && greetingRevealed.value < greeting.graphemes.length) {
      start = now - greeting.totalMs
    } else if (elapsed.value < statementStartsMs && nextElapsed >= statementStartsMs + secondGlyphOffset) {
      start = now - statementStartsMs
    }
    elapsed.value = Math.max(0, now - start)
    if (finalState.value) emit('complete')
    else frame = window.requestAnimationFrame(update)
  }
  update(window.performance.now())
})

onBeforeUnmount(() => window.cancelAnimationFrame(frame))
</script>

<template>
  <div
    class="home-hero-typewriter"
    aria-hidden="true"
    :data-font-state="fontState"
    :data-final-state="finalState"
    :data-greeting-revealed="greetingRevealed"
    :data-statement-revealed="statementRevealed"
  >
    <span class="home-hero-typewriter-line home-hero-typewriter-line-greeting"><span
      v-for="(glyph, index) in timeline.greeting.graphemes"
      :key="index"
      class="home-hero-typewriter-glyph"
      :class="{ 'is-revealed': index < greetingRevealed }"
    >{{ glyph }}<span v-if="activeLine === 'greeting' && index === greetingRevealed - 1" class="home-hero-cursor" aria-hidden="true"></span></span></span>
    <span class="home-hero-typewriter-line home-hero-typewriter-line-statement home-hero-typewriter-line-accent"><span
      v-for="(glyph, index) in timeline.statement.graphemes"
      :key="index"
      class="home-hero-typewriter-glyph"
      :class="{ 'is-revealed': index < statementRevealed }"
    >{{ glyph }}<span v-if="activeLine === 'statement' && index === statementRevealed - 1" class="home-hero-cursor" aria-hidden="true"></span></span></span>
  </div>
</template>

<style scoped>
/* Hidden glyphs keep the exact inline layout of the finished copy. */
.home-hero-typewriter-glyph { position: relative; }
.home-hero-cursor {
  position: absolute;
  inset-inline-start: 100%;
  inset-block-end: .08em;
  width: .34em;
  border-bottom: .035em solid var(--aqua);
}

@media (prefers-reduced-motion: no-preference) {
  :global(html[data-home-typewriter-pending] .home-hero-typewriter),
  .home-hero-typewriter-glyph:not(.is-revealed) { visibility: hidden; }
}

@media (prefers-reduced-motion: reduce) {
  .home-hero-cursor { display: none; }
}
</style>
