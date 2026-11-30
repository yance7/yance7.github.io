import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { waitForHydration } from './helpers/hydration'

const locales = [
  { route: '/', group: '首页照片轮播', second: '显示第 2 张，共 13 张：校园影像' },
  { route: '/zh-hk/', group: '首頁照片輪播', second: '顯示第 2 張，共 13 張：校園影像' },
  { route: '/en/', group: 'Homepage photo carousel', second: 'Show photo 2 of 13: Campus photo' }
] as const

test.afterEach(async ({ page }) => {
  await page.evaluate(() => {
    document.querySelectorAll<HTMLVideoElement>('video').forEach((video) => {
      video.pause()
      video.removeAttribute('src')
      video.load()
    })
  }).catch(() => undefined)
})

async function expectLoadedImage(page: import('@playwright/test').Page) {
  const image = page.locator('.home-hero-slideshow__image--current')
  await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  return image
}

async function openPausedHome(page: import('@playwright/test').Page, route = '/') {
  await page.goto(route)
  const group = page.locator('.home-hero-slideshow__controls')
  const media = page.locator('.home-hero-slideshow__media')
  await expect(group).toBeVisible()
  await expect(page.locator('.home-hero')).toHaveAttribute('data-intro-state', /static|complete/)
  await expectLoadedImage(page)
  await group.locator('.home-hero-slideshow__dot-button').first().click()
  await expect(media).toHaveAttribute('data-current-index', '0')
  await expect(media).toHaveAttribute('data-transitioning', 'false')
  return { group, media }
}

async function freezeCarouselClock(page: import('@playwright/test').Page) {
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000))
}

async function openClockedHome(page: import('@playwright/test').Page, route = '/') {
  await page.goto(route)
  const group = page.locator('.home-hero-slideshow__controls')
  const media = page.locator('.home-hero-slideshow__media')
  await expect(group).toBeVisible()
  await waitForHydration(page)
  await expect(page.locator('.home-hero')).toHaveAttribute('data-intro-state', /static|complete/)
  await expectLoadedImage(page)
  await freezeCarouselClock(page)
  await group.locator('.home-hero-slideshow__dot-button').first().click()
  await page.mouse.move(1, 1)
  await expect(media).toHaveAttribute('data-current-index', '0')
  await expect(media).toHaveAttribute('data-transitioning', 'false')
  await expect(media).toHaveAttribute('data-hovered', 'false')
  return { group, media }
}

async function completeClockedTransition(
  page: import('@playwright/test').Page,
  media: import('@playwright/test').Locator,
  expectedIndex: string
) {
  const target = page.locator('.home-hero-slideshow__image--target')
  await expect.poll(() => target.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await target.evaluate((element) => (element as HTMLImageElement).decode())
  await expect.poll(async () => {
    await page.clock.runFor(1_000 / 60)
    return media.getAttribute('data-transitioning')
  }).toBe('true')
  await page.clock.fastForward(860)
  await expect(media).toHaveAttribute('data-current-index', expectedIndex)
  await expect(media).toHaveAttribute('data-transitioning', 'false')
}

async function mockDocumentVisibility(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    let visibilityState: DocumentVisibilityState = 'visible'
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibilityState })
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => visibilityState !== 'visible' })
    ;(window as Window & { setCarouselVisibility?: (value: DocumentVisibilityState) => void }).setCarouselVisibility = (value) => {
      visibilityState = value
      document.dispatchEvent(new Event('visibilitychange'))
    }
  })
}

async function suppressLargestContentfulPaintEntries(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    const NativePerformanceObserver = window.PerformanceObserver
    class SilentLcpObserver extends NativePerformanceObserver {
      observe(options: PerformanceObserverInit) {
        if (options.type === 'largest-contentful-paint') return
        super.observe(options)
      }
    }
    Object.defineProperty(SilentLcpObserver, 'supportedEntryTypes', {
      configurable: true,
      value: NativePerformanceObserver.supportedEntryTypes
    })
    window.PerformanceObserver = SilentLcpObserver
  })
}

test('starts the YANCE canvas after the pre-rendered hero photo is painted', async ({ page }) => {
  let markImageRequested!: () => void
  let releaseImage!: () => void
  let mainEntryRequested = false
  const imageRequested = new Promise<void>((resolve) => { markImageRequested = resolve })
  const imageGate = new Promise<void>((resolve) => { releaseImage = resolve })
  page.on('request', (request) => {
    if (/\/assets\/vue\/main-[^/]+\.js$/u.test(request.url())) mainEntryRequested = true
  })
  await page.route(/\/assets\/images\/home-hero\/hero-01-[^/]+\.webp$/u, async (route) => {
    markImageRequested()
    await imageGate
    await route.continue()
  })

  try {
    await page.goto('/', { waitUntil: 'commit' })
    await imageRequested
    await page.waitForLoadState('domcontentloaded')
    expect(mainEntryRequested).toBe(false)
    await expect(page.locator('body')).not.toHaveAttribute('data-hydrated', 'true')
    const particles = page.locator('.home-hero-particles')
    await expect(particles).toHaveAttribute('data-render-mode', 'static')
    await expect(particles.locator('canvas')).toHaveCount(0)
    await expect(page.locator('h1.home-hero-title')).toHaveAccessibleName('你好，我是 Yance 欢迎来到我的世界')
  } finally {
    releaseImage()
  }

  await expectLoadedImage(page)
  await expect.poll(() => mainEntryRequested).toBe(true)
  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-home-hero-photo-ready', 'true', { timeout: 5000 })
  await expect(page.locator('.home-hero-particles')).toHaveAttribute('data-render-mode', 'canvas', { timeout: 8000 })
})

test('enables homepage runtime after the first photo decodes when LCP reports no entries', async ({ page }) => {
  await suppressLargestContentfulPaintEntries(page)

  await page.goto('/')
  await expectLoadedImage(page)
  await expect(page.locator('html')).toHaveAttribute('data-home-hero-photo-ready', 'true', { timeout: 2500 })
  await expect(page.locator('.home-hero-slideshow__controls')).toBeVisible()
})

test('starts homepage fonts after hero paint if idle callbacks stay pending', async ({ page }) => {
  await suppressLargestContentfulPaintEntries(page)
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0
  })
  await page.addInitScript((theme) => localStorage.setItem('yance-theme', theme), 'dark')
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/en/')
  await expectLoadedImage(page)
  const root = page.locator('html')
  await expect(root).toHaveAttribute('data-home-hero-photo-ready', 'true', { timeout: 2500 })
  await expect(root).toHaveAttribute('data-fonts-ready', 'ready', { timeout: 5000 })
})

