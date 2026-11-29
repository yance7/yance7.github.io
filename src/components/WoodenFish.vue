<script setup lang="ts">
import '../styles/wooden-fish.css'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { WoodenFishCopy } from '../data/others'
import { createWoodenFishAudio } from '../utils/woodenFishAudio'

const props = defineProps<{ copy: WoodenFishCopy }>()
const audio = createWoodenFishAudio()
const enhanced = ref(false)
const muted = ref(false)
const unavailable = ref(false)
const count = ref(0)
const struck = ref(false)
let feedbackTimer: ReturnType<typeof setTimeout> | undefined

const notice = computed(() => {
  if (!enhanced.value) return props.copy.noScript
  return unavailable.value ? props.copy.unavailable : ''
})

function preventRepeatedActivation(event: KeyboardEvent) {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
}

function strike() {
  count.value += 1
  struck.value = true
  clearTimeout(feedbackTimer)
  feedbackTimer = setTimeout(() => { struck.value = false }, 140)

  if (!muted.value) {
    void audio.strike().then(result => {
      if (result) unavailable.value = result === 'unavailable'
    })
  }
}

function toggleMute() {
  muted.value = !muted.value
  if (muted.value) audio.silence()
}

function silenceWhenHidden() {
  if (document.hidden) audio.silence()
}

onMounted(() => {
  enhanced.value = true
  document.addEventListener('visibilitychange', silenceWhenHidden)
  window.addEventListener('pagehide', audio.silence)
})

onBeforeUnmount(() => {
  clearTimeout(feedbackTimer)
  document.removeEventListener('visibilitychange', silenceWhenHidden)
  window.removeEventListener('pagehide', audio.silence)
  audio.dispose()
})
</script>

<template>
  <section id="wooden-fish" class="content wooden-fish" aria-labelledby="wooden-fish-title">
    <div class="wooden-fish-card">
      <h2 id="wooden-fish-title" class="wooden-fish-title">{{ copy.title }}</h2>

      <button
        class="wooden-fish-strike"
        type="button"
        :disabled="!enhanced"
        :data-struck="struck"
        @keydown="preventRepeatedActivation"
        @click="strike"
      >
        <span class="wooden-fish-art" aria-hidden="true">
          <span class="wooden-fish-tail"></span>
          <span class="wooden-fish-body">
            <span class="wooden-fish-slit"></span>
          </span>
        </span>
        <span class="wooden-fish-strike-label">{{ copy.strike }}</span>
      </button>

      <div class="wooden-fish-controls">
        <output class="wooden-fish-count" aria-live="polite" aria-atomic="true">
          <span>{{ copy.count }}</span>
          <strong>{{ count }}</strong>
        </output>
        <button
          class="wooden-fish-mute"
          type="button"
          :aria-pressed="muted"
          :disabled="!enhanced"
          @keydown="preventRepeatedActivation"
          @click="toggleMute"
        >
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
            <path d="M11 5 6.5 9H3v6h3.5l4.5 4z" />
            <path v-if="muted" d="m16 9 5 6m0-6-5 6" />
            <path v-else d="M15 8a5.5 5.5 0 0 1 0 8m3-11a9.2 9.2 0 0 1 0 14" />
          </svg>
          <span>{{ copy.mute }}</span>
        </button>
      </div>

      <p class="wooden-fish-notice" aria-live="polite">{{ notice }}</p>
    </div>
  </section>
</template>
