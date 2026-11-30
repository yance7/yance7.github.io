<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch, type Component } from 'vue'
import { getLocalizedPageMeta } from './data/locales'
import { useLocale } from './i18n'
import { useTheme } from './composables/useTheme'
import { useHomeScrollSnap } from './composables/useHomeScrollSnap'
import { revealForNavigation } from './directives/reveal'
import { decodeHashTarget } from './utils/navigation'
import { loadPageWithDeadline } from './utils/pageLoad'
import { isInInitialViewport } from './utils/reveal'
import { getPageLoader } from './pageLoaders'

import SiteHeader from './components/SiteHeader.vue'
import ArchiveHero from './components/ArchiveHero.vue'
import ConcertArchiveFallback from './components/ConcertArchiveFallback.vue'
import HomeHero from './components/HomeHero.vue'
import SiteFooter from './components/SiteFooter.vue'
import ScrollProgress from './components/ScrollProgress.vue'
import PageLoadError from './components/PageLoadError.vue'
import PageContentSkeleton from './components/PageContentSkeleton.vue'
import SitewideCursor from './components/SitewideCursor.vue'

import NotFoundPage from './pages/NotFoundPage.vue'

import type { SiteRenderContext } from './app/renderContext'

const props = defineProps<{ context: SiteRenderContext; initialPage?: Component }>()
const page = props.context.page
const initialHash = props.context.initialHash ?? ''
const isHome = page === 'home'
const deferHomeContent = isHome && !initialHash && !props.initialPage
const deferHomeHeroRuntime = isHome && (!initialHash || Boolean(props.initialPage))
const pageContentEnabled = ref(!deferHomeContent)
const homeHeroRuntimeEnabled = ref(!deferHomeHeroRuntime)
const { initTheme } = useTheme()
const { locale, messages } = useLocale()

type PageLoadState = 'loading' | 'ready' | 'error'

const pageLoader = page ? getPageLoader(page) : undefined
const pageLoadState = ref<PageLoadState>(props.initialPage ? 'ready' : pageLoader ? 'loading' : 'ready')
const showPageSkeleton = ref(false)
const pageLoadController = new AbortController()
let skeletonTimer: ReturnType<typeof setTimeout> | undefined
let disposed = false
let hashScrolled = false
let hashScrollCancelled = false
let hashScrollFrame: number | undefined
let homeContentObserver: PerformanceObserver | null = null
let homeContentFallbackTimer: ReturnType<typeof setTimeout> | undefined
let homePhotoFallbackCleanup: (() => void) | null = null
let homeContentPaintFrame: number | undefined
let hashScrollAttempts = 0
let pendingHashTarget: HTMLElement | undefined
let visibleConcertFooterLink: Element | undefined
let concertFooterFocus: { link: HTMLAnchorElement; visibleBounds?: { top: number; bottom: number } } | undefined
const hashScrollMaxAttempts = 120
const HOME_CONTENT_FALLBACK_MS = 2_000

function clearInitialHashMarker() {
  delete document.documentElement.dataset.initialHash
}

function restoreInitialHashUrl() {
  if (!initialHash) return
  if (window.location.hash !== initialHash) {
    window.history.replaceState(
      window.history.state,
      '',
      `${window.location.pathname}${window.location.search}${initialHash}`
    )
  }
}

function restoreInitialHash() {
  restoreInitialHashUrl()
  clearInitialHashMarker()
}

function findHorizontalScroller(target: HTMLElement) {
  const markedScroller = target.closest<HTMLElement>('[data-horizontal-scroll]')
  if (markedScroller) return markedScroller

  let ancestor = target.parentElement
  while (ancestor && ancestor !== document.body) {
    const style = getComputedStyle(ancestor)
    if (/auto|scroll|overlay/.test(style.overflowX)) return ancestor
    ancestor = ancestor.parentElement
  }
  return null
}

function scrollTargetVertically(target: HTMLElement) {
  const scrollMarginTop = Number.parseFloat(getComputedStyle(target).scrollMarginTop) || 0
  window.scrollTo({
    top: window.scrollY + target.getBoundingClientRect().top - scrollMarginTop,
    left: window.scrollX,
    behavior: 'auto'
  })
}

function scrollTargetHorizontally(target: HTMLElement, scroller: HTMLElement) {
  if (scroller.dataset.horizontalAlign === 'card') {
    scroller.dispatchEvent(new CustomEvent('rail-target', { detail: target }))
    return
  }
  const targetRect = target.getBoundingClientRect()
  const scrollerRect = scroller.getBoundingClientRect()
  const maxScrollLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth)
  const targetScrollLeft = scroller.scrollLeft + targetRect.left - scrollerRect.left
  scroller.scrollLeft = Math.max(0, Math.min(maxScrollLeft, targetScrollLeft))
}

