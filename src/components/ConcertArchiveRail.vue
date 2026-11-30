<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowReactive, watch, type ComponentPublicInstance } from 'vue'
import type { Concert } from '../data/types'
import type { ConcertLocaleCopy } from '../data/locales/types'
import { isConcertUpcoming } from '../data/concerts'
import { useLocale } from '../i18n'
import { decodeHashTarget } from '../utils/navigation'
import ConcertPoster from './ConcertPoster.vue'

const props = defineProps<{
  concerts: Concert[]
  now: Date
  section: ConcertLocaleCopy['section']
}>()

const { messages } = useLocale()
const stage = ref<HTMLElement | null>(null)
const caption = ref<HTMLElement | null>(null)
const retryButton = ref<HTMLButtonElement | null>(null)
const trackWidth = ref(0)
const position = ref(0)
const userPaused = ref(false)
const reduced = ref(false)
const dragging = ref(false)
const inView = ref(false)
const announcement = ref('')
const posterSlots = shallowReactive(new Map<number, InstanceType<typeof ConcertPoster>>())
const visibleSteps = ref(6.3)
const stride = computed(() => trackWidth.value / visibleSteps.value)
const activeStep = computed(() => Math.round(position.value))
const current = computed(() => props.concerts.length ? props.concerts[wrapConcertStep(activeStep.value, props.concerts.length)] : undefined)
const currentPoster = computed(() => posterSlots.get(activeStep.value))
const canMove = computed(() => props.concerts.length > 1)
const allowAuto = computed(() => canMove.value && !reduced.value)
const slots = computed(() => {
  if (!current.value || !trackWidth.value) return []
  const buffer = 5
  const steps = canMove.value
    ? Array.from({ length: buffer * 2 + 1 }, (_, index) => Math.floor(position.value) - buffer + index)
    : [0]
  return steps.map(step => ({
    step,
    concert: props.concerts[wrapConcertStep(step, props.concerts.length)]!,
    offset: step - position.value
  }))
})

function wrapConcertStep(step: number, length: number) {
  return ((step % length) + length) % length
}

let intersection: IntersectionObserver | undefined
let resize: ResizeObserver | undefined
let motionPreference: MediaQueryList | undefined
let frame: number | undefined
let lastFrame: number | undefined
let pointer: {
  id: number; startX: number; startY: number; x: number; time: number; initialPosition: number; velocity: number
} | undefined
let destination: { from: number; to: number; start?: number } | undefined
let inertia = 0
let pageActive = true
let focusHeld = false
let lastHashId: string | undefined
let measuredScrollY = Number.NaN
let measuredViewportHeight = 0
let measuredViewportWidth = 0

function statusFor(item: Concert) {
  return isConcertUpcoming(item, props.now) ? 'upcoming' : 'attended'
}

function storePoster(step: number, instance: ComponentPublicInstance | Element | null) {
  if (instance) posterSlots.set(step, instance as InstanceType<typeof ConcertPoster>)
  else posterSlots.delete(step)
}

function describeConcert(item: Concert) {
  return [item.artist, item.tour, item.date, item.venue, props.section[statusFor(item)]].join(' · ')
}

function announce(item: Concert | undefined) {
  if (item) announcement.value = describeConcert(item)
}

function retryCurrent() {
  const poster = currentPoster.value
  if (!poster || poster.state !== 'error') return
  caption.value?.focus({ preventScroll: true })
  poster.retry()
}

function readyToMove() {
  return canMove.value && !!trackWidth.value && inView.value && pageActive && !document.hidden && !reduced.value
}

function scheduleMotion() {
  const shouldMove = readyToMove() && !pointer && (destination !== undefined || inertia !== 0 || (!userPaused.value && !focusHeld))
  if (shouldMove) {
    frame ??= requestAnimationFrame(advance)
  } else {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    lastFrame = undefined
  }
}

