export interface PreloadImage {
  src: string
  srcset?: string
  sizes?: string
  decoding?: 'async' | 'sync' | 'auto'
  fetchPriority?: 'high' | 'low' | 'auto'
  onload: ((event: Event) => unknown) | null
  onerror: ((event: Event) => unknown) | null
  decode?: () => Promise<void>
  removeAttribute?: (name: string) => void
}

export interface ImageLoadOptions {
  src: string
  srcset?: string
  sizes?: string
  fetchPriority?: 'high' | 'low' | 'auto'
  retrySrcsetWithDirectSource?: boolean
  timeoutMs?: number
  image?: PreloadImage
  signal?: AbortSignal
}

const defaultTimeoutMs = 10000

export function loadImage(
  options: ImageLoadOptions,
  createImage: () => PreloadImage = () => new Image()
) {
  const {
    src,
    srcset,
    sizes,
    fetchPriority,
    retrySrcsetWithDirectSource = true,
    timeoutMs = defaultTimeoutMs
  } = options
  const image = options.image ?? createImage()

  return new Promise<boolean>((resolve) => {
    let settled = false
    let fallbackAttempted = false
    const timer = globalThis.setTimeout(() => finish(false, true), Math.max(0, timeoutMs))

    function cleanup() {
      if (timer !== undefined) globalThis.clearTimeout(timer)
      image.onload = null
      image.onerror = null
      options.signal?.removeEventListener('abort', onAbort)
    }

    function finish(loaded: boolean, cancelRequest = false) {
      if (settled) return
      settled = true
      cleanup()
      if (cancelRequest) {
        image.removeAttribute?.('srcset')
        image.removeAttribute?.('sizes')
        image.srcset = ''
        image.sizes = ''
        image.src = ''
      }
      resolve(loaded)
    }

    function onAbort() {
      finish(false, true)
    }

    if (options.signal?.aborted) {
      finish(false, true)
      return
    }

    options.signal?.addEventListener('abort', onAbort, { once: true })

    function retryWithDirectSource() {
      fallbackAttempted = true
      image.removeAttribute?.('srcset')
      image.removeAttribute?.('sizes')
      image.srcset = ''
      image.sizes = ''
      image.src = src
    }

    image.decoding = 'async'
    if (fetchPriority) image.fetchPriority = fetchPriority
    if (srcset) image.srcset = srcset
    if (sizes) image.sizes = sizes
    image.onload = () => {
      let decode: Promise<void> | undefined
      try {
        decode = image.decode?.()
      } catch {
        finish(false)
        return
      }
      if (!decode) {
        finish(true)
        return
      }
      void decode.then(() => finish(true), () => finish(false))
    }
    image.onerror = () => {
      if (srcset && retrySrcsetWithDirectSource && !fallbackAttempted) {
        retryWithDirectSource()
        return
      }
      finish(false)
    }
    image.src = src
  })
}
