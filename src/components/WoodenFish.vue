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
const mallet = ref<HTMLElement | null>(null)
const fish = ref<HTMLElement | null>(null)
const shadow = ref<HTMLElement | null>(null)
const strokeMs = 240
const contactOffset = .066
const contactEndOffset = .165
const reboundOffset = .36
let feedbackTimer: ReturnType<typeof setTimeout> | undefined
let motionPreference: MediaQueryList | undefined
let strokeAnimations: Animation[] = []

const notice = computed(() => {
  if (!enhanced.value) return props.copy.noScript
  return unavailable.value ? props.copy.unavailable : ''
})

function preventRepeatedActivation(event: KeyboardEvent) {
  if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
}

function clearStroke() {
  clearTimeout(feedbackTimer)
  struck.value = false
  strokeAnimations.forEach(animation => animation.cancel())
  strokeAnimations = []
}

function animateStroke(target: HTMLElement | null, keyframes: Parameters<HTMLElement['animate']>[0]) {
  if (typeof target?.animate !== 'function') return
  strokeAnimations.push(target.animate(keyframes, { duration: strokeMs }))
}

function strike() {
  count.value += 1
  if (!muted.value) {
    void audio.strike().then(result => {
      if (result) unavailable.value = result === 'unavailable'
    })
  }

  clearStroke()
  struck.value = true
  feedbackTimer = setTimeout(clearStroke, strokeMs)
  if (motionPreference?.matches) return

  const rest = 'var(--wooden-fish-mallet-rest)'
  const malletContact = 'translateY(28%) rotate(11deg)'
  const fishContact = 'translateY(3%) scale(1.035, .965)'
  const shadowContact = 'scale(.84, .75)'
  animateStroke(mallet.value, [
    { offset: 0, transform: rest, easing: 'ease-in' },
    { offset: contactOffset, transform: malletContact },
    { offset: contactEndOffset, transform: malletContact, easing: 'cubic-bezier(.18, .76, .24, 1)' },
    { offset: reboundOffset, transform: 'translateY(-54%) rotate(-17deg)', easing: 'ease-in-out' },
    { offset: 1, transform: rest }
  ])
  animateStroke(fish.value, [
    { offset: 0, transform: 'none', easing: 'ease-in' },
    { offset: contactOffset, transform: fishContact },
    { offset: contactEndOffset, transform: fishContact, easing: 'cubic-bezier(.18, .76, .24, 1)' },
    { offset: reboundOffset, transform: 'translateY(-2%) scale(.99, 1.02)', easing: 'ease-in-out' },
    { offset: 1, transform: 'none' }
  ])
  animateStroke(shadow.value, [
    { offset: 0, transform: 'none', opacity: 1 },
    { offset: contactOffset, transform: shadowContact, opacity: .7 },
    { offset: contactEndOffset, transform: shadowContact, opacity: .7 },
    { offset: reboundOffset, transform: 'scale(1.03, 1.07)', opacity: .9 },
    { offset: 1, transform: 'none', opacity: 1 }
  ])
}

function toggleMute() {
  muted.value = !muted.value
  if (muted.value) audio.silence()
}

function settleWhenMotionChanges() {
  if (motionPreference?.matches) clearStroke()
}

function settleInstrument() {
  clearStroke()
  audio.silence()
}

function settleWhenHidden() {
  if (document.hidden) settleInstrument()
}

onMounted(() => {
  enhanced.value = true
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce), (forced-colors: active)')
  motionPreference.addEventListener('change', settleWhenMotionChanges)
  document.addEventListener('visibilitychange', settleWhenHidden)
  window.addEventListener('pagehide', settleInstrument)
})

onBeforeUnmount(() => {
  clearStroke()
  motionPreference?.removeEventListener('change', settleWhenMotionChanges)
  document.removeEventListener('visibilitychange', settleWhenHidden)
  window.removeEventListener('pagehide', settleInstrument)
  audio.dispose()
})
</script>

<template>
  <section id="wooden-fish" class="content wooden-fish" aria-labelledby="wooden-fish-title">
    <div class="wooden-fish-card">
      <h2 id="wooden-fish-title" v-reveal class="wooden-fish-title">{{ copy.title }}</h2>

      <button
        class="wooden-fish-strike"
        type="button"
        :disabled="!enhanced"
        :data-struck="struck"
        @keydown="preventRepeatedActivation"
        @click="strike"
      >
        <span class="wooden-fish-art" aria-hidden="true">
          <span ref="shadow" class="wooden-fish-shadow"></span>
          <span ref="fish" class="wooden-fish-motion">
            <span class="wooden-fish-tail"></span>
            <span class="wooden-fish-body">
              <span class="wooden-fish-slit"></span>
            </span>
          </span>
          <span ref="mallet" class="wooden-fish-mallet"></span>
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
