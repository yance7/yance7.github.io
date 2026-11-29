import { describe, expect, it, vi } from 'vitest'
import { createWoodenFishAudio } from '../src/utils/woodenFishAudio'

class TestAudioContext extends EventTarget {
  state: AudioContextState = 'running'
  currentTime = 0
  readonly sampleRate = 48000
  readonly destination = {}
  readonly starts: number[] = []
  readonly resumeRequests: { resolve: () => void; reject: (error: Error) => void }[] = []

  createBuffer = vi.fn((channels: number, samples: number, sampleRate: number) => {
    const waveform = new Float32Array(samples)
    return { numberOfChannels: channels, sampleRate, getChannelData: () => waveform }
  })

  createBufferSource = vi.fn(() => ({
    buffer: null as AudioBuffer | null,
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(() => { this.starts.push(this.currentTime) }),
    onended: null as (() => void) | null
  }))

  resume = vi.fn(() => new Promise<void>((resolve, reject) => {
    this.resumeRequests.push({ resolve, reject })
  }))

  close = vi.fn(async () => { this.changeState('closed') })

  changeState(nextState: AudioContextState) {
    this.state = nextState
    this.dispatchEvent(new Event('statechange'))
  }

  asNativeContext() { return this as unknown as AudioContext }
}

describe('wooden fish audio', () => {
  it('starts one short strike per hit at independent intervals with a running context', async () => {
    const context = new TestAudioContext()
    const createContext = vi.fn(() => context.asNativeContext())
    const audio = createWoodenFishAudio(createContext)

    expect(createContext).not.toHaveBeenCalled()
    for (const time of [0, .02, .08, .24]) {
      context.currentTime = time
      const strike = audio.strike()
      expect(context.starts.at(-1)).toBe(time)
      expect(await strike).toBe('played')
    }

    expect(context.starts).toEqual([0, .02, .08, .24])
    expect(context.resume).not.toHaveBeenCalled()
    expect(createContext).toHaveBeenCalledOnce()
    expect(context.createBuffer).toHaveBeenCalledOnce()
    const buffer = context.createBuffer.mock.results[0]!.value as ReturnType<TestAudioContext['createBuffer']>
    const { numberOfChannels, sampleRate, getChannelData } = buffer
    const waveform = getChannelData()
    const peak = waveform.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0)
    expect(numberOfChannels).toBe(1)
    expect(waveform.length / sampleRate).toBeGreaterThan(.1)
    expect(waveform.length / sampleRate).toBeLessThan(.2)
    expect(peak).toBeGreaterThan(.1)
    expect(peak).toBeLessThan(.5)
    expect(waveform[0]).toBe(0)
    expect(Math.abs(waveform.at(-1)!)).toBeLessThan(.0001)
  })

  it('calls resume synchronously for each eligible hit and plays only the latest pending hit', async () => {
    const context = new TestAudioContext()
    context.state = 'suspended'
    const audio = createWoodenFishAudio(() => context.asNativeContext())

    const first = audio.strike()
    expect(context.resume).toHaveBeenCalledOnce()
    context.changeState('interrupted')
    const middle = audio.strike()
    const latest = audio.strike()
    expect(context.resume).toHaveBeenCalledTimes(3)
    expect(context.starts).toEqual([])

    context.changeState('running')
    context.resumeRequests[0]!.resolve()
    expect(await first).toBeUndefined()
    expect(context.starts).toEqual([])
    context.resumeRequests[2]!.resolve()
    expect(await latest).toBe('played')
    context.resumeRequests[1]!.resolve()
    expect(await middle).toBeUndefined()
    expect(context.starts).toEqual([0])
  })

  it('drops pending playback and disconnects active sound when the page silences the instrument', async () => {
    const context = new TestAudioContext()
    const audio = createWoodenFishAudio(() => context.asNativeContext())
    expect(await audio.strike()).toBe('played')
    const liveSource = context.createBufferSource.mock.results[0]!.value

    audio.silence()
    expect(liveSource.disconnect).toHaveBeenCalledOnce()
    context.changeState('suspended')
    const pending = audio.strike()
    audio.silence()
    context.changeState('running')
    context.resumeRequests[0]!.resolve()

    expect(await pending).toBeUndefined()
    expect(context.starts).toEqual([0])
    expect(await audio.strike()).toBe('played')
    expect(context.starts).toEqual([0, 0])
  })

  it('silences a live tail on interruption and rebuilds a closed context for the next strike', async () => {
    const first = new TestAudioContext()
    const replacement = new TestAudioContext()
    const createContext = vi.fn(() => replacement.asNativeContext()).mockReturnValueOnce(first.asNativeContext())
    const audio = createWoodenFishAudio(createContext)
    expect(await audio.strike()).toBe('played')
    const liveSource = first.createBufferSource.mock.results[0]!.value

    first.changeState('interrupted')
    expect(liveSource.disconnect).toHaveBeenCalledOnce()
    const pending = audio.strike()
    first.changeState('closed')
    expect(await audio.strike()).toBe('played')
    first.resumeRequests[0]!.resolve()

    expect(await pending).toBeUndefined()
    expect(createContext).toHaveBeenCalledTimes(2)
    expect(first.starts).toEqual([0])
    expect(replacement.starts).toEqual([0])
  })

  it('reports unavailable audio for missing APIs or a failed resume and recovers on a new hit', async () => {
    const unavailable = createWoodenFishAudio(() => undefined)
    expect(await unavailable.strike()).toBe('unavailable')

    const context = new TestAudioContext()
    context.state = 'interrupted'
    const audio = createWoodenFishAudio(() => context.asNativeContext())
    const first = audio.strike()
    context.resumeRequests[0]!.reject(new Error('Audio unavailable'))
    expect(await first).toBe('unavailable')
    expect(context.starts).toEqual([])

    const retry = audio.strike()
    context.changeState('running')
    context.resumeRequests[1]!.resolve()
    expect(await retry).toBe('played')
    expect(context.starts).toEqual([0])
  })

  it('expires an unresolved resume promptly and leaves playback available for a fresh hit', async () => {
    vi.useFakeTimers()
    try {
      const context = new TestAudioContext()
      context.state = 'suspended'
      const audio = createWoodenFishAudio(() => context.asNativeContext())
      const settled = vi.fn()

      void audio.strike().then(settled)
      expect(context.resume).toHaveBeenCalledOnce()
      await vi.advanceTimersByTimeAsync(499)
      expect(settled).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      expect(settled).toHaveBeenCalledExactlyOnceWith('unavailable')

      context.changeState('running')
      context.resumeRequests[0]!.resolve()
      await vi.advanceTimersByTimeAsync(0)
      expect(context.starts).toEqual([])
      expect(await audio.strike()).toBe('played')
      expect(context.starts).toEqual([0])
    } finally {
      vi.useRealTimers()
    }
  })

  it('checks the monotonic deadline when a resumed context wins before paused timers run', async () => {
    const time = vi.spyOn(performance, 'now').mockReturnValue(100)
    try {
      const context = new TestAudioContext()
      context.state = 'interrupted'
      const audio = createWoodenFishAudio(() => context.asNativeContext())
      const pending = audio.strike()

      time.mockReturnValue(601)
      context.changeState('running')
      context.resumeRequests[0]!.resolve()

      expect(await pending).toBe('unavailable')
      expect(context.starts).toEqual([])
      expect(await audio.strike()).toBe('played')
    } finally {
      time.mockRestore()
    }
  })

  it('closes audio on disposal without reviving pending or later hits', async () => {
    const context = new TestAudioContext()
    context.state = 'suspended'
    const createContext = vi.fn(() => context.asNativeContext())
    const audio = createWoodenFishAudio(createContext)
    const pending = audio.strike()

    audio.dispose()
    expect(context.close).toHaveBeenCalledOnce()
    context.resumeRequests[0]!.resolve()
    expect(await pending).toBeUndefined()
    expect(await audio.strike()).toBeUndefined()
    expect(createContext).toHaveBeenCalledOnce()
    expect(context.starts).toEqual([])
  })
})