function advance(time: number) {
  frame = undefined
  if (motionPreference && reduced.value !== motionPreference.matches) syncReducedMotion()
  if (!readyToMove() || pointer) {
    lastFrame = undefined
    return
  }
  // A compositor scroll can leave the stage before IntersectionObserver delivers the change.
  const resized = window.innerWidth !== measuredViewportWidth || window.innerHeight !== measuredViewportHeight
  if (window.scrollY !== measuredScrollY || resized) {
    if (resized) measure()
    measureViewport()
    if (!inView.value) {
      settleForPause()
      return
    }
  }
  const elapsed = lastFrame === undefined ? 0 : Math.min(.05, (time - lastFrame) / 1000)
  lastFrame = time
  if (destination) {
    destination.start ??= time
    const fraction = Math.min(1, (time - destination.start) / 240)
    position.value = destination.from + (destination.to - destination.from) * (1 - (1 - fraction) ** 3)
    if (fraction === 1) {
      destination = undefined
      announce(current.value)
    }
  } else if (inertia) {
    const decay = Math.exp(-6 * elapsed)
    position.value += inertia * (1 - decay) / 6
    inertia *= decay
    if (Math.abs(inertia) < .06) inertia = 0
  } else {
    position.value += 38 * elapsed / stride.value
  }
  scheduleMotion()
}

function step(direction: -1 | 1) {
  if (!canMove.value) return
  const target = (destination?.to ?? activeStep.value) + direction
  inertia = 0
  if (!readyToMove()) {
    destination = undefined
    position.value = target
    announce(current.value)
  } else {
    destination = { from: position.value, to: target }
  }
  scheduleMotion()
}

function togglePlayback() {
  userPaused.value = !userPaused.value
  if (userPaused.value) inertia = 0
  else focusHeld = false
  scheduleMotion()
}

function holdFocus() {
  focusHeld = true
  inertia = 0
  scheduleMotion()
}

function releaseFocus(event: FocusEvent) {
  if (event.relatedTarget instanceof Node && (event.currentTarget as HTMLElement).contains(event.relatedTarget)) return
  focusHeld = false
  scheduleMotion()
}

function seek(id: string) {
  if (lastHashId === id) return
  const index = props.concerts.findIndex(item => item.id === id)
  if (index < 0) return
  lastHashId = id
  const length = props.concerts.length
  const difference = wrapConcertStep(index - activeStep.value, length)
  userPaused.value = true
  inertia = 0
  destination = undefined
  finishPointer()
  position.value = activeStep.value + (difference > length / 2 ? difference - length : difference)
  scheduleMotion()
}

function onRailTarget(event: Event) {
  const item = (event as CustomEvent<HTMLElement>).detail
  if (item.dataset.concertId) seek(item.dataset.concertId)
}

function seekFromHash(hash: string) {
  const id = decodeHashTarget(hash)
  if (id?.startsWith('concert-')) seek(id.slice('concert-'.length))
  else lastHashId = undefined
}

function onHashChange() {
  lastHashId = undefined
  seekFromHash(window.location.hash)
}

function onPointerDown(event: PointerEvent) {
  if (!canMove.value || !event.isPrimary || event.button !== 0) return
  measure()
  if (!stride.value) return
  destination = undefined
  inertia = 0
  pointer = {
    id: event.pointerId, startX: event.clientX, startY: event.clientY, x: event.clientX,
    initialPosition: position.value, time: event.timeStamp, velocity: 0
  }
  scheduleMotion()
}

function onAdditionalPointer(event: PointerEvent) {
  if (event.pointerType === 'touch' && !event.isPrimary) finishPointer()
}

function onPointerMove(event: PointerEvent) {
  if (!pointer || pointer.id !== event.pointerId) return
  const dx = event.clientX - pointer.startX
  const dy = event.clientY - pointer.startY
  if (!dragging.value) {
    if (event.pointerType === 'touch' && Math.abs(dy) >= 7 && Math.abs(dy) > Math.abs(dx)) {
      finishPointer()
      return
    }
    if (Math.abs(dx) < 7) return
    try {
      stage.value?.setPointerCapture(event.pointerId)
    } catch {
      finishPointer()
      return
    }
    dragging.value = true
  }
  const stepWidth = stride.value
  const elapsed = Math.max(8, event.timeStamp - pointer.time)
  if (event.cancelable) event.preventDefault()
  position.value = pointer.initialPosition - dx / stepWidth
  pointer.velocity = Math.max(-8, Math.min(8, (pointer.x - event.clientX) * 1000 / (elapsed * stepWidth)))
  pointer.x = event.clientX
  pointer.time = event.timeStamp
}

function finishPointer(event?: PointerEvent) {
  const pressed = pointer
  if (!pressed || (event && pressed.id !== event.pointerId)) return
  if (event?.type === 'pointerup' && dragging.value && !reduced.value && event.timeStamp - pressed.time < 90) inertia = pressed.velocity
  pointer = undefined
  dragging.value = false
  const element = stage.value
  if (element?.hasPointerCapture(pressed.id)) element.releasePointerCapture(pressed.id)
  scheduleMotion()
}