test('requests the first responsive photo at high priority and at most one next photo without duplication', async ({ page, browserName }) => {
  const imageRequests: string[] = []
  const appScripts: string[] = []
  const requestOrder: string[] = []
  const priorities = new Map<string, string>()
  const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null
  if (cdp) {
    await cdp.send('Network.enable')
    cdp.on('Network.requestWillBeSent', (event) => {
      if (event.request.url.includes('/assets/images/home-hero/')) priorities.set(event.request.url, event.request.initialPriority)
    })
  }
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && request.url().includes('/assets/images/home-hero/')) {
      imageRequests.push(request.url())
      requestOrder.push('hero-image')
    }
    if (/\/assets\/vue\/main-[\w-]+\.js/.test(request.url())) {
      appScripts.push(request.url())
      requestOrder.push('main-script')
    }
  })

  await page.goto('/')
  const image = await expectLoadedImage(page)
  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')

  const ids = [...new Set(imageRequests.map((url) => url.match(/hero-(?:0[1-9]|1[0-3])/)?.[0]).filter(Boolean))]
  expect(ids).toContain('hero-01')
  expect(ids.length).toBeLessThanOrEqual(2)
  expect(ids.every((id) => id === 'hero-01' || id === 'hero-02')).toBe(true)
  expect(new Set(imageRequests).size).toBe(imageRequests.length)
  expect(appScripts).toHaveLength(1)
  expect(imageRequests[0]).toContain('hero-01')
  if (cdp) {
    expect(requestOrder.indexOf('hero-image')).toBeLessThan(requestOrder.indexOf('main-script'))
    const preloads = page.locator('link[rel="preload"][as="image"]')
    await expect(preloads).toHaveCount(1)
    const preloadAttributes = await preloads.evaluate((element) => ({
      srcset: element.getAttribute('imagesrcset'),
      sizes: element.getAttribute('imagesizes')
    }))
    expect(preloadAttributes.srcset).toBe(await image.getAttribute('srcset'))
    expect(preloadAttributes.sizes).toBe(await image.getAttribute('sizes'))
    const firstImageUrl = imageRequests.find((url) => url.includes('hero-01'))
    expect(firstImageUrl).toBeDefined()
    expect(priorities.get(firstImageUrl!)).toBe('High')
    await cdp.detach()
  }
  expect(imageRequests.join('\n')).not.toMatch(/Downloads|图片[1-7]/i)
  await expect(page.locator('.home-hero-slideshow__image--current')).toHaveAttribute('alt', '')
})

test('keeps the preloaded hero photo visible while loader confirmation is pending', async ({ page }) => {
  let releaseRequest!: () => void
  const requestGate = new Promise<void>((resolve) => { releaseRequest = resolve })
  await page.route('**/assets/images/home-hero/hero-01-*', async (route) => {
    await requestGate
    await route.continue()
  })

  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect(page.locator('.home-hero-slideshow__controls')).toBeVisible()
    const image = page.locator('.home-hero-slideshow__image--current')
    expect(await image.count()).toBe(1)
    await expect(image).toBeVisible()
    expect(await image.getAttribute('src')).toContain('hero-01')
    await expect(image).toHaveCSS('will-change', 'auto')
    await expect(image).toHaveCSS('transform', 'none')
  } finally {
    releaseRequest()
  }

  await expectLoadedImage(page)
})

test('releases English homepage content on the bounded fallback if the first photo remains pending', async ({ page }) => {
  await suppressLargestContentfulPaintEntries(page)
  const clockStart = new Date('2024-01-01T00:00:00.000Z')
  await page.clock.install({ time: clockStart })
  await page.clock.pauseAt(new Date(clockStart.getTime() + 1_000))
  await page.addInitScript(() => {
    const recordedWindow = window as Window & {
      __homeContentFallbackTimers?: Array<{ delay: number; scheduledAt: number }>
    }
    const originalSetTimeout = window.setTimeout.bind(window)
    recordedWindow.__homeContentFallbackTimers = []
    window.setTimeout = ((callback: TimerHandler, delay = 0, ...args: unknown[]) => {
      if (delay === 2_000 || delay === 4_000) {
        recordedWindow.__homeContentFallbackTimers?.push({ delay, scheduledAt: Date.now() })
      }
      return originalSetTimeout(callback, delay, ...args)
    }) as typeof window.setTimeout
  })
  let releaseRequest!: () => void
  let photoRequestStarted = false
  const requestGate = new Promise<void>((resolve) => { releaseRequest = resolve })
  await page.route('**/assets/images/home-hero/hero-01-*', async (route) => {
    photoRequestStarted = true
    await requestGate
    await route.continue()
  })

  try {
    await page.goto('/en/', { waitUntil: 'domcontentloaded' })
    await expect.poll(() => photoRequestStarted).toBe(true)
    await expect(page.locator('.home-hero')).toBeVisible()
    await expect(page.locator('html')).not.toHaveAttribute('data-home-hero-photo-ready', 'true')
    const fallbackStart = await page.evaluate(() => {
      const timers = (window as Window & {
        __homeContentFallbackTimers?: Array<{ delay: number; scheduledAt: number }>
      }).__homeContentFallbackTimers
      return timers?.find(({ delay }) => delay === 2_000 || delay === 4_000)?.scheduledAt ?? null
    })
    expect(fallbackStart).not.toBeNull()
    expect(await page.evaluate(() => Date.now())).toBe(fallbackStart)
    await page.clock.runFor(1_999)
    await expect(page.locator('body')).not.toHaveAttribute('data-hydrated', 'true')
    await expect(page.locator('.home-hero-typewriter')).toBeVisible()
    await expect(page.locator('.home-hero-particles')).toHaveAttribute('data-render-mode', 'static')
    await page.clock.runFor(1)
    await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
    await expect(page.locator('.page-home')).toBeVisible()

    const photoState = await page.evaluate(() => ({
      ready: document.documentElement.dataset.homeHeroPhotoReady,
      naturalWidth: document.querySelector<HTMLImageElement>('.home-hero-slideshow__image--current')?.naturalWidth
    }))
    expect(photoState).toEqual({ ready: 'true', naturalWidth: 0 })
  } finally {
    releaseRequest()
  }
})

test('early hero touch retains the hydration fallback while the first photo is stalled', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium')
  const context = await browser.newContext({
    locale: 'zh-CN',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true
  })
  const page = await context.newPage()
  let markPhotoRequestStarted!: () => void
  let releasePhotoRequest!: () => void
  const photoRequestStarted = new Promise<void>((resolve) => { markPhotoRequestStarted = resolve })
  const photoRequestGate = new Promise<void>((resolve) => { releasePhotoRequest = resolve })
  await page.route('**/assets/images/home-hero/hero-01-*', async (route) => {
    markPhotoRequestStarted()
    await photoRequestGate
    await route.continue()
  })

  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await photoRequestStarted
    await expect(page.locator('body')).not.toHaveAttribute('data-hydrated', 'true')
    await page.locator('.home-hero-particles').tap()
    await expect(page).not.toHaveURL(/#/)
    await expect(page.locator('html')).toHaveAttribute('data-home-hero-touch-until', /\d+/)
    await expect(page.locator('html')).toHaveAttribute('data-static-entry-fallback', 'true', { timeout: 4000 })
    await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true', { timeout: 4500 })
    const photo = await page.locator('.home-hero-slideshow__image--current').evaluate((element) => ({
      naturalWidth: (element as HTMLImageElement).naturalWidth,
      ready: document.documentElement.dataset.homeHeroPhotoReady
    }))
    expect(photo).toEqual({ naturalWidth: 0, ready: 'true' })
  } finally {
    releasePhotoRequest()
    await context.close()
  }
})

