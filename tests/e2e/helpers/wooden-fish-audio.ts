import type { Page } from '@playwright/test'

interface StrikeGesture {
  trusted: boolean
  active: boolean | null
}

interface AudioSnapshot {
  atMs: number
  state: AudioContextState
  audioTime: number
}

interface ResumeTiming {
  request: AudioSnapshot
  settlement?: AudioSnapshot & { outcome: 'resolved' | 'rejected'; elapsedMs: number; error?: string }
}

interface AudioEvidence {
  supported: boolean
  startupActive: boolean | null
  initialAudio: { contexts: number; starts: number } | null
  clicks: StrikeGesture[]
  touchEnds: number
  repeatKeys: string[]
  constructors: (StrikeGesture | null)[]
  resumes: (StrikeGesture | null)[]
  resumeTimings: ResumeTiming[]
  contextStates: AudioSnapshot[]
  notices: { atMs: number; text: string }[]
  starts: { state: AudioContextState; duration: number; at: number; peak: number }[]
}

interface InstrumentedWindow extends Window {
  woodenFishEvidence: AudioEvidence
  suspendWoodenFishAudio?: () => Promise<void>
}

function installProbe() {
  const instrumented = window as unknown as InstrumentedWindow
  const audioWindow = window as typeof window & { webkitAudioContext?: typeof AudioContext }
  const native = audioWindow.AudioContext ?? audioWindow.webkitAudioContext
  const evidence: AudioEvidence = {
    supported: Boolean(native),
    startupActive: navigator.userActivation?.isActive ?? null,
    initialAudio: null,
    clicks: [],
    touchEnds: 0,
    repeatKeys: [],
    constructors: [],
    resumes: [],
    resumeTimings: [],
    contextStates: [],
    notices: [],
    starts: []
  }
  instrumented.woodenFishEvidence = evidence
  let activeGesture: StrikeGesture | null = null
  let noticeObserver: MutationObserver | undefined

  const isStrike = (event: Event) => event.target instanceof Element && Boolean(event.target.closest('.wooden-fish-strike'))
  document.addEventListener('click', event => {
    if (!isStrike(event)) return
    evidence.initialAudio ??= { contexts: evidence.constructors.length, starts: evidence.starts.length }
    activeGesture = { trusted: event.isTrusted, active: navigator.userActivation?.isActive ?? null }
    evidence.clicks.push(activeGesture)

    const notice = document.querySelector('.wooden-fish-notice')
    if (notice && !noticeObserver) {
      noticeObserver = new MutationObserver(() => {
        evidence.notices.push({ atMs: performance.now(), text: notice.textContent?.trim() ?? '' })
      })
      noticeObserver.observe(notice, { childList: true, characterData: true, subtree: true })
    }
  }, true)
  document.addEventListener('click', () => { activeGesture = null })
  document.addEventListener('keydown', event => {
    if (isStrike(event) && event.isTrusted && event.repeat) evidence.repeatKeys.push(event.key)
  }, true)
  document.addEventListener('touchend', event => {
    if (isStrike(event) && event.isTrusted) evidence.touchEnds += 1
  }, true)

  if (!native) return

  const snapshot = (context: AudioContext): AudioSnapshot => ({
    atMs: performance.now(),
    state: context.state,
    audioTime: context.currentTime
  })

  class ObservedContext extends native {
    private readonly analyser = this.createAnalyser()

    constructor() {
      super()
      this.analyser.fftSize = 32768
      this.analyser.connect(super.destination)
      instrumented.suspendWoodenFishAudio = () => this.suspend()
      evidence.constructors.push(activeGesture)
      evidence.contextStates.push(snapshot(this))
      this.addEventListener('statechange', () => evidence.contextStates.push(snapshot(this)))
    }

    // Route the native graph through an analyser before the hardware destination.
    get destination() { return this.analyser as unknown as AudioDestinationNode }

    resume() {
      evidence.resumes.push(activeGesture)
      const timing: ResumeTiming = { request: snapshot(this) }
      evidence.resumeTimings.push(timing)
      const pending = super.resume()
      const settle = (outcome: 'resolved' | 'rejected', error?: string) => {
        const settled = snapshot(this)
        timing.settlement = { ...settled, outcome, elapsedMs: settled.atMs - timing.request.atMs, error }
      }
      void pending.then(() => settle('resolved'), error => settle('rejected', String(error)))
      return pending
    }

    createBufferSource() {
      const source = super.createBufferSource()
      const start = source.start.bind(source)
      source.start = (...args: Parameters<typeof source.start>) => {
        start(...args)
        const strike = { state: this.state, duration: source.buffer?.duration ?? 0, at: this.currentTime, peak: 0 }
        evidence.starts.push(strike)
        const samples = new Float32Array(this.analyser.fftSize)
        const measure = () => {
          this.analyser.getFloatTimeDomainData(samples)
          strike.peak = samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), strike.peak)
          if (strike.peak < .01 && this.currentTime < strike.at + .6) requestAnimationFrame(measure)
        }
        requestAnimationFrame(measure)
      }
      return source
    }
  }

  Object.defineProperty(window, audioWindow.AudioContext ? 'AudioContext' : 'webkitAudioContext', {
    configurable: true,
    value: ObservedContext
  })
}

export function observeWoodenFishAudio(page: Page) { return page.addInitScript(installProbe) }

export function audioEvidence(page: Page) {
  return page.evaluate(() => (window as unknown as InstrumentedWindow).woodenFishEvidence)
}

export function suspendWoodenFishAudio(page: Page) {
  return page.evaluate(() => (window as unknown as InstrumentedWindow).suspendWoodenFishAudio?.())
}