function onWheel(event: WheelEvent) {
  if (!canMove.value || !trackWidth.value || pointer || event.ctrlKey) return
  const vertical = Math.abs(event.deltaY) > Math.abs(event.deltaX)
  if (vertical && !event.shiftKey) return
  const delta = vertical ? event.deltaY : event.deltaX
  if (!delta) return
  measure()
  if (!stride.value) return
  if (event.cancelable) event.preventDefault()
  destination = undefined
  inertia = 0
  const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? trackWidth.value : 1
  position.value += delta * units / stride.value
  scheduleMotion()
}

function measureViewport() {
  measuredScrollY = window.scrollY
  measuredViewportHeight = window.innerHeight
  measuredViewportWidth = window.innerWidth
  const rect = stage.value?.getBoundingClientRect()
  inView.value = !!rect && rect.bottom > 0 && rect.top < measuredViewportHeight && rect.width > 0
}

function checkViewport() {
  measureViewport()
  if (inView.value) scheduleMotion()
  else settleForPause()
}

function onScroll() {
  // Once geometry stops the rail, a scroll back can resume it before an observer notification.
  if (!inView.value || !intersection) checkViewport()
}

function measure() {
  const element = stage.value
  if (!element) return
  const measured = element.getBoundingClientRect().width
  const steps = Number(getComputedStyle(element).getPropertyValue('--concert-visible-steps')) || 6.3
  if (measured !== trackWidth.value || steps !== visibleSteps.value) {
    trackWidth.value = measured
    visibleSteps.value = steps
    measuredScrollY = Number.NaN
    finishPointer()
  }
  if (!intersection) checkViewport()
  else scheduleMotion()
}

function syncReducedMotion() {
  reduced.value = motionPreference?.matches ?? false
  if (reduced.value) {
    inertia = 0
    if (destination) {
      position.value = destination.to
      destination = undefined
    }
  }
  scheduleMotion()
}

function settleForPause() {
  inertia = 0
  finishPointer()
  if (destination) {
    position.value = destination.to
    destination = undefined
  }
  scheduleMotion()
}

function onVisibility() {
  if (document.hidden) settleForPause()
  else scheduleMotion()
}

function onPageHide() {
  pageActive = false
  settleForPause()
}

function onPageShow() {
  pageActive = true
  scheduleMotion()
}

watch([current, () => currentPoster.value?.state], ([item, state], [previousItem]) => {
  if ((item !== previousItem || state !== 'error') && document.activeElement === retryButton.value) {
    caption.value?.focus({ preventScroll: true })
  }
})

watch(() => props.concerts, (incoming, outgoing) => {
  const currentId = outgoing[wrapConcertStep(activeStep.value, outgoing.length)]?.id
  position.value = Math.max(0, incoming.findIndex(item => item.id === currentId))
  destination = undefined
  inertia = 0
  finishPointer()
  scheduleMotion()
})