test('uses the accepted Amiri face for the static glyph while the first photo is pending', async ({ page }) => {
  let releaseRequest!: () => void
  const requestGate = new Promise<void>((resolve) => { releaseRequest = resolve })
  let photoRequestStarted = false
  await page.route('**/assets/images/home-hero/hero-01-*', async (route) => {
    photoRequestStarted = true
    await requestGate
    await route.continue()
  })

  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    await expect.poll(() => photoRequestStarted).toBe(true)
    const particles = page.locator('.home-hero-particles')
    await expect(particles).toHaveAttribute('data-render-mode', 'static')
    const staticGlyph = await particles.locator('.home-hero-particles-word').evaluate((element) => ({
      fontFamily: getComputedStyle(element).fontFamily,
      photoReady: document.documentElement.dataset.homeHeroPhotoReady,
      naturalWidth: document.querySelector<HTMLImageElement>('.home-hero-slideshow__image--current')?.naturalWidth
    }))
    expect(staticGlyph.photoReady).toBeUndefined()
    expect(staticGlyph.naturalWidth).toBe(0)
    expect(staticGlyph.fontFamily).toBe('Amiri, serif')
  } finally {
    releaseRequest()
  }

  await expectLoadedImage(page)
})

test('selects the crop-sized 896px candidate on a high-density mobile viewport', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  const imageRequests: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && request.url().includes('/assets/images/home-hero/')) imageRequests.push(request.url())
  })

  try {
    await page.goto('/')
    const image = await expectLoadedImage(page)
    await expect.poll(() => image.evaluate((element) => (element as HTMLImageElement).currentSrc)).toContain('hero-01-896-')
    expect(imageRequests.some((url) => url.includes('hero-01-896-'))).toBe(true)
  } finally {
    await context.close()
  }
})

test('keeps the prerendered hero image candidate stable through hydration', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium')
  const context = await browser.newContext({ locale: 'zh-CN', viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  let releaseEntry!: () => void
  let notifyEntryRequested!: () => void
  const entryGate = new Promise<void>((resolve) => { releaseEntry = resolve })
  const entryRequested = new Promise<void>((resolve) => { notifyEntryRequested = resolve })
  await page.route('**/assets/vue/main-*.js', async (route) => {
    notifyEntryRequested()
    await entryGate
    await route.continue()
  })

  try {
    await page.goto('/')
    await expect(page.locator('body')).toHaveAttribute('data-rendered', 'ssg')
    await entryRequested

    const image = page.locator('.home-hero-slideshow__image--current')
    const prerenderedSource = await image.evaluate((element) => ({
      src: element.getAttribute('src'),
      srcset: element.getAttribute('srcset'),
      sizes: element.getAttribute('sizes'),
      currentSrc: (element as HTMLImageElement).currentSrc
    }))
    expect(prerenderedSource.srcset).toContain('896w')
    expect(prerenderedSource.sizes).toBe('(max-width: 760px) calc(100vw - 40px), calc(min(1360px, 100vw) - 10vw)')
    expect(prerenderedSource.currentSrc).toContain('hero-01-896-')

    releaseEntry()
    await waitForHydration(page)
    await expect.poll(() => image.evaluate((element) => ({
      src: element.getAttribute('src'),
      srcset: element.getAttribute('srcset'),
      sizes: element.getAttribute('sizes'),
      currentSrc: (element as HTMLImageElement).currentSrc
    }))).toEqual(prerenderedSource)
  } finally {
    releaseEntry()
    await context.close()
  }
})

test('loads the statically linked homepage font stylesheet once while the hero photo paints', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium')
  const fontStylesheetRequests: string[] = []
  page.on('request', (request) => {
    if (/\/fonts-route-(?:zh-cn|zh-hk|en)-[^/]+\.css$/u.test(new URL(request.url()).pathname)) {
      fontStylesheetRequests.push(request.url())
    }
  })

  await page.goto('/')
  await expectLoadedImage(page)
  await expect(page.locator('.page-home')).toBeVisible()
  await expect.poll(() => page.locator('html').getAttribute('data-fonts-ready')).toMatch(/ready|fallback/)
  const stylesheet = page.locator('head link[rel="stylesheet"][href*="/fonts-route-"]')
  await expect(stylesheet).toHaveCount(1)
  const stylesheetUrl = new URL((await stylesheet.getAttribute('href'))!, page.url()).href
  expect(fontStylesheetRequests).toEqual([stylesheetUrl])
})

test('paints the first photo before mounting slideshow controls', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium')
  await page.addInitScript(() => {
    const auditWindow = window as Window & { __homeHeroPaintOrder?: { photoLcp?: number; controlsAt?: number } }
    const audit: { photoLcp?: number; controlsAt?: number } = {}
    auditWindow.__homeHeroPaintOrder = audit
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const candidate = (entry as LargestContentfulPaint).element?.className
        if (audit.photoLcp === undefined && typeof candidate === 'string' && candidate.includes('home-hero-slideshow__image')) {
          audit.photoLcp = entry.startTime
        }
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true })
    const recordControls = () => {
      if (audit.controlsAt === undefined && document.querySelector('.home-hero-slideshow__controls')) {
        audit.controlsAt = performance.now()
      }
    }
    new MutationObserver(recordControls).observe(document, { childList: true, subtree: true })
  })

  await page.goto('/')
  await expectLoadedImage(page)
  await expect(page.locator('.home-hero-slideshow__controls')).toBeVisible()
  const timing = await page.evaluate(() => {
    const audit = (window as Window & {
      __homeHeroPaintOrder?: { photoLcp?: number; controlsAt?: number }
    }).__homeHeroPaintOrder
    return { photoLcp: audit?.photoLcp, controlsAt: audit?.controlsAt }
  })

  expect(timing?.photoLcp).toBeDefined()
  expect(timing?.controlsAt).toBeDefined()
  expect(timing!.controlsAt!).toBeGreaterThan(timing!.photoLcp!)
})

