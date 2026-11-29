import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type ComputedRef } from 'vue'
import { buildHomeHeroIntroTimeline, shouldAnimateHomeHeroIntro } from '../utils/homeHeroIntro'
import { loadHomeGreetingFont } from '../utils/homeGreetingFont'

type IntroState = 'static' | 'typing' | 'complete'

interface NetworkInformation extends EventTarget {
  saveData?: boolean
}

export function useHomeHeroIntro(greeting: ComputedRef<string>, statement: ComputedRef<string>) {
  const state = ref<IntroState>('static')
  const fontState = ref<'loading' | 'ready' | 'fallback'>('loading')
  const animateParticles = ref(false)
  const isIntroActive = computed(() => state.value === 'typing')
  const introStartedAt = ref<number | null>(null)
  let finishTimer: number | undefined
  let motionPreference: MediaQueryList | undefined
  let connection: NetworkInformation | undefined
  let disposed = false

  function revealText() {
    delete document.documentElement.dataset.homeTypewriterPending
  }

  function showFinalState() {
    window.clearTimeout(finishTimer)
    introStartedAt.value = null
    animateParticles.value = false
    state.value = 'static'
    revealText()
  }

  function permitsMotion() {
    return shouldAnimateHomeHeroIntro({
      reducedMotion: motionPreference?.matches ?? true,
      saveData: connection?.saveData === true
    })
  }

  function stopForPreference() {
    if (!permitsMotion()) showFinalState()
  }

  watch([greeting, statement], showFinalState)

  onMounted(() => {
    motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
    connection = (navigator as Navigator & { connection?: NetworkInformation }).connection
    const root = document.documentElement

    if (root.dataset.homeTypewriterPending === 'true' && permitsMotion()) {
      // Once Vue is mounted, the font loader owns the remaining wait.
      root.dataset.homeTypewriterPending = 'font'
      state.value = 'typing'
      motionPreference.addEventListener('change', stopForPreference)
      connection?.addEventListener('change', stopForPreference)
      window.addEventListener('pagehide', showFinalState)
    }

    // Choose the font before showing the first glyph so the line breaks cannot
    // change underneath the cursor. The font loader has a bounded fallback.
    void loadHomeGreetingFont(`${greeting.value} ${statement.value}`).then((result) => {
      if (disposed) return
      fontState.value = result
      if (root.dataset.homeTypewriterPending !== 'font' || !permitsMotion() || window.scrollY !== 0) {
        showFinalState()
        return
      }

      introStartedAt.value = window.performance.now()
      animateParticles.value = true
      const { typingMs } = buildHomeHeroIntroTimeline(greeting.value, statement.value)
      finishTimer = window.setTimeout(() => { state.value = 'complete' }, typingMs)
      void nextTick(revealText)
    })
  })

  onBeforeUnmount(() => {
    disposed = true
    window.clearTimeout(finishTimer)
    motionPreference?.removeEventListener('change', stopForPreference)
    connection?.removeEventListener('change', stopForPreference)
    window.removeEventListener('pagehide', showFinalState)
  })

  return { state, fontState, animateParticles, isIntroActive, introStartedAt }
}
