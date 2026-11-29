const strikeSeconds = .14
const resumeWindowMs = 500

function createBrowserAudioContext() {
  const AudioContext = window.AudioContext ?? (window as Window & {
    webkitAudioContext?: typeof window.AudioContext
  }).webkitAudioContext
  return AudioContext ? new AudioContext() : undefined
}

function createStrikeBuffer(context: AudioContext) {
  const { sampleRate } = context
  const buffer = context.createBuffer(1, Math.round(sampleRate * strikeSeconds), sampleRate)
  const samples = buffer.getChannelData(0)
  const turn = 2 * Math.PI

  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate
    // Damped, inharmonic resonances with a short mallet transient.
    const body = .24 * Math.sin(turn * 680 * time) * Math.exp(-40 * time)
    const chamber = .12 * Math.sin(turn * 1080 * time) * Math.exp(-82 * time)
    const mallet = .07 * Math.sin(turn * 1765 * time) * Math.exp(-280 * time)
    const envelope = Math.min(1, time / .0007, (strikeSeconds - time) / .009)
    samples[index] = (body + chamber + mallet) * envelope
  }

  return buffer
}

export function createWoodenFishAudio(createContext = createBrowserAudioContext) {
  let context: AudioContext | undefined
  let strikeBuffer: AudioBuffer | undefined
  let latestStrike = 0
  let cancelResume: (() => void) | undefined
  let disposed = false
  const sources = new Set<AudioBufferSourceNode>()

  function disconnectSources() {
    for (const source of sources) source.disconnect()
    sources.clear()
  }

  function handleStateChange() {
    if (context?.state !== 'running') disconnectSources()
  }

  function releaseContext() {
    context?.removeEventListener('statechange', handleStateChange)
    context = undefined
    strikeBuffer = undefined
  }

  function silence() {
    latestStrike += 1
    cancelResume?.()
    disconnectSources()
  }

  function resumeForStrike(current: AudioContext) {
    const resume = current.resume()
    return new Promise<boolean>(resolve => {
      const timer = setTimeout(cancel, resumeWindowMs)
      function finish(resumed: boolean) {
        if (cancelResume !== cancel) return
        cancelResume = undefined
        clearTimeout(timer)
        resolve(resumed)
      }
      function cancel() { finish(false) }

      cancelResume = cancel
      void resume.then(() => finish(true), cancel)
    })
  }

  async function strike(): Promise<'played' | 'unavailable' | undefined> {
    if (disposed) return
    const hit = ++latestStrike
    cancelResume?.()

    try {
      if (context?.state === 'closed') {
        disconnectSources()
        releaseContext()
      }
      if (!context) {
        context = createContext()
        if (!context) return 'unavailable'
        context.addEventListener('statechange', handleStateChange)
      }

      const current = context
      if (current.state !== 'running') {
        disconnectSources()
        const expiresAt = performance.now() + resumeWindowMs
        const resumed = await resumeForStrike(current)
        if (hit !== latestStrike || context !== current) return
        // Timers can wait while the page is suspended. The strike still expires on time.
        if (!resumed || performance.now() >= expiresAt) return 'unavailable'
      }
      if (current.state !== 'running') return 'unavailable'

      strikeBuffer ??= createStrikeBuffer(current)
      const source = current.createBufferSource()
      source.buffer = strikeBuffer
      source.onended = () => {
        if (sources.delete(source)) source.disconnect()
      }
      try {
        source.connect(current.destination)
        source.start()
        sources.add(source)
      } catch (error) {
        source.disconnect()
        throw error
      }
      return 'played'
    } catch {
      if (hit === latestStrike) return 'unavailable'
    }
  }

  function dispose() {
    disposed = true
    silence()
    const previous = context
    releaseContext()
    if (previous && previous.state !== 'closed') void previous.close().catch(() => undefined)
  }

  return { strike, silence, dispose }
}