function findHashTarget(id: string) {
  return document.getElementById(id)
    ?? Array.from(document.querySelectorAll<HTMLElement>('[data-anchor-id]'))
      .find((candidate) => candidate.dataset.anchorId === id)
    ?? null
}

function horizontalLayoutIsReady(scroller: HTMLElement) {
  if (scroller.dataset.horizontalAlign === 'card') return scroller.dataset.railReady === 'true'
  if (!scroller.hasAttribute('data-horizontal-scroll')) return true
  const anchorCount = scroller.querySelectorAll('[data-anchor-id]').length
  return anchorCount <= 1 || scroller.scrollWidth > scroller.clientWidth
}

function isHashTargetVisible(target: HTMLElement, horizontalScroller: HTMLElement | null) {
  const targetRect = target.getBoundingClientRect()
  const isVerticallyVisible = targetRect.bottom > 0 && targetRect.top < window.innerHeight
  if (!horizontalScroller) return isVerticallyVisible

  const scrollerRect = horizontalScroller.getBoundingClientRect()
  return isVerticallyVisible
    && targetRect.left >= scrollerRect.left
    && targetRect.right <= scrollerRect.right
}

function cancelPendingHashScroll() {
  if (hashScrolled || hashScrollCancelled || !initialHash) return
  hashScrollCancelled = true
  if (pendingHashTarget) {
    delete pendingHashTarget.dataset.hashTarget
    pendingHashTarget = undefined
  }
  if (hashScrollFrame !== undefined) {
    window.cancelAnimationFrame(hashScrollFrame)
    hashScrollFrame = undefined
  }
  clearInitialHashMarker()
}

function handleHashChange() {
  if (window.location.hash !== initialHash) cancelPendingHashScroll()
}

function enableHomeContent() {
  if (disposed || (pageContentEnabled.value && homeHeroRuntimeEnabled.value)) return
  if (homeContentPaintFrame !== undefined) {
    window.cancelAnimationFrame(homeContentPaintFrame)
    homeContentPaintFrame = undefined
  }
  homeContentObserver?.disconnect()
  homeContentObserver = null
  homePhotoFallbackCleanup?.()
  homePhotoFallbackCleanup = null
  clearTimeout(homeContentFallbackTimer)
  homeContentFallbackTimer = undefined
  pageContentEnabled.value = true
  homeHeroRuntimeEnabled.value = true
  document.documentElement.dataset.homeHeroPhotoReady = 'true'
  window.dispatchEvent(new Event('home-hero-photo-ready'))
}

function enableHomeHeroRuntime() {
  if (disposed || homeHeroRuntimeEnabled.value) return
  homeHeroRuntimeEnabled.value = true
}

function scheduleHomeContentAfterHeroPaint() {
  if (disposed || pageContentEnabled.value || homeContentPaintFrame !== undefined) return
  homeContentPaintFrame = window.requestAnimationFrame(() => {
    homeContentPaintFrame = window.requestAnimationFrame(() => {
      homeContentPaintFrame = undefined
      enableHomeContent()
    })
  })
}

function scheduleHomeContentFallback() {
  homeContentFallbackTimer = window.setTimeout(enableHomeContent, HOME_CONTENT_FALLBACK_MS)
  const photo = document.querySelector<HTMLImageElement>('.home-hero-slideshow__image--current')
  if (!photo) {
    window.requestAnimationFrame(() => window.requestAnimationFrame(enableHomeContent))
    return
  }

  let settled = false
  const cleanup = () => {
    photo.removeEventListener('load', loaded)
    photo.removeEventListener('error', failed)
  }
  const finish = (decode: boolean) => {
    if (settled) return
    settled = true
    cleanup()
    homePhotoFallbackCleanup = null
    if (!decode) {
      enableHomeContent()
      return
    }
    const decoded = typeof photo.decode === 'function' ? photo.decode().catch(() => undefined) : Promise.resolve()
    void decoded.then(() => window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      if (disposed || pageContentEnabled.value) return
      clearTimeout(homeContentFallbackTimer)
      homeContentFallbackTimer = window.setTimeout(enableHomeContent, 250)
    })))
  }
  const loaded = () => finish(true)
  const failed = () => finish(false)
  photo.addEventListener('load', loaded)
  photo.addEventListener('error', failed)
  homePhotoFallbackCleanup = cleanup

  if (photo.complete) {
    if (photo.naturalWidth > 0) loaded()
    else failed()
  }
}

function scheduleHashScroll() {
  if (hashScrollFrame !== undefined) return
  if (hashScrollAttempts >= hashScrollMaxAttempts) {
    scrollToHashTarget(true)
    return
  }

  hashScrollFrame = window.requestAnimationFrame(() => {
    hashScrollFrame = undefined
    hashScrollAttempts += 1
    scrollToHashTarget()
  })
}

