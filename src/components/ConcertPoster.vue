<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ConcertPoster as PosterInfo } from '../data/types'
import { useLocale } from '../i18n'
import { concertPosterPresentation, thumbnailFallbackUrl, thumbnailUrl } from '../utils/concertMedia'

const props = defineProps<{ poster: PosterInfo; eager?: boolean }>()
const { messages } = useLocale()
const containerRef = ref<HTMLElement | null>(null)
const imageRef = ref<HTMLImageElement | null>(null)
const state = ref<'idle' | 'loading' | 'ready' | 'error'>('idle')
const requestId = ref(0)
const jpegFallback = ref(false)
const showSkeleton = ref(false)
let observer: IntersectionObserver | undefined
let skeletonTimer: ReturnType<typeof setTimeout> | undefined
let deadline: ReturnType<typeof setTimeout> | undefined
let nearViewport = false
let mounted = false
let fallbackFrame: number | undefined

function updateFallbackVisibility() {
  fallbackFrame = undefined
  const rect = containerRef.value?.getBoundingClientRect()
  nearViewport = !!rect && rect.bottom >= -200 && rect.top <= innerHeight + 200 && rect.right >= -200 && rect.left <= innerWidth + 200
  if (nearViewport) startLoading()
}

function scheduleFallbackVisibility() {
  if (fallbackFrame === undefined) fallbackFrame = requestAnimationFrame(updateFallbackVisibility)
}

function clearTimers() {
  clearTimeout(skeletonTimer)
  clearTimeout(deadline)
  skeletonTimer = undefined
  deadline = undefined
}

function finishError() {
  state.value = 'error'
  showSkeleton.value = false
  clearTimers()
}

function startLoading() {
  if (!mounted || state.value !== 'idle') return
  state.value = 'loading'
  const attempt = requestId.value
  skeletonTimer = setTimeout(() => {
    if (attempt === requestId.value && state.value === 'loading') showSkeleton.value = true
  }, 120)
  deadline = setTimeout(() => {
    if (attempt === requestId.value && state.value === 'loading') finishError()
  }, 12000)
}

function isCurrent(image: HTMLImageElement, attempt: number) {
  return mounted && image === imageRef.value && attempt === requestId.value && (state.value === 'idle' || state.value === 'loading')
}

function failImage(image: HTMLImageElement, attempt: number) {
  if (!isCurrent(image, attempt)) return
  if (!jpegFallback.value) {
    jpegFallback.value = true
    void nextTick(checkCachedImage)
  } else finishError()
}

async function settleImage(image: HTMLImageElement, attempt: number) {
  if (!isCurrent(image, attempt)) return
  if (!image.naturalWidth) {
    failImage(image, attempt)
    return
  }
  try {
    await image.decode()
    if (!isCurrent(image, attempt)) return
    state.value = 'ready'
    showSkeleton.value = false
    clearTimers()
  } catch {
    failImage(image, attempt)
  }
}

function checkCachedImage() {
  const image = imageRef.value
  if (image?.complete && image.currentSrc) void settleImage(image, Number(image.dataset.requestId))
}

function onImageLoad(event: Event) {
  const image = event.currentTarget as HTMLImageElement
  void settleImage(image, Number(image.dataset.requestId))
}

function onImageError(event: Event) {
  const image = event.currentTarget as HTMLImageElement
  failImage(image, Number(image.dataset.requestId))
}

function resetRequest() {
  requestId.value += 1
  clearTimers()
  jpegFallback.value = false
  showSkeleton.value = false
  state.value = 'idle'
  if (nearViewport || props.eager) startLoading()
  void nextTick(checkCachedImage)
}

function retry() {
  resetRequest()
  startLoading()
}

defineExpose({ state, retry })

watch(() => props.poster.file, () => { if (mounted) resetRequest() }, { flush: 'post' })
watch(() => props.eager, eager => { if (eager) startLoading() })

onMounted(() => {
  mounted = true
  resetRequest()
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(entries => {
      nearViewport = entries.some(entry => entry.isIntersecting)
      if (nearViewport) startLoading()
    }, { rootMargin: '200px' })
    if (containerRef.value) observer.observe(containerRef.value)
  } else {
    window.addEventListener('scroll', scheduleFallbackVisibility, { capture: true, passive: true })
    window.addEventListener('resize', scheduleFallbackVisibility)
    updateFallbackVisibility()
  }
})

onBeforeUnmount(() => {
  mounted = false
  requestId.value += 1
  observer?.disconnect()
  window.removeEventListener('scroll', scheduleFallbackVisibility, true)
  window.removeEventListener('resize', scheduleFallbackVisibility)
  if (fallbackFrame !== undefined) cancelAnimationFrame(fallbackFrame)
  clearTimers()
})
</script>

<template>
  <div
    ref="containerRef"
    class="concert-poster"
    :data-poster-state="state"
    :data-poster-ratio="concertPosterPresentation(poster).kind"
    :style="{ aspectRatio: concertPosterPresentation(poster).aspectRatio }"
    :aria-busy="state === 'loading'"
  >
    <picture :key="requestId" class="poster-foreground-layer">
      <source v-if="!jpegFallback" :srcset="thumbnailUrl(poster.file)" type="image/webp">
      <img
        :key="requestId + '-' + (jpegFallback ? 'jpeg' : 'webp')"
        ref="imageRef"
        :data-request-id="requestId"
        class="poster-foreground"
        :style="{ objectPosition: poster.cropPosition }"
        :src="thumbnailFallbackUrl(poster.file)"
        alt=""
        :width="poster.width"
        :height="poster.height"
        :loading="eager ? 'eager' : 'lazy'"
        decoding="async"
        draggable="false"
        @load="onImageLoad"
        @error="onImageError"
      >
    </picture>
    <span v-if="state === 'loading'" class="sr-only" role="status" aria-live="off">{{ messages.poster.loading }}</span>
    <div v-if="showSkeleton" class="poster-skeleton" aria-hidden="true"></div>
    <div v-if="state === 'error'" class="poster-error" aria-hidden="true"></div>
  </div>
</template>