test('keeps the photo and static YANCE visible while the particle runtime loads', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium')
  let releaseRuntime!: () => void
  const runtimeGate = new Promise<void>((resolve) => { releaseRuntime = resolve })
  let runtimeRequestStarted = false
  await page.route('**/assets/vue/mimoParticleModel-*.js', async (route) => {
    runtimeRequestStarted = true
    await runtimeGate
    await route.continue()
  })
  await page.addInitScript(() => {
    const auditWindow = window as Window & { __homeHeroPaintAudit?: Array<{ kind: string; time: number; candidate?: string }> }
    auditWindow.__homeHeroPaintAudit = []
    const events = auditWindow.__homeHeroPaintAudit
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const candidate = (entry as LargestContentfulPaint).element?.className
        if (typeof candidate === 'string' && candidate.includes('home-hero-slideshow__image')) {
          events.push({ kind: 'photo-lcp', time: entry.startTime, candidate })
        }
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (entry.name.includes('/mimoParticleModel-')) {
          events.push({ kind: 'particle-runtime-resource', time: entry.startTime, candidate: entry.name })
        }
      }
    }).observe({ type: 'resource', buffered: true })

    const recordCanvasReady = () => {
      if (!document.querySelector('.home-hero-particles[data-render-mode="canvas"]')) return
      if (events.some((event) => event.kind === 'particle-canvas-ready')) return
      events.push({ kind: 'particle-canvas-ready', time: performance.now() })
    }
    new MutationObserver(recordCanvasReady).observe(document, {
      attributes: true,
      attributeFilter: ['data-render-mode'],
      childList: true,
      subtree: true
    })
  })

  try {
    await page.goto('/')
    await expectLoadedImage(page)
    await expect.poll(() => runtimeRequestStarted).toBe(true)
    const particles = page.locator('.home-hero-particles')
    await expect(particles).toHaveAttribute('data-render-mode', 'initializing')
    await expect(particles.locator('.home-hero-particles-word')).toBeVisible()
    const events = await page.evaluate(() => (window as Window & {
      __homeHeroPaintAudit?: Array<{ kind: string; time: number; candidate?: string }>
    }).__homeHeroPaintAudit ?? [])
    const photoPaint = events.find((event) => event.kind === 'photo-lcp')
    expect(photoPaint).toBeDefined()
  } finally {
    releaseRuntime()
  }
  await expect(page.locator('.home-hero-particles')).toHaveAttribute('data-render-mode', 'canvas')
  const events = await page.evaluate(() => (window as Window & {
    __homeHeroPaintAudit?: Array<{ kind: string; time: number; candidate?: string }>
  }).__homeHeroPaintAudit ?? [])
  const photoPaint = events.find((event) => event.kind === 'photo-lcp')
  const runtimeResources = events.filter((event) => event.kind === 'particle-runtime-resource')
  expect(photoPaint).toBeDefined()
  expect(runtimeResources.length).toBeGreaterThan(0)
  expect(runtimeResources.every((event) => event.time > photoPaint!.time), JSON.stringify({ photoPaint, runtimeResources })).toBe(true)
})

test('omits the document-level preload and requests only the 640px Save-Data candidate', async ({ page }) => {
  const imageRequests: string[] = []
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    const connection = new EventTarget() as EventTarget & { saveData: boolean }
    connection.saveData = true
    Object.defineProperty(navigator, 'connection', { configurable: true, value: connection })
  })
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && request.url().includes('/assets/images/home-hero/')) imageRequests.push(request.url())
  })

  await page.goto('/')
  await waitForHydration(page)
  await expectLoadedImage(page)

  await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(0)
  expect(imageRequests).toHaveLength(1)
  expect(imageRequests[0]).toContain('hero-01-640-')
})

test('exposes thirteen localized photo buttons outside the decorative subtree without a play button', async ({ page }) => {
  for (const locale of locales) {
    const { group } = await openPausedHome(page, locale.route)
    await expect(group).toHaveAttribute('role', 'group')
    await expect(group).toHaveAttribute('aria-roledescription', /.+/)
    await expect(group).toHaveAccessibleName(locale.group)
    await expect(group.locator('.home-hero-slideshow__dot-button')).toHaveCount(13)
    await expect(group.locator('.home-hero-slideshow__play-button')).toHaveCount(0)
    await expect(group.locator('.home-hero-slideshow__dot-button').nth(1)).toHaveAccessibleName(locale.second)
    expect(await group.evaluate((element) => element.closest('[aria-hidden="true"]') !== null)).toBe(false)
    await expect(group.locator('.home-hero-slideshow__dot-button[aria-current="true"]')).toHaveCount(1)
  }
})

test('manual dot selection on English homepage ignores hover on the dot bar and starts a fresh 5000ms dwell after commit', async ({ page }) => {
  let releaseSelectedImage!: () => void
  let selectedRequested = false
  const selectedGate = new Promise<void>((resolve) => { releaseSelectedImage = resolve })
  await page.route('**/assets/images/home-hero/hero-05-*', async (route) => {
    selectedRequested = true
    await selectedGate
    await route.continue()
  })

  await page.clock.install()
  const { group, media } = await openClockedHome(page, '/en/')

  await page.clock.fastForward(3_200)
  await expect(media).toHaveAttribute('data-current-index', '0')

  const fifthDot = group.locator('.home-hero-slideshow__dot-button').nth(4)
  await fifthDot.click()
  await expect(media).toHaveAttribute('data-hovered', 'false')
  await expect.poll(() => selectedRequested).toBe(true)

  try {
    await page.clock.fastForward(2_500)
    await expect(media).toHaveAttribute('data-current-index', '0')
    expect(await media.getAttribute('data-target-index')).toBeNull()
  } finally {
    releaseSelectedImage()
  }

  await expect(media).toHaveAttribute('data-target-index', '4')
  await completeClockedTransition(page, media, '4')
  await expect(fifthDot).toHaveAttribute('aria-current', 'true')

  await page.clock.fastForward(4_999)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await expect(media).toHaveAttribute('data-current-index', '4')
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '5')
  await completeClockedTransition(page, media, '5')
})

test('moving the mouse from a clicked dot to blank page space does not reset the started 5000ms dwell', async ({ page }) => {
  await page.clock.install()
  const { group, media } = await openClockedHome(page, '/en/')

  const fifthDot = group.locator('.home-hero-slideshow__dot-button').nth(4)
  await fifthDot.click()
  await expect(media).toHaveAttribute('data-hovered', 'false')
  await expect(media).toHaveAttribute('data-target-index', '4')
  await completeClockedTransition(page, media, '4')

  await page.clock.fastForward(2_400)
  await expect(media).toHaveAttribute('data-current-index', '4')
  await page.mouse.move(1, 1)
  await expect(media).toHaveAttribute('data-hovered', 'false')

  await page.clock.fastForward(2_599)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await expect(media).toHaveAttribute('data-current-index', '4')
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '5')
  await completeClockedTransition(page, media, '5')
})

