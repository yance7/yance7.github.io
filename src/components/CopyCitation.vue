<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { citationFormats, type CitationFormat, type CitationSet } from '../data/research-citations'
import { useLocale } from '../i18n'

const props = defineProps<{
  paperId: string
  citations: CitationSet
  busy: boolean
  writeCitation: (text: string, html?: string) => Promise<void> | undefined
}>()
const { messages } = useLocale()
const controls = ref<HTMLElement | null>(null)
const trigger = ref<HTMLButtonElement | null>(null)
const formats = ref<HTMLElement | null>(null)
const clientReady = ref(false)
const open = ref(false)
const state = ref<'idle' | 'copying' | 'success' | 'error'>('idle')
const controlsId = 'citation-formats-' + props.paperId
const triggerId = controlsId + '-trigger'
let listeners: AbortController | undefined
let reset: ReturnType<typeof setTimeout> | undefined

const status = computed(() => {
  if (state.value === 'copying') return messages.value.common.copyInProgress
  if (state.value === 'success') return messages.value.common.copied
  if (state.value === 'error') return messages.value.common.copyFailed
  return ''
})

function placeFormats() {
  const panel = formats.value
  const container = panel?.offsetParent
  if (!open.value || !panel || !container || !trigger.value) return

  const viewport = window.visualViewport
  const left = viewport?.offsetLeft ?? 0
  const top = viewport?.offsetTop ?? 0
  const width = viewport?.width ?? document.documentElement.clientWidth
  const height = viewport?.height ?? window.innerHeight
  const edge = 8
  const gap = 8
  const anchor = trigger.value.getBoundingClientRect()
  const bounds = container.getBoundingClientRect()
  const header = document.querySelector('.site-nav')?.getBoundingClientRect()
  const topEdge = header && header.top <= top + edge ? Math.max(top, header.bottom) + edge : top + edge
  const bottomEdge = top + height - edge

  panel.style.maxWidth = Math.max(0, width - 2 * edge) + 'px'
  const panelWidth = panel.offsetWidth
  const naturalHeight = panel.scrollHeight + panel.offsetHeight - panel.clientHeight
  // Keep the open group within reach if scrolling takes its trigger out of view.
  const belowTop = Math.max(topEdge, anchor.bottom + gap)
  const aboveBottom = Math.min(bottomEdge, anchor.top - gap)
  const roomBelow = Math.max(0, bottomEdge - belowTop)
  const roomAbove = Math.max(0, aboveBottom - topEdge)
  const above = roomBelow < naturalHeight && roomAbove > roomBelow
  panel.dataset.placement = above ? 'above' : 'below'
  panel.style.maxHeight = (above ? roomAbove : roomBelow) + 'px'
  panel.style.left = Math.max(left + edge, Math.min(anchor.left, left + width - panelWidth - edge)) - bounds.left + 'px'
  panel.style.top = (above ? aboveBottom - panel.offsetHeight : belowTop) - bounds.top + 'px'
}

function dismiss(restoreFocus: boolean) {
  open.value = false
  if (formats.value) delete formats.value.dataset.placement
  if (restoreFocus) trigger.value?.focus({ preventScroll: true })
}

function toggle() {
  if (props.busy) return
  if (open.value) {
    dismiss(true)
    return
  }
  open.value = true
  trigger.value?.focus({ preventScroll: true })
  void nextTick(placeFormats)
}

function closeFromOutside(event: Event) {
  const control = controls.value
  const target = event.target
  if (!open.value || !control || !(target instanceof Node) || control.contains(target)) return
  // WebKit can focus a containing landmark before it delivers a click to a button.
  if (event.type === 'focusin' && target.contains(control)) return
  dismiss(false)
}

function handleKeydown(event: KeyboardEvent) {
  if (!open.value || event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  dismiss(true)
}

async function copy(format: CitationFormat) {
  if (!open.value || props.busy) return
  const { text, html } = props.citations[format]
  const attempt = props.writeCitation(text, html)
  if (!attempt) return
  clearTimeout(reset)
  state.value = 'copying'
  dismiss(true)

  try {
    await attempt
    if (!clientReady.value) return
    state.value = 'success'
    reset = setTimeout(() => { state.value = 'idle' }, 2500)
  } catch {
    if (clientReady.value) state.value = 'error'
  }
}

onMounted(() => {
  clientReady.value = true
  listeners = new AbortController()
  const signal = listeners.signal
  document.addEventListener('pointerdown', closeFromOutside, { capture: true, signal })
  document.addEventListener('focusin', closeFromOutside, { signal })
  window.addEventListener('scroll', placeFormats, { capture: true, passive: true, signal })
  window.addEventListener('resize', placeFormats, { signal })
  window.visualViewport?.addEventListener('scroll', placeFormats, { passive: true, signal })
  window.visualViewport?.addEventListener('resize', placeFormats, { signal })
})

onUnmounted(() => {
  clientReady.value = false
  clearTimeout(reset)
  listeners?.abort()
})
</script>

<template>
  <div ref="controls" class="citation-controls" @keydown="handleKeydown">
    <button
      :id="triggerId"
      ref="trigger"
      class="tl-link copy-citation"
      type="button"
      :disabled="!clientReady"
      :aria-disabled="busy ? true : undefined"
      :aria-controls="controlsId"
      :aria-expanded="open"
      @click="toggle"
    >
      <svg class="copy-icon" aria-hidden="true" viewBox="0 0 16 16">
        <rect x="5" y="3" width="8" height="9" rx="1.5" />
        <path d="M3 6v6.5A1.5 1.5 0 0 0 4.5 14H10" />
      </svg>
      <span>{{ messages.common.copyCitation }}</span>
      <svg class="citation-chevron" aria-hidden="true" viewBox="0 0 12 12"><path d="m2.5 4.5 3.5 3 3.5-3" /></svg>
    </button>
    <div
      v-show="open"
      :id="controlsId"
      ref="formats"
      class="citation-formats"
      role="group"
      :aria-labelledby="triggerId"
    >
      <button v-for="format in citationFormats" :key="format.id" type="button" @click="copy(format.id)">
        {{ format.label }}
      </button>
    </div>
    <div class="citation-status" :data-state="state" role="status" aria-live="polite" aria-atomic="true">{{ status }}</div>
  </div>
</template>