function scrollToHashTarget(force = false) {
  if (hashScrolled || hashScrollCancelled || !initialHash || hashScrollFrame !== undefined) return
  if (window.location.hash && window.location.hash !== initialHash) {
    cancelPendingHashScroll()
    return
  }
  const id = decodeHashTarget(initialHash)
  if (!id) {
    restoreInitialHash()
    hashScrolled = true
    return
  }
  const target = findHashTarget(id)
  if (!target) {
    restoreInitialHash()
    hashScrolled = true
    return
  }
  // Keep the address shareable while positioning waits for layout or RAF.
  // The marker still protects header/font readiness until positioning finishes.
  restoreInitialHashUrl()
  pendingHashTarget = target
  target.dataset.hashTarget = 'true'
  revealForNavigation(target)

  const horizontalScroller = findHorizontalScroller(target)
  if (!force && horizontalScroller && !horizontalLayoutIsReady(horizontalScroller)) {
    scheduleHashScroll()
    return
  }

  if (!horizontalScroller) {
    target.scrollIntoView({ block: 'start', behavior: 'auto' })
  } else {
    const targetRect = target.getBoundingClientRect()
    const scrollerRect = horizontalScroller.getBoundingClientRect()
    const isHorizontallyVisible = targetRect.left >= scrollerRect.left && targetRect.right <= scrollerRect.right
    if (isHorizontallyVisible && horizontalScroller.dataset.horizontalAlign !== 'card') scrollTargetVertically(target)
    else {
      scrollTargetHorizontally(target, horizontalScroller)
      scrollTargetVertically(target)
    }
  }

  if (!isHashTargetVisible(target, horizontalScroller)) {
    if (force) {
      hashScrolled = true
      pendingHashTarget = undefined
      restoreInitialHash()
      return
    }
    scheduleHashScroll()
    return
  }

  hashScrolled = true
  pendingHashTarget = undefined
  restoreInitialHash()
}

onMounted(() => {
  initTheme()
  window.addEventListener('hashchange', handleHashChange)
  if (deferHomeHeroRuntime) {
    if (initialHash || document.documentElement.dataset.homeHeroPhotoReady === 'true') enableHomeHeroRuntime()
    else window.addEventListener('home-hero-photo-ready', enableHomeHeroRuntime, { once: true })
  }
  if (!deferHomeContent) return
  if (window.matchMedia('(forced-colors: active)').matches) {
    enableHomeContent()
    return
  }

  scheduleHomeContentFallback()
  try {
    if (!PerformanceObserver.supportedEntryTypes?.includes('largest-contentful-paint')) {
      throw new Error('Largest Contentful Paint observation is unavailable')
    }
    homeContentObserver = new PerformanceObserver((entries) => {
      const hasHeroPhotoPaint = entries.getEntries().some((entry) => {
        const candidate = (entry as PerformanceEntry & { element?: Element | null }).element
        return candidate?.classList.contains('home-hero-slideshow__image') === true
      })
      if (hasHeroPhotoPaint) scheduleHomeContentAfterHeroPaint()
    })
    homeContentObserver.observe({ type: 'largest-contentful-paint', buffered: true })
  } catch {
    homeContentObserver?.disconnect()
    homeContentObserver = null
  }
})
onBeforeUnmount(() => {
  disposed = true
  pageLoadController.abort()
  clearTimeout(skeletonTimer)
  clearTimeout(homeContentFallbackTimer)
  window.removeEventListener('home-hero-photo-ready', enableHomeHeroRuntime)
  if (homeContentPaintFrame !== undefined) window.cancelAnimationFrame(homeContentPaintFrame)
  homeContentObserver?.disconnect()
  homePhotoFallbackCleanup?.()
  homePhotoFallbackCleanup = null
  window.removeEventListener('hashchange', handleHashChange)
  if (hashScrollFrame !== undefined) window.cancelAnimationFrame(hashScrollFrame)
  clearConcertFooterFocus()
})
watch(pageLoadState, async (state) => {
  if (state !== 'ready') return
  await nextTick()
  scrollToHashTarget()
}, { immediate: true })

function recordConcertFooterPosition() {
  if (!concertFooterFocus || document.activeElement !== concertFooterFocus.link) return
  const { top, bottom } = concertFooterFocus.link.getBoundingClientRect()
  if (isInInitialViewport({ top, bottom }, window.innerHeight)) {
    concertFooterFocus.visibleBounds = { top: top + window.scrollY, bottom: bottom + window.scrollY }
  }
}