test('manual selection cancels the old timer, uses direction by target order without replacing particles, and restarts a full 5000ms dwell', async ({ page }) => {
  await page.clock.install()
  const { group, media } = await openClockedHome(page)
  const canvas = page.locator('.home-hero-particles-canvas')
  const canvasHandle = await canvas.elementHandle()
  const stageBefore = await page.locator('.home-hero-particles').evaluate((element) => {
    const stage = element.getBoundingClientRect()
    const visual = element.parentElement!.getBoundingClientRect()
    return { left: stage.left - visual.left, top: stage.top - visual.top, width: stage.width, height: stage.height }
  })

  await page.clock.fastForward(3_200)
  await expect(media).toHaveAttribute('data-current-index', '0')

  await group.locator('.home-hero-slideshow__dot-button').nth(6).click()
  await page.mouse.move(1, 1)
  await expect(media).toHaveAttribute('data-hovered', 'false')
  await expect(media).toHaveAttribute('data-target-index', '6')
  await expect(media).toHaveAttribute('data-direction', 'forward')
  await completeClockedTransition(page, media, '6')

  await page.clock.fastForward(4_999)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await expect(media).toHaveAttribute('data-current-index', '6')
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '7')
  await completeClockedTransition(page, media, '7')

  await group.locator('.home-hero-slideshow__dot-button').first().click()
  await page.mouse.move(1, 1)
  await expect(media).toHaveAttribute('data-target-index', '0')
  await expect(media).toHaveAttribute('data-direction', 'backward')
  await completeClockedTransition(page, media, '0')
  expect(await canvasHandle!.evaluate((element) => element === document.querySelector('.home-hero-particles-canvas'))).toBe(true)
  const stageAfter = await page.locator('.home-hero-particles').evaluate((element) => {
    const stage = element.getBoundingClientRect()
    const visual = element.parentElement!.getBoundingClientRect()
    return { left: stage.left - visual.left, top: stage.top - visual.top, width: stage.width, height: stage.height }
  })
  expect(stageAfter).toEqual(stageBefore)
  await expect(page.locator('.home-hero')).toHaveAttribute('data-intro-state', /static|complete/)
})

test('keeps the same photo-to-video gap while the inset carousel controls mount', async ({ page }) => {
  const measureCards = () => page.locator('.home-hero-media').evaluate(media => {
    const frame = media.querySelector('.home-hero-particles')!.getBoundingClientRect()
    const cards = Array.from(media.querySelectorAll('.home-project-video'), card => card.getBoundingClientRect())
    return {
      gap: cards[0]!.top - frame.bottom,
      horizontalGap: cards[1]!.left - cards[0]!.right,
      cardPositions: cards.map(card => card.top + window.scrollY)
    }
  })
  let releaseEntry!: () => void
  let notifyEntryRequested!: () => void
  const entryGate = new Promise<void>((resolve) => { releaseEntry = resolve })
  const entryRequested = new Promise<void>((resolve) => { notifyEntryRequested = resolve })
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, async (route) => {
    notifyEntryRequested()
    await entryGate
    await route.continue()
  })

  try {
    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto('/', { waitUntil: 'commit' })
    await entryRequested
    await page.evaluate(() => document.fonts.ready)
    const before = await measureCards()
    await expect(page.locator('.home-hero-slideshow__controls')).toBeHidden()
    expect(Math.abs(before.gap - before.horizontalGap)).toBeLessThanOrEqual(1)

    releaseEntry()
    await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
    await expect(page.locator('.home-hero-slideshow__controls')).toBeVisible()
    const after = await measureCards()
    expect(Math.abs(after.gap - after.horizontalGap)).toBeLessThanOrEqual(1)
    expect(Math.abs(after.gap - before.gap)).toBeLessThanOrEqual(1)
    after.cardPositions.forEach((top, index) => {
      expect(Math.abs(top - before.cardPositions[index]!)).toBeLessThanOrEqual(1)
    })
  } finally {
    releaseEntry()
  }
})

test('keeps only the last manual target selected during an active transition', async ({ page }) => {
  const { group, media } = await openPausedHome(page)
  const dots = group.locator('.home-hero-slideshow__dot-button')

  await dots.nth(1).click()
  await expect(media).toHaveAttribute('data-target-index', '1')
  await expect(media).toHaveAttribute('data-transitioning', 'true')
  await expect(media.locator('.home-hero-slideshow__image--current')).toHaveCSS('will-change', 'transform')
  await dots.nth(6).dispatchEvent('click')
  await dots.nth(3).dispatchEvent('click')

  await expect(media).toHaveAttribute('data-current-index', '1')
  await expect(media).toHaveAttribute('data-target-index', '3')
  await expect(media).toHaveAttribute('data-current-index', '3')
  await expect(dots.nth(3)).toHaveAttribute('aria-current', 'true')
  await expect(media.locator('img')).toHaveCount(1)
})

test('pauses while hovered and resumes with a full 5000ms dwell after pointer exit', async ({ page }) => {
  await page.clock.install()
  const { media } = await openClockedHome(page)
  const visual = page.locator('.home-hero-visual')
  await visual.evaluate((element) => {
    element.dispatchEvent(new PointerEvent('pointerenter', { bubbles: false, pointerType: 'mouse' }))
  })
  await expect(media).toHaveAttribute('data-hovered', 'true')

  await page.clock.fastForward(60_000)
  await expect(media).toHaveAttribute('data-current-index', '0')
  await visual.evaluate((element) => {
    element.dispatchEvent(new PointerEvent('pointerleave', { bubbles: false, pointerType: 'mouse' }))
  })
  await expect(media).toHaveAttribute('data-hovered', 'false')

  await page.clock.fastForward(4_999)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '1')
  await completeClockedTransition(page, media, '1')
})

test('moving the mouse from the photo area onto a dot resumes autoplay after a 5000ms dwell', async ({ page }) => {
  await page.clock.install()
  const { group, media } = await openClockedHome(page, '/en/')
  await page.locator('.home-hero-particles').hover()
  await expect(media).toHaveAttribute('data-hovered', 'true')

  await page.clock.fastForward(60_000)
  await expect(media).toHaveAttribute('data-current-index', '0')

  await group.locator('.home-hero-slideshow__dot-button').nth(4).hover()
  await expect(media).toHaveAttribute('data-hovered', 'false')
  await page.clock.fastForward(4_999)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '1')
  await completeClockedTransition(page, media, '1')
})

test('does not catch up while hidden or offscreen and restarts a full 5000ms dwell on return', async ({ page }) => {
  await page.clock.install()
  await mockDocumentVisibility(page)
  const { media } = await openClockedHome(page)

  await page.evaluate(() => (window as Window & { setCarouselVisibility?: (value: DocumentVisibilityState) => void }).setCarouselVisibility!('hidden'))
  await expect(media).toHaveAttribute('data-page-visible', 'false')
  await page.evaluate(() => {
    document.documentElement.style.scrollSnapType = 'none'
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
  })
  await expect(media).toHaveAttribute('data-in-viewport', 'false')
  await page.clock.fastForward(60_000)
  await expect(media).toHaveAttribute('data-current-index', '0')

  await page.evaluate(() => (window as Window & { setCarouselVisibility?: (value: DocumentVisibilityState) => void }).setCarouselVisibility!('visible'))
  await expect(media).toHaveAttribute('data-page-visible', 'true')
  await page.clock.fastForward(60_000)
  await expect(media).toHaveAttribute('data-current-index', '0')

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await expect(media).toHaveAttribute('data-in-viewport', 'true')
  await page.clock.fastForward(4_999)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '1')
  await completeClockedTransition(page, media, '1')
})