onMounted(() => {
  const element = stage.value!
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  syncReducedMotion()
  motionPreference.addEventListener('change', syncReducedMotion)
  if (typeof IntersectionObserver !== 'undefined') {
    intersection = new IntersectionObserver(([entry]) => {
      inView.value = !!entry?.isIntersecting && entry.intersectionRatio > 0
      if (inView.value) scheduleMotion()
      else settleForPause()
    })
    intersection.observe(element)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  if (typeof ResizeObserver !== 'undefined') {
    resize = new ResizeObserver(measure)
    resize.observe(element)
  }
  window.addEventListener('resize', measure)
  measure()
  seekFromHash(window.location.hash || document.documentElement.dataset.initialHash || '')
  element.addEventListener('wheel', onWheel, { passive: false })
  window.addEventListener('pointerdown', onAdditionalPointer)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerup', finishPointer)
  window.addEventListener('pointercancel', finishPointer)
  window.addEventListener('hashchange', onHashChange)
  window.addEventListener('pageshow', onPageShow)
  window.addEventListener('pagehide', onPageHide)
  document.addEventListener('visibilitychange', onVisibility)
})

onBeforeUnmount(() => {
  onPageHide()
  intersection?.disconnect()
  resize?.disconnect()
  motionPreference?.removeEventListener('change', syncReducedMotion)
  stage.value?.removeEventListener('wheel', onWheel)
  window.removeEventListener('scroll', onScroll)
  window.removeEventListener('resize', measure)
  window.removeEventListener('pointerdown', onAdditionalPointer)
  window.removeEventListener('pointermove', onPointerMove)
  window.removeEventListener('pointerup', finishPointer)
  window.removeEventListener('pointercancel', finishPointer)
  window.removeEventListener('hashchange', onHashChange)
  window.removeEventListener('pageshow', onPageShow)
  window.removeEventListener('pagehide', onPageHide)
  document.removeEventListener('visibilitychange', onVisibility)
})
</script>

<template>
  <div
    class="concert-archive-shell"
    data-horizontal-scroll
    data-horizontal-align="card"
    :data-rail-ready="trackWidth > 0"
    @rail-target="onRailTarget"
    @focusin="holdFocus"
    @focusout="releaseFocus"
  >
    <ol v-if="current" class="sr-only concert-archive-occurrences" role="list" :aria-label="section.archive">
      <li v-for="concert in concerts" :id="'concert-' + concert.id" :key="concert.id" :data-concert-id="concert.id" :data-concert-status="statusFor(concert)">
        <strong>{{ concert.artist }} · {{ concert.tour }}</strong>
        <time :datetime="concert.date">{{ concert.date }}</time>
        <span>{{ concert.venue }} · {{ section[statusFor(concert)] }}</span>
      </li>
    </ol>
    <div class="group-header concert-archive-tools">
      <span class="group-year">LIVE</span>
      <p class="group-mood">{{ section.archive }}</p>
      <span class="group-count">{{ concerts.length }} {{ section.showUnit }}</span>
      <div class="concert-rail-controls" role="group" :aria-label="section.archive" @keydown.left.prevent="step(-1)" @keydown.right.prevent="step(1)">
        <button type="button" data-rail-direction="previous" aria-controls="concert-archive-rail" :aria-label="section.previous" :disabled="!canMove" @click="step(-1)">
          <span aria-hidden="true">←</span>
        </button>
        <button type="button" data-rail-playback aria-controls="concert-archive-rail" :aria-label="userPaused ? section.resume : section.pause" :disabled="!allowAuto" @click="togglePlayback">
          <span aria-hidden="true">{{ userPaused ? '▶' : '⏸' }}</span>
        </button>
        <button type="button" data-rail-direction="next" aria-controls="concert-archive-rail" :aria-label="section.next" :disabled="!canMove" @click="step(1)">
          <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
    <div
      v-show="current"
      ref="stage"
      id="concert-archive-rail"
      class="concert-archive-rail"
      :data-dragging="dragging"
      :data-movable="canMove"
      :data-native-cursor="canMove ? '' : undefined"
      role="region"
      :aria-label="section.archive"
      @pointerdown="onPointerDown"
      @lostpointercapture="finishPointer"
    >
      <div class="concert-rail-track" aria-hidden="true">
        <div
          v-for="slot in slots"
          :key="slot.step"
          class="concert-rail-card"
          :data-concert-slot="slot.step"
          :data-concert-id="slot.concert.id"
          :data-centered="slot.step === activeStep"
          :style="{ '--poster-step': slot.offset }"
        >
          <ConcertPoster
            :ref="component => storePoster(slot.step, component)"
            :poster="slot.concert.poster"
            :eager="inView && Math.abs(slot.offset) < visibleSteps / 2 + 1.5"
          />
        </div>
      </div>
    </div>
    <div v-if="current" ref="caption" class="concert-current" role="group" tabindex="-1" :data-current-concert-id="current.id" :aria-label="describeConcert(current)">
      <div class="concert-current-copy" aria-hidden="true">
        <time class="concert-date" :datetime="current.date">{{ current.date.replaceAll('-', '.') }}</time>
        <div class="concert-info">
          <h3>{{ current.artist }}</h3>
          <p>{{ current.tour }}</p>
        </div>
        <div class="concert-current-venue">
          <span class="concert-venue">{{ current.venue }}</span>
          <span class="concert-status" :class="{ upcoming: statusFor(current) === 'upcoming' }">{{ section[statusFor(current)] }}</span>
        </div>
      </div>
      <div v-if="currentPoster?.state === 'error'" class="concert-poster-recovery">
        <p id="concert-poster-error">{{ messages.poster.failed }}</p>
        <button ref="retryButton" class="poster-retry" type="button" aria-describedby="concert-poster-error" @click="retryCurrent">
          <span>{{ messages.poster.retry }}</span>
        </button>
      </div>
    </div>
    <p v-else class="archive-empty" role="status">{{ messages.empty.concerts }}</p>
    <p class="sr-only" role="status">{{ announcement }}</p>
  </div>
</template>