function trackConcertFooterFocus(event: FocusEvent) {
  if (page !== 'concerts' || pageLoadState.value !== 'loading' || !(event.target instanceof HTMLAnchorElement)) return
  concertFooterFocus = { link: event.target }
  window.addEventListener('scroll', recordConcertFooterPosition, { passive: true })
  // Native focus scrolling and the focus reveal both settle in this turn.
  queueMicrotask(recordConcertFooterPosition)
}

function clearConcertFooterFocus() {
  if (!concertFooterFocus) return
  concertFooterFocus = undefined
  window.removeEventListener('scroll', recordConcertFooterPosition)
}

async function loadPage() {
  if (!pageLoader) throw new Error('Page loader is unavailable')
  skeletonTimer = setTimeout(() => {
    if (!disposed && pageLoadState.value === 'loading') showPageSkeleton.value = true
  }, 150)
  try {
    const component = await loadPageWithDeadline(pageLoader, { signal: pageLoadController.signal })
    if (page === 'concerts' && !disposed) {
      const focusedLink = document.activeElement?.closest('.site-footer a')
      const priorBounds = concertFooterFocus?.link === focusedLink ? concertFooterFocus?.visibleBounds : undefined
      // Compare at the current scroll offset so late reflow does not look like
      // scrolling away, even while the browser is finishing the focus scroll.
      const previousPositionInView = priorBounds && isInInitialViewport({
        top: priorBounds.top - window.scrollY,
        bottom: priorBounds.bottom - window.scrollY
      }, window.innerHeight)
      if (focusedLink && (previousPositionInView || isInInitialViewport(focusedLink.getBoundingClientRect(), window.innerHeight))) {
        visibleConcertFooterLink = focusedLink
      }
    }
    return component
  } catch {
    if (!disposed) {
      pageLoadState.value = 'error'
      const keepInitialHash = !hashScrollCancelled && (!window.location.hash || window.location.hash === initialHash)
      cancelPendingHashScroll()
      if (keepInitialHash) restoreInitialHash()
    }
    return PageLoadError
  } finally {
    clearTimeout(skeletonTimer)
    clearConcertFooterFocus()
    if (!disposed) showPageSkeleton.value = false
  }
}

async function handlePageResolved() {
  if (disposed) return
  await nextTick()
  if (disposed) return
  if (pageLoadState.value === 'error') {
    if (page === 'concerts') {
      // The error panel and fallback archive now share their final layout.
      const id = decodeHashTarget(window.location.hash)
      if (id?.startsWith('concert-')) document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'instant' })
    }
    return
  }
  if (pageLoadState.value !== 'loading') return
  scrollToHashTarget()
  pageLoadState.value = 'ready'
  const focusedLink = visibleConcertFooterLink
  visibleConcertFooterLink = undefined
  if (!focusedLink) return
  // The ready layout can move the footer again when the loading min-height is removed.
  await nextTick()
  if (!disposed && document.activeElement === focusedLink) {
    focusedLink.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }
}

useHomeScrollSnap(isHome, computed(() => pageLoadState.value === 'ready'))
const isError = !page
const meta = computed(() => getLocalizedPageMeta(locale.value, page ?? 'home'))

const currentPage = props.initialPage ?? (pageLoader ? defineAsyncComponent(loadPage) : NotFoundPage)
</script>

<template>
  <div class="site-shell" :data-page-load-state="pageLoadState">
    <a class="skip-link" href="#main">{{ messages.accessibility.skipToMain }}</a>
    <div class="ambient ambient-one"></div>
    <div class="ambient ambient-two"></div>
    <div class="grain"></div>
    <SitewideCursor />

    <SiteHeader :page="page" />

    <main id="main" tabindex="-1">
      <ScrollProgress v-if="page" />

      <HomeHero
        v-if="isHome"
        :runtime-enabled="homeHeroRuntimeEnabled"
      />

      <ArchiveHero
        v-else-if="!isError"
        :page="page ?? '404'"
        :kicker="meta.kicker"
        :heading="meta.title"
        :copy="meta.copy"
        :credit="meta.credit"
      />

      <component v-if="initialPage" :is="initialPage" />

      <Suspense v-else-if="pageContentEnabled" @resolve="handlePageResolved">
        <component :is="currentPage" />
        <template #fallback><PageContentSkeleton v-if="showPageSkeleton" /></template>
      </Suspense>
      <section v-if="page === 'concerts' && pageLoadState === 'error'" class="content">
        <ConcertArchiveFallback fragment-targets />
      </section>
    </main>

    <SiteFooter
      v-if="page === 'concerts' || pageLoadState !== 'loading'"
      @focusin="trackConcertFooterFocus"
      @focusout="clearConcertFooterFocus"
    />
  </div>
</template>