test('advances from 1 to 2 and wraps from 13 to 1 in the same forward direction after 5000ms', async ({ page }) => {
  await page.clock.install()
  const { group, media } = await openClockedHome(page)
  const canvas = await page.locator('.home-hero-particles-canvas').elementHandle()

  await page.clock.fastForward(4_999)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '1')
  await expect(media).toHaveAttribute('data-direction', 'forward')
  await completeClockedTransition(page, media, '1')

  await group.locator('.home-hero-slideshow__dot-button').nth(12).click()
  await page.mouse.move(1, 1)
  await expect(media).toHaveAttribute('data-target-index', '12')
  await completeClockedTransition(page, media, '12')
  await page.clock.fastForward(4_999)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '0')
  await expect(media).toHaveAttribute('data-direction', 'forward')
  await completeClockedTransition(page, media, '0')
  expect(await canvas!.evaluate((element) => element === document.querySelector('.home-hero-particles-canvas'))).toBe(true)
})

test('supports keyboard selection and continues 5000ms autoplay while focus remains on a dot button', async ({ page }) => {
  await page.clock.install()
  const { group, media } = await openClockedHome(page)

  const second = group.locator('.home-hero-slideshow__dot-button').nth(1)
  await group.locator('.home-hero-slideshow__dot-button').first().focus()
  await page.keyboard.press('Tab')
  await expect(second).toBeFocused()
  await expect(second).toHaveCSS('outline-style', 'solid')
  await second.press('Enter')
  await expect(media).toHaveAttribute('data-target-index', '1')
  await completeClockedTransition(page, media, '1')
  await expect(second).toBeFocused()

  await page.clock.fastForward(4_999)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '2')
  await completeClockedTransition(page, media, '2')
  await expect(second).toBeFocused()

  const last = group.locator('.home-hero-slideshow__dot-button').nth(12)
  await last.focus()
  await expect(last).toBeFocused()
  await last.press('Space')
  await expect(media).toHaveAttribute('data-target-index', '12')
  await completeClockedTransition(page, media, '12')
})

test('pauses an active transition when reduced motion is enabled at runtime', async ({ page }) => {
  await page.clock.install()
  const { media } = await openClockedHome(page)

  await page.clock.fastForward(5_000)
  await expect(media).toHaveAttribute('data-target-index', '1')
  const target = page.locator('.home-hero-slideshow__image--target')
  await expect.poll(() => target.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await target.evaluate((element) => (element as HTMLImageElement).decode())
  await expect.poll(async () => {
    await page.clock.runFor(1_000 / 60)
    return media.getAttribute('data-transitioning')
  }).toBe('true')

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(media).toHaveAttribute('data-transitioning', 'false')
  await expect(media).toHaveAttribute('data-current-index', '1')

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(media).toHaveAttribute('data-current-index', '1')
})

test('honors reduced motion and forced colors without hiding YANCE or claiming playback', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { group, media } = await openPausedHome(page)
  await group.locator('.home-hero-slideshow__dot-button').nth(1).click()
  await expect(media).toHaveAttribute('data-current-index', '1')
  await expect(media).toHaveAttribute('data-transitioning', 'false')
  await expect(page.locator('.home-hero-slideshow__image--current')).toHaveCSS('transition-property', 'none')

  await page.emulateMedia({ forcedColors: 'active' })
  await expect(page.locator('.home-hero-particles-word')).toBeVisible()
  await expect(page.locator('.home-hero-slideshow__image')).toHaveCount(0)
  await expect(group).toBeVisible()
  const requests: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && request.url().includes('/assets/images/home-hero/')) requests.push(request.url())
  })
  const selectedDot = group.locator('.home-hero-slideshow__dot-button').nth(3)
  await expect(selectedDot).toBeEnabled()
  await selectedDot.click()
  await expect(selectedDot).toHaveAttribute('aria-current', 'true')
  await expect(group.locator('[aria-live="polite"]')).toContainText('高对比度模式下照片已隐藏')
  expect(requests).toHaveLength(0)
})

test('carousel controls pass a scoped axe accessibility scan', async ({ page }) => {
  await openPausedHome(page)
  const results = await new AxeBuilder({ page }).include('.home-hero-slideshow__controls').analyze()
  expect(results.violations).toEqual([])
})

test('save-data starts with only the small first candidate and loads the selected candidate on manual dot click', async ({ page }) => {
  const imageRequests: string[] = []
  await page.setViewportSize({ width: 390, height: 844 })
  page.on('request', (request) => {
    if (request.resourceType() === 'image' && request.url().includes('/assets/images/home-hero/')) imageRequests.push(request.url())
  })
  await page.addInitScript(() => {
    const connection = new EventTarget() as EventTarget & { saveData: boolean }
    Object.defineProperty(connection, 'saveData', { value: true })
    Object.defineProperty(navigator, 'connection', { configurable: true, value: connection })
  })

  const { group, media } = await openPausedHome(page)
  expect(imageRequests.some((url) => /hero-01-640-[a-f0-9]+\.webp$/.test(url))).toBe(true)
  expect(imageRequests.some((url) => /hero-02-/.test(url))).toBe(false)
  await group.locator('.home-hero-slideshow__dot-button').nth(1).click()
  await expect.poll(() => imageRequests.some((url) => /hero-02-640-[a-f0-9]+\.webp$/.test(url))).toBe(true)
  await expect(media).toHaveAttribute('data-current-index', '1')
})

test('waits for the resized target candidate to load before revealing it', async ({ page }) => {
  let releaseLargeCandidate!: () => void
  let largeCandidateRequested = false
  let largeCandidateUrl = ''
  let loadedSmallCandidateWidth = 0
  const largeCandidateGate = new Promise<void>((resolve) => { releaseLargeCandidate = resolve })
  const completedHeroRequests = new Set<string>()
  page.on('requestfinished', (request) => {
    const url = request.url()
    if (url.includes('/assets/images/home-hero/')) completedHeroRequests.add(url)
    const width = Number(url.match(/hero-02-(\d+)-/)?.[1] ?? 0)
    loadedSmallCandidateWidth = Math.max(loadedSmallCandidateWidth, width)
  })
  await page.route('**/assets/images/home-hero/hero-02-*', async (route) => {
    const url = route.request().url()
    const width = Number(url.match(/hero-02-(\d+)-/)?.[1] ?? 0)
    if ((page.viewportSize()?.width ?? 0) > 760 && width > loadedSmallCandidateWidth) {
      largeCandidateRequested = true
      largeCandidateUrl = url
      await largeCandidateGate
    }
    await route.continue()
  })

  await page.clock.install()
  await page.setViewportSize({ width: 390, height: 844 })
  try {
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const controls = page.locator('.home-hero-slideshow__controls')
    const media = page.locator('.home-hero-slideshow__media')
    await expect(controls).toBeVisible()
    await expect(page.locator('.home-hero')).toHaveAttribute('data-intro-state', /static|complete/)
    await freezeCarouselClock(page)
    await expect(media).toHaveAttribute('data-current-index', '0')
    await expectLoadedImage(page)
    await expect.poll(() => [...completedHeroRequests].some((url) => /hero-02-\d+-[a-f0-9]+\.webp$/.test(url))).toBe(true)
    expect(loadedSmallCandidateWidth).toBeGreaterThan(0)
    await expect(media).toHaveAttribute('data-current-index', '0')

    await page.setViewportSize({ width: 1440, height: 900 })
    await controls.locator('.home-hero-slideshow__dot-button').nth(1).click()

    const target = page.locator('.home-hero-slideshow__image--target')
    await expect.poll(() => largeCandidateRequested).toBe(true)
    expect(Number(largeCandidateUrl.match(/hero-02-(\d+)-/)?.[1] ?? 0)).toBeGreaterThan(loadedSmallCandidateWidth)
    await page.clock.runFor(50)
    await expect(target).toHaveJSProperty('naturalWidth', 0)
    await expect(media).toHaveAttribute('data-current-index', '0')
    await expect(media).toHaveAttribute('data-transitioning', 'false')
    await expect(media).not.toHaveClass(/is-transitioning/)

    releaseLargeCandidate()
    await expect.poll(() => target.evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
    await target.evaluate((element) => (element as HTMLImageElement).decode())
    await expect.poll(async () => {
      await page.clock.runFor(1_000 / 60)
      return media.getAttribute('data-transitioning')
    }).toBe('true')
    await expect(media).toHaveClass(/is-transitioning/)
    await expect(controls.locator('.home-hero-slideshow__dot-button').nth(1)).toHaveAttribute('aria-current', 'true')
    await expect(media).toHaveAttribute('data-current-index', '0')
    await page.clock.runFor(1_000)
    await expect(media).toHaveAttribute('data-current-index', '1')
    await expect.poll(() => page.locator('.home-hero-slideshow__image--current').evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  } finally {
    releaseLargeCandidate()
  }
})

test('falls back to JPEG after a WebP request fails', async ({ page }) => {
  await page.route('**/assets/images/home-hero/hero-01-*.webp', (route) => route.abort('failed'))
  await page.goto('/')
  await expect.poll(() => page.locator('.home-hero-slideshow__image--current').getAttribute('srcset')).toContain('.jpg')
  await expect.poll(() => page.locator('.home-hero-slideshow__image--current').evaluate((element) => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect(page.locator('.home-hero-slideshow__image--current')).toHaveJSProperty('complete', true)
})

test('keeps the current photo and announces a manual failure, then retries on the next explicit selection', async ({ page }) => {
  const failedPath = '**/assets/images/home-hero/hero-03-*'
  await page.route(failedPath, (route) => route.abort('failed'))
  const { group, media } = await openPausedHome(page)
  await group.locator('.home-hero-slideshow__dot-button').nth(2).click()
  await expect(group.locator('[aria-live="polite"]')).toContainText('暂时无法加载')
  await expect(media).toHaveAttribute('data-current-index', '0')
  await page.unroute(failedPath)
  await group.locator('.home-hero-slideshow__dot-button').nth(2).click()
  await expect(media).toHaveAttribute('data-current-index', '2')
  await expect(group.locator('[aria-live="polite"]')).toContainText('合影')
})

test('places centered photo dots inside the frame with one video card gap and no page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 })
  const { group } = await openPausedHome(page)
  for (const width of [320, 390, 834, 1440]) {
    await page.setViewportSize({ width, height: 844 })
    const layout = await page.evaluate(() => {
      const stage = document.querySelector('.home-hero-particles')!.getBoundingClientRect()
      const cards = Array.from(document.querySelectorAll('.home-project-video'), card => card.getBoundingClientRect())
      const controls = document.querySelector('.home-hero-slideshow__panel')!.getBoundingClientRect()
      const dots = [...document.querySelectorAll<HTMLElement>('.home-hero-slideshow__dot-button')]
      const dotBounds = dots.map((dot) => dot.getBoundingClientRect())
      const rowTops = [...new Set(dotBounds.map((bounds) => Math.round(bounds.top * 10) / 10))].sort((a, b) => a - b)
      const visualDots = [...document.querySelectorAll<HTMLElement>('.home-hero-slideshow__dot')].map((dot) => dot.getBoundingClientRect())
      return {
        coarse: matchMedia('(any-pointer: coarse)').matches || matchMedia('(pointer: coarse)').matches,
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        stage: { left: stage.left, right: stage.right, top: stage.top, bottom: stage.bottom, centerX: (stage.left + stage.right) / 2 },
        gaps: cards.slice(1).map((card, index) => Math.abs(cards[0]!.top - stage.bottom - (card.left - cards[index]!.right))),
        buttonInset: stage.bottom - Math.max(...dotBounds.map(dot => dot.bottom)),
        controls: { left: controls.left, right: controls.right, top: controls.top, bottom: controls.bottom, centerX: (controls.left + controls.right) / 2 },
        rowCounts: rowTops.map((top) => dotBounds.filter((bounds) => Math.round(bounds.top * 10) / 10 === top).length),
        minButton: Math.min(...dotBounds.map((bounds) => Math.min(bounds.width, bounds.height))),
        inactiveDotHeight: Math.min(...visualDots.map((bounds) => bounds.height)),
        activeDotWidth: Math.max(...visualDots.map((bounds) => bounds.width)),
        touchAction: getComputedStyle(document.querySelector('.home-hero-particles')!).touchAction,
        clearFrameHit: Boolean(document.elementFromPoint(
          (stage.left + controls.left) / 2,
          (controls.top + controls.bottom) / 2
        )?.closest('.home-hero-particles'))
      }
    })
    expect(layout.document).toBeLessThanOrEqual(layout.viewport)
    expect(layout.controls.left).toBeGreaterThanOrEqual(layout.stage.left)
    expect(layout.controls.right).toBeLessThanOrEqual(layout.stage.right)
    expect(layout.controls.top).toBeGreaterThanOrEqual(layout.stage.top)
    expect(layout.buttonInset).toBeGreaterThanOrEqual(6)
    expect(layout.buttonInset).toBeLessThanOrEqual(8)
    expect(Math.abs(layout.controls.centerX - layout.stage.centerX)).toBeLessThanOrEqual(1)
    for (const gapDelta of layout.gaps) expect(gapDelta).toBeLessThanOrEqual(1)
    expect(layout.minButton).toBeGreaterThanOrEqual(layout.coarse ? 44 : 24)
    expect(layout.inactiveDotHeight).toBeLessThanOrEqual(5.5)
    expect(layout.activeDotWidth).toBeLessThanOrEqual(15)
    expect(layout.touchAction).toContain('pan-y')
    if (width === 1440) expect(layout.clearFrameHit).toBe(true)
    expect(layout.rowCounts).toEqual(!layout.coarse && width <= 760 ? [7, 6] : [13])
    await expect(group.locator('.home-hero-slideshow__dot-button')).toHaveCount(13)
    await expect(group.locator('.home-hero-slideshow__play-button')).toHaveCount(0)
  }
})

test('coarse carousel dots allow horizontal touch scrolling without selecting an image', async ({ page, context, browserName, isMobile }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'Native touch movement is sent through Chromium on Android')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/en/')
  await waitForHydration(page)
  const group = page.getByRole('group', { name: 'Homepage photo carousel' })
  const dots = group.getByRole('button')
  const strip = group.locator('.home-hero-slideshow__panel')
  await expect(dots).toHaveCount(13)
  await expect(dots.first()).toHaveAttribute('aria-current', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/u)
  const start = await strip.evaluate(element => {
    const bounds = element.getBoundingClientRect()
    return { x: Math.round(bounds.left + bounds.width * .9), y: Math.round((bounds.top + bounds.bottom) / 2) }
  })
  const initialY = await page.evaluate(() => scrollY)
  const client = await context.newCDPSession(page)
  try {
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] })
    // Leave enough travel for the finger to pass the touch slop and expose the padded last button.
    for (let step = 1; step <= 13; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: start.x - step * 22, y: start.y }] })
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())))
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(() => strip.evaluate(element => element.scrollLeft)).toBeGreaterThan(180)
    await expect(dots.last()).toBeInViewport({ ratio: 1 })
    await expect(dots.first()).toHaveAttribute('aria-current', 'true')
    expect(await page.evaluate(() => scrollY)).toBe(initialY)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(await page.evaluate(() => innerWidth))
  } finally {
    await client.detach()
  }
})

test('selects the final photo by touch after scrolling the coarse carousel dots', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The native touch projects verify the scrollable control row')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/en/')
  await waitForHydration(page)
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/u)
  const group = page.getByRole('group', { name: 'Homepage photo carousel' })
  const strip = group.locator('.home-hero-slideshow__panel')
  const last = group.getByRole('button', { name: /^Show photo 13 of 13:/u })
  await strip.evaluate(element => element.scrollTo({ left: element.scrollWidth, behavior: 'instant' }))
  await expect(last).toBeInViewport({ ratio: 1 })
  const initialY = await page.evaluate(() => scrollY)
  await last.tap()
  await expect(last).toHaveAttribute('aria-current', 'true')
  expect(await page.evaluate(() => scrollY)).toBe(initialY)
})

test('keeps coarse carousel buttons fully visible while tabbing in both directions', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The native touch projects verify the scrollable control row')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/en/')
  await waitForHydration(page)
  const carouselButtons = page.getByRole('group', { name: 'Homepage photo carousel' }).getByRole('button')
  await expect(carouselButtons).toHaveCount(13)
  const dots = await carouselButtons.all()
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/u)
  const initialY = await page.evaluate(() => scrollY)
  await dots[0]!.focus()

  for (const [press, buttons] of [
    ['Tab', dots.slice(1)], ['Shift+Tab', dots.slice(0, -1).reverse()]
  ] as const) {
    for (const button of buttons) {
      await page.keyboard.press(press)
      await expect(button).toBeFocused()
      await expect(button).toHaveCSS('outline-style', 'solid')
      await expect(button).toBeInViewport({ ratio: 1 })
      await expect.poll(() => button.evaluate(element => {
        const panel = element.closest('.home-hero-slideshow__panel')!.getBoundingClientRect()
        const bounds = element.getBoundingClientRect()
        return Math.min(bounds.left - panel.left, panel.right - bounds.right)
      })).toBeGreaterThanOrEqual(9)
    }
  }

  expect(await page.evaluate(() => scrollY)).toBe(initialY)
  await expect(dots[0]!).toHaveAttribute('aria-current', 'true')
})

test('keeps focused coarse carousel dots visible and aligns the current item when keyboard focus leaves', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'The native touch projects verify the scrollable control row')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.clock.install()
  const { group, media } = await openClockedHome(page, '/en/')
  const dots = group.getByRole('button')
  const strip = group.locator('.home-hero-slideshow__panel')
  const last = dots.last()
  const initialY = await page.evaluate(() => scrollY)

  await dots.nth(11).focus()
  await page.keyboard.press('Tab')
  await expect(last).toBeFocused()
  await expect(last).toHaveCSS('outline-style', 'solid')
  await last.press('Enter')
  await completeClockedTransition(page, media, '12')
  await expect.poll(() => strip.evaluate(element => element.scrollLeft)).toBeGreaterThan(180)
  expect(await page.evaluate(() => scrollY)).toBe(initialY)

  await page.clock.fastForward(5_000)
  await completeClockedTransition(page, media, '0')
  await expect(last).toBeFocused()
  await expect.poll(() => strip.evaluate(element => element.scrollLeft)).toBeGreaterThan(180)
  expect(await page.evaluate(() => scrollY)).toBe(initialY)
  await page.keyboard.press('Tab')
  await expect(last).not.toBeFocused()
  await expect.poll(() => strip.evaluate(element => element.scrollLeft)).toBeLessThanOrEqual(5)
})

test('touching slideshow controls pauses without a particle ripple', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Touch pointer routing is covered by the Android Chromium browser project')
  await page.clock.install()
  const { group, media } = await openClockedHome(page)
  const ripple = page.locator('.home-hero-touch-ripple')
  await expect(ripple).toBeVisible()

  const dot = group.locator('.home-hero-slideshow__dot-button').nth(2)
  await dot.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    element.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true,
      pointerId: 93,
      pointerType: 'touch',
      isPrimary: true,
      clientX: bounds.left + bounds.width / 2,
      clientY: bounds.top + bounds.height / 2
    }))
  })
  await expect(media).toHaveAttribute('data-touch-active', 'true')
  await expect(ripple).toHaveAttribute('data-active', 'false')
  await page.clock.fastForward(60_000)
  await expect(media).toHaveAttribute('data-current-index', '0')

  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 93, pointerType: 'touch' })))
  await expect(media).toHaveAttribute('data-touch-active', 'false')
  await page.clock.fastForward(4_999)
  expect(await media.getAttribute('data-target-index')).toBeNull()
  await page.clock.fastForward(1)
  await expect(media).toHaveAttribute('data-target-index', '1')
  await completeClockedTransition(page, media, '1')

  const canvas = page.locator('.home-hero-particles-canvas')
  await canvas.evaluate((element) => {
    const bounds = element.getBoundingClientRect()
    element.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true,
      pointerId: 94,
      pointerType: 'touch',
      isPrimary: true,
      clientX: bounds.left + bounds.width / 2,
      clientY: bounds.top + bounds.height / 2
    }))
  })
  await expect(ripple).toHaveAttribute('data-active', 'true')
})
