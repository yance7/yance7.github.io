import { expect, test, type Page } from '@playwright/test'
import { startFontReadinessObservation, type FontReadinessObservation } from './helpers/fontReadiness'
import { waitForHydration } from './helpers/hydration'

const fontAssertions = new WeakMap<Page, {
  startedAt: number, finishedAt?: number, observation?: FontReadinessObservation
}[]>()

// Passive evidence for readiness failures: preserve the original assertion and timing.
test.beforeEach(async ({ page }) => {
  fontAssertions.set(page, [])
  await page.addInitScript(() => {
    const timeline: Record<string, unknown>[] = []
    const record = (event: string, details: Record<string, unknown> = {}) => {
      if (timeline.length < 100) timeline.push({
        event, time: performance.now(), wallTime: Date.now(),
        visibility: document.visibilityState, ...details
      })
    }
    Object.defineProperty(window, '__fontReadinessTimeline', { value: timeline })
    const scrollTimeline: Record<string, unknown>[] = []
    Object.defineProperty(window, '__homeScrollTimeline', { value: scrollTimeline })
    const recordScroll = (event: string, key?: string) => {
      if (scrollTimeline.length === 100) scrollTimeline.shift()
      scrollTimeline.push({ event, key, time: performance.now(), wallTime: Date.now(), scrollY })
    }
    document.addEventListener('keydown', event => {
      if (event.key === 'Home' || event.key === 'End') recordScroll('keydown', event.key)
    })
    document.addEventListener('scroll', () => recordScroll('scroll'), { passive: true })
    document.addEventListener('scrollend', () => recordScroll('scrollend'), { passive: true })
    const observer = new MutationObserver(records => {
      for (const mutation of records) {
        if (mutation.target !== document.documentElement) continue
        record('fonts-ready-attribute', {
          oldValue: mutation.oldValue,
          value: document.documentElement.getAttribute('data-fonts-ready')
        })
      }
    })
    observer.observe(document, {
      subtree: true, attributes: true, attributeOldValue: true,
      attributeFilter: ['data-fonts-ready']
    })
    const recordReadyPromise = () => {
      void document.fonts.ready.then(() => record('font-set-ready-promise'))
    }
    document.fonts.addEventListener('loading', () => {
      record('font-set-loading')
      recordReadyPromise()
    })
    document.fonts.addEventListener('loadingdone', () => record('font-set-loadingdone'))
    document.fonts.addEventListener('loadingerror', () => record('font-set-loadingerror'))
    document.addEventListener('visibilitychange', () => record('visibilitychange'))
    window.addEventListener('pageshow', event => record('pageshow', { persisted: event.persisted }))
    record('init')
    recordReadyPromise()
  })
})

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return
  await testInfo.attach('font-readiness-assertions', {
    body: JSON.stringify(fontAssertions.get(page) ?? [], null, 2),
    contentType: 'application/json'
  })
  const browser = await page.evaluate(() => ({
    timeOrigin: performance.timeOrigin,
    time: performance.now(), wallTime: Date.now(), visibility: document.visibilityState,
    state: document.documentElement.dataset.fontsReady,
    fontStatus: document.fonts.status,
    fontFaces: Array.from(document.fonts)
      .filter(face => face.status !== 'unloaded')
      .map(face => ({ family: face.family, weight: face.weight, style: face.style, status: face.status })),
    hash: location.hash,
    initialHash: document.documentElement.dataset.initialHash, scrollY,
    timeline: (window as Window & { __fontReadinessTimeline?: unknown }).__fontReadinessTimeline,
    scrollTimeline: (window as Window & { __homeScrollTimeline?: unknown }).__homeScrollTimeline,
    geometry: {
      scrollHeight: document.documentElement.scrollHeight, viewportHeight: innerHeight,
      nativeScrollEnded: document.documentElement.dataset.nativeScrollEnded,
      snap: getComputedStyle(document.documentElement).scrollSnapType,
      focusedTag: document.activeElement?.tagName,
      focusedClass: document.activeElement?.className,
      footer: document.querySelector('.site-footer')?.getBoundingClientRect().toJSON(),
      sections: Array.from(document.querySelectorAll('.page-home > section')).map(element => ({
        id: element.id, ...element.getBoundingClientRect().toJSON()
      }))
    },
    resources: performance.getEntriesByType('resource')
      .filter(entry => /(?:fonts[^/]*\.css|\.woff2?(?:\?|$))/.test(entry.name))
      .map(entry => entry.toJSON())
  })).catch(error => ({ unavailable: String(error) }))
  await testInfo.attach('font-readiness-timeline', {
    body: JSON.stringify({ assertions: fontAssertions.get(page), browser }, null, 2),
    contentType: 'application/json'
  })
})

async function openHome(page: Page, path = '/') {
  await page.goto(path)
  const shell = page.locator('.site-shell')
  // The app permits 15 seconds for a page chunk to resolve; don't let the
  // default five-second assertion expire just before a photo-gated page is ready.
  await expect(shell).toHaveAttribute('data-page-load-state', /^(?:ready|error)$/, { timeout: 16_000 })
  await expect(shell).toHaveAttribute('data-page-load-state', 'ready')
  await waitForHydration(page, { timeout: 10_000 })
  const assertion: { startedAt: number, finishedAt?: number, observation?: FontReadinessObservation } = {
    startedAt: Date.now()
  }
  fontAssertions.get(page)?.push(assertion)
  try {
    // Observe strictly ready inside the original five-second window. The
    // browser witness survives a delayed protocol reply; the test's existing
    // total timeout still bounds receipt. Do not restart the observation clock.
    const deadline = assertion.startedAt + 5000
    const observation = await page.evaluateHandle(startFontReadinessObservation, deadline)
    try {
      assertion.observation = await observation.evaluate(holder => holder.result)
    } finally {
      await observation.dispose()
    }
    expect(assertion.observation.state, JSON.stringify(assertion.observation)).toBe('ready')
    expect(assertion.observation.observedAt).toBeLessThanOrEqual(deadline)
  } finally {
    assertion.finishedAt = Date.now()
  }
}

async function hasDesktopInput(page: Page) {
  return page.evaluate(() => matchMedia('(min-width: 1025px) and (hover: hover) and (pointer: fine)').matches)
}

test.describe('font readiness observation', () => {
  const start = Date.UTC(2026, 9, 19)

  test.beforeEach(async ({ page }) => {
    // The installed clock ticks while Playwright sends the separate pause command.
    await page.clock.install({ time: start - 60_000 })
    await page.clock.pauseAt(start)
    await page.setContent('<html data-fonts-ready="loading"><body></body></html>')
  })

  test('retains an in-window ready witness when consumed after the deadline', async ({ page }) => {
    const observation = await page.evaluateHandle(startFontReadinessObservation, start + 5000)
    try {
      await page.clock.runFor(4472)
      await page.evaluate(() => { document.documentElement.dataset.fontsReady = 'ready' })
      await page.clock.runFor(1000)
      expect(await observation.evaluate(holder => holder.result))
        .toEqual({ state: 'ready', observedAt: start + 4472, deadline: start + 5000 })
    } finally {
      await observation.dispose()
    }
  })

  test('rejects late ready even before a delayed deadline timer runs', async ({ page }) => {
    const observation = await page.evaluateHandle(startFontReadinessObservation, start + 5000)
    try {
      // Changing wall time does not execute the pending timer.
      await page.clock.setSystemTime(start + 5001)
      await page.evaluate(() => { document.documentElement.dataset.fontsReady = 'ready' })
      expect(await observation.evaluate(holder => holder.result))
        .toEqual({ state: 'timeout', observedAt: start + 5001, deadline: start + 5000 })
    } finally {
      await observation.dispose()
    }
  })

  test('rejects fallback rather than accepting a terminal font state as ready', async ({ page }) => {
    const observation = await page.evaluateHandle(startFontReadinessObservation, start + 5000)
    try {
      await page.clock.runFor(100)
      await page.evaluate(() => { document.documentElement.dataset.fontsReady = 'fallback' })
      expect(await observation.evaluate(holder => holder.result))
        .toEqual({ state: 'fallback', observedAt: start + 100, deadline: start + 5000 })
    } finally {
      await observation.dispose()
    }
  })

  test('rejects fonts that remain loading at the original deadline', async ({ page }) => {
    const observation = await page.evaluateHandle(startFontReadinessObservation, start + 5000)
    try {
      await page.clock.runFor(5000)
      expect(await observation.evaluate(holder => holder.result))
        .toEqual({ state: 'timeout', observedAt: start + 5000, deadline: start + 5000 })
    } finally {
      await observation.dispose()
    }
  })

  test('accepts fonts already ready when observation starts within the window', async ({ page }) => {
    await page.evaluate(() => { document.documentElement.dataset.fontsReady = 'ready' })
    const observation = await page.evaluateHandle(startFontReadinessObservation, start + 5000)
    try {
      expect(await observation.evaluate(holder => holder.result))
        .toEqual({ state: 'ready', observedAt: start, deadline: start + 5000 })
    } finally {
      await observation.dispose()
    }
  })

  test('rejects an initial ready read when installation itself misses the window', async ({ page }) => {
    await page.clock.setSystemTime(start + 5001)
    await page.evaluate(() => { document.documentElement.dataset.fontsReady = 'ready' })
    const observation = await page.evaluateHandle(startFontReadinessObservation, start + 5000)
    try {
      expect(await observation.evaluate(holder => holder.result))
        .toEqual({ state: 'timeout', observedAt: start + 5001, deadline: start + 5000 })
    } finally {
      await observation.dispose()
    }
  })
})

test('home document never enables vertical scroll-snap across viewports and motion preferences', async ({ page }) => {
  await openHome(page)
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await expect(page.locator('html')).not.toHaveClass(/home-scroll-snap/)
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  await expect(page.locator('.reveal:not(.revealed)')).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  await expect(page.locator('.home-projects__rail')).toHaveCSS('scroll-snap-type', /^x(?: proximity)?$/)
})

test('small forward and backward scrolls near chapter boundaries stay at the exact scrollY and update progress', async ({ page }) => {
  await openHome(page)
  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto' })
  const readProgress = () => page.locator('.scroll-progress').evaluate(element => {
    const bar = element.querySelector<HTMLElement>('.scroll-bar')!
    const match = bar.style.transform.match(/scaleX\(([^)]+)\)/)
    const scaleX = match ? Number(match[1]) : 0
    return { now: Number(element.getAttribute('aria-valuenow') ?? 0), scaleX }
  })

  for (const selector of ['#selected-work', '#home-worlds', '#home-beyond']) {
    const target = page.locator(selector)
    const boundary = await target.evaluate(element => {
      const top = scrollY + element.getBoundingClientRect().top
      const offset = parseFloat(getComputedStyle(element).scrollMarginTop) || 0
      return Math.max(0, Math.round(top - offset))
    })
    const beforeEdge = Math.max(0, boundary - 24)
    await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), beforeEdge)
    await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(beforeEdge)
    const afterEdge = boundary + 24
    await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), afterEdge)
    await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(afterEdge)
  }

  const base = await page.locator('#home-worlds').evaluate(element => {
    const top = Math.round(scrollY + element.getBoundingClientRect().top - 18)
    scrollTo({ top, behavior: 'instant' })
    return Math.round(scrollY)
  })
  const readExpectedScale = () => page.evaluate(() => {
    const root = document.documentElement
    const range = root.scrollHeight - root.clientHeight
    return range > 0 ? Math.min(Math.max((window.scrollY || root.scrollTop) / range, 0), 1) : 0
  })
  let expectedY = base
  const expectedBase = await readExpectedScale()
  await expect.poll(async () => {
    const { scaleX } = await readProgress()
    return Math.abs(scaleX - expectedBase) < 0.01 && scaleX > 0
  }).toBe(true)
  let prevProgress = await readProgress()
  for (const delta of [36, 48, -28, -20, 64]) {
    expectedY += delta
    await page.evaluate(step => scrollBy({ top: step, behavior: 'instant' }), delta)
    await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(expectedY)
    const expectedStep = await readExpectedScale()
    await expect.poll(async () => Math.abs((await readProgress()).scaleX - expectedStep) < 0.01).toBe(true)
    if (delta > 0) {
      await expect.poll(async () => (await readProgress()).scaleX).toBeGreaterThan(prevProgress.scaleX)
    } else {
      await expect.poll(async () => (await readProgress()).scaleX).toBeLessThan(prevProgress.scaleX)
    }
    prevProgress = await readProgress()
  }

  if (await hasDesktopInput(page)) {
    const wheelToScrollEnd = async (deltaY: number) => {
      const observation = await page.evaluateHandle(delta => {
        const controller = new AbortController()
        const startY = Math.round(scrollY)
        let endY: number | null = null
        document.addEventListener('scrollend', () => {
          const position = Math.round(scrollY)
          if ((position - startY) * delta > 0) endY = position
        }, { passive: true, signal: controller.signal })
        return {
          read: () => {
            const position = Math.round(scrollY)
            // Windows WebKit can apply the full wheel delta and omit scrollend.
            return endY ?? (position - startY === delta ? position : null)
          },
          stop: () => controller.abort()
        }
      }, deltaY)

      try {
        await page.mouse.wheel(0, deltaY)
        const readPosition = () => observation.evaluate(observed => observed.read())
        await expect.poll(readPosition).toEqual(expect.any(Number))
        return (await readPosition())!
      } finally {
        await observation.evaluate(observed => observed.stop())
        await observation.dispose()
      }
    }

    const beforeWheel = await page.evaluate(() => Math.round(scrollY))
    // A wheel can move through several positions before the document finishes scrolling.
    const afterDown = await wheelToScrollEnd(42)
    expect(afterDown).toBeGreaterThan(beforeWheel)
    expect(afterDown - beforeWheel).toBeLessThan(160)
    expect(await wheelToScrollEnd(-24)).toBeLessThan(afterDown)
  }
})

test('home direct hash opens below navigation with its content already revealed', async ({ page }) => {
  await openHome(page, '/#home-beyond')
  await expect(page.locator('#home-beyond .reveal:not(.revealed)')).toHaveCount(0)
  await expect.poll(() => page.locator('#home-beyond .section-head').evaluate(element => {
    const header = document.querySelector('.site-nav')!.getBoundingClientRect()
    return element.getBoundingClientRect().top >= Math.max(0, header.bottom)
  })).toBe(true)
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
})

test('focus reveals a pending home card synchronously and preserves native keyboard scrolling', async ({ page }) => {
  await openHome(page)
  const card = page.locator('.world-card').last()
  await expect(card).not.toHaveClass(/revealed/)
  const opacity = await card.evaluate(element => {
    element.focus({ preventScroll: true })
    return getComputedStyle(element).opacity
  })
  expect(opacity).toBe('1')
  await expect(card).toHaveClass(/revealed/)
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  // Reaching the last pixel precedes Chromium's native scroll completion.
  // Wait for the End operation itself before issuing the opposite operation.
  await page.evaluate(() => {
    document.documentElement.dataset.nativeScrollEnded = 'false'
    document.addEventListener('scrollend', () => {
      document.documentElement.dataset.nativeScrollEnded = 'true'
    }, { once: true })
  })
  await page.keyboard.press('End')
  await expect(page.locator('.site-footer')).toBeInViewport()
  await expect.poll(() => page.evaluate(() => Math.abs(
    scrollY - (document.documentElement.scrollHeight - innerHeight)
  ))).toBeLessThan(2)
  await expect(page.locator('html')).toHaveAttribute('data-native-scroll-ended', 'true')
  await page.keyboard.press('Home')
  await expect(page.locator('.home-hero')).toBeInViewport()
})

test('native home scrolling reaches the entire natural footer', async ({ page }) => {
  await openHome(page)
  await expect(page.locator('html')).not.toHaveClass(/home-scroll-snap/)
  await expect(page.locator('.site-footer')).toHaveCSS('scroll-snap-align', 'none')
  await page.locator('#home-beyond').evaluate(element => element.scrollIntoView({ behavior: 'instant', block: 'start' }))
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
  await expect.poll(() => page.evaluate(() => Math.abs(
    scrollY - (document.documentElement.scrollHeight - innerHeight)
  ))).toBeLessThan(2)
  await expect.poll(() => page.locator('.site-footer').evaluate(element => element.getBoundingClientRect().bottom))
    .toBeLessThanOrEqual(await page.evaluate(() => innerHeight + 1))
})

test('home reveals remain visible after scrolling up and changing theme', async ({ page }) => {
  await openHome(page)
  await page.locator('.site-footer').scrollIntoViewIfNeeded()
  await expect(page.locator('.reveal:not(.revealed)')).toHaveCount(0)
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }))
  await page.locator('.theme-orbit').click()
  await expect(page.locator('.reveal:not(.revealed)')).toHaveCount(0)
  await expect.poll(() => page.locator('.page-home .reveal').evaluateAll(elements => elements.every(
    element => getComputedStyle(element).opacity === '1'
  ))).toBe(true)
})

test('home fragment navigation preserves its native target in browser history', async ({ page }) => {
  await openHome(page)
  await page.goto('/#home-worlds')
  await expect(page).toHaveURL(/#home-worlds$/)
  await expect(page.locator('#home-worlds .reveal:not(.revealed)')).toHaveCount(0)
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  // URL and reveal state change before the native anchor scroll completes.
  await expect(page.locator('#home-worlds .section-head')).toBeInViewport()
  await page.goto('/research/')
  await page.goBack()
  await expect(page).toHaveURL(/#home-worlds$/)
  await waitForHydration(page)
  await expect(page.locator('#home-worlds .section-head')).toBeInViewport()
  await page.goForward()
  await expect(page).toHaveURL(/\/research\/$/)
  await expect(page.locator('html')).not.toHaveClass(/home-scroll-snap/)
})

test('home scroll locks and unlocks keep document snap disabled', async ({ page }) => {
  await openHome(page)
  await page.evaluate(() => { document.body.style.overflow = 'hidden' })
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  await page.evaluate(() => { document.body.style.removeProperty('overflow') })
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  await expect(page.locator('html')).not.toHaveClass(/home-scroll-snap/)
})

test('home history restores a reading position without snapping to a chapter', async ({ page }) => {
  await openHome(page)
  await page.locator('.theme-orbit').focus()
  const position = await page.locator('#home-worlds').evaluate(element => {
    const top = Math.round(scrollY + element.getBoundingClientRect().top + element.getBoundingClientRect().height * 0.4)
    scrollTo({ top, behavior: 'instant' })
    return Math.round(top)
  })
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(position)
  await page.goto('/research/')
  await page.addInitScript(() => {
    const testWindow = window as Window & {
      __homeGreetingFontLoadStarted?: boolean
      __releaseHomeGreetingFont?: () => void
    }
    let release = () => {}
    const held = new Promise<void>(resolve => { release = resolve })
    testWindow.__releaseHomeGreetingFont = () => release()
    // Keep the greeting's one-second fallback from racing this controlled load.
    const nativeSetTimeout = window.setTimeout
    window.setTimeout = new Proxy(nativeSetTimeout, {
      apply(target, thisArg, args) {
        const [callback, delay, ...rest] = args
        return Reflect.apply(target, thisArg, [callback, delay === 1000 ? 30_000 : delay, ...rest])
      }
    })
    const nativeLoad = document.fonts.load.bind(document.fonts)
    Object.defineProperty(document.fonts, 'load', {
      configurable: true,
      value: (font: string, text?: string) => {
        const loaded = nativeLoad(font, text)
        if (!font.includes('Yance Hero WenKai')) return loaded
        testWindow.__homeGreetingFontLoadStarted = true
        return loaded.then(faces => held.then(() => faces))
      }
    })
  })
  const releaseGreetingFont = () => page.evaluate(() => {
    (window as Window & { __releaseHomeGreetingFont?: () => void }).__releaseHomeGreetingFont?.()
  }).catch(() => undefined)
  try {
    await page.goBack()
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
    await waitForHydration(page)
    await page.waitForFunction(() => {
      const testWindow = window as Window & { __homeGreetingFontLoadStarted?: boolean }
      return testWindow.__homeGreetingFontLoadStarted
    }, undefined, { timeout: 5000 })
    await expect(page.locator('.home-hero-typewriter')).toHaveAttribute('data-font-state', 'loading')
    await expect(page.locator('html')).toHaveAttribute('data-home-scroll-restore', 'true')
    await releaseGreetingFont()
    await expect(page.locator('.home-hero-typewriter')).toHaveAttribute('data-font-state', /^(ready|fallback)$/)
    await expect(page.locator('html')).not.toHaveAttribute('data-home-scroll-restore')
    await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(position)
    await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  } finally {
    await releaseGreetingFont()
  }
})

async function forceColdHistoryNavigation(page: Page) {
  await page.evaluate(() => {
    window.addEventListener('unload', () => {})
  })
}

for (const cancelWithTouch of [false, true]) {
  test(`home history ${cancelWithTouch ? 'yields to touch input' : 'waits for locale fonts'} during cold restoration`, async ({ page }) => {
    await openHome(page)
    await forceColdHistoryNavigation(page)
    await page.locator('.theme-orbit').focus()
    await page.evaluate(() => scrollTo({ top: 700, behavior: 'instant' }))
    await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(700)
    await page.goto('/research/')
    let releaseFonts = () => {}
    const heldFonts = new Promise<void>(resolve => { releaseFonts = resolve })
    let pendingFonts = 0
    await page.route('**/assets/vue/*.woff2', async route => {
      pendingFonts += 1
      await heldFonts
      await route.continue()
    })
    try {
      await page.goBack({ waitUntil: 'commit' })
      await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
      await waitForHydration(page)
      await expect.poll(() => pendingFonts).toBeGreaterThan(0)
      await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'loading')
      await expect(page.locator('html')).toHaveAttribute('data-home-scroll-restore', 'true')
      await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto')
      if (cancelWithTouch) {
        await page.locator('.home-hero-particles').dispatchEvent('pointerdown', { pointerType: 'touch' })
        await expect(page.locator('html')).not.toHaveAttribute('data-home-scroll-restore')
        await page.evaluate(() => scrollTo({ top: 200, behavior: 'instant' }))
      }
      releaseFonts()
      await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')
      await expect(page.locator('html')).not.toHaveAttribute('data-home-scroll-restore')
      await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(cancelWithTouch ? 200 : 700)
    } finally {
      releaseFonts()
    }
  })
}

test('home cold history restores without foreground animation frame delivery', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window.history.state as { homeReadingPosition?: unknown } | null
    if (!state?.homeReadingPosition) return

    const requestAnimationFrame = window.requestAnimationFrame.bind(window)
    let heroPhotoReady = false
    window.addEventListener('home-hero-photo-ready', () => { heroPhotoReady = true }, { once: true })
    window.requestAnimationFrame = callback => heroPhotoReady ? 0 : requestAnimationFrame(callback)
  })
  await openHome(page)
  await forceColdHistoryNavigation(page)
  await page.locator('.theme-orbit').focus()
  await page.evaluate(() => scrollTo({ top: 700, behavior: 'instant' }))
  await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(700)
  await page.goto('/research/')
  let releaseFonts = () => {}
  const heldFonts = new Promise<void>(resolve => { releaseFonts = resolve })
  await page.route('**/assets/vue/*.woff2', async route => {
    await heldFonts
    await route.continue()
  })
  try {
    await page.goBack({ waitUntil: 'commit' })
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
    await waitForHydration(page)
    await expect(page.locator('html')).toHaveAttribute('data-home-hero-photo-ready', 'true')
    await expect(page.locator('html')).toHaveAttribute('data-home-scroll-restore', 'true')
    releaseFonts()
    await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')
    await expect(page.locator('html')).not.toHaveAttribute('data-home-scroll-restore')
    await expect.poll(() => page.evaluate(() => Math.round(scrollY))).toBe(700)
  } finally {
    releaseFonts()
  }
})

test('home loading failure keeps native document scrolling available', async ({ page }) => {
  await page.route('**/assets/vue/HomePage-*.js', route => route.abort())
  await page.goto('/')
  await expect(page.locator('.enhancement-notice')).toBeVisible()
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  expect(await page.locator('body').getAttribute('data-hydrated')).toBeNull()
  await expect(page.locator('.home-hero')).toBeVisible()
  await expect(page.locator('html')).not.toHaveClass(/home-scroll-snap/)
  await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
})

test('home stays visible when IntersectionObserver is unavailable', async ({ page }) => {
  await page.addInitScript(() => { delete (window as unknown as { IntersectionObserver?: unknown }).IntersectionObserver })
  await openHome(page)
  await expect(page.locator('.page-home .reveal')).not.toHaveCount(0)
  await expect(page.locator('.page-home .reveal:not(.revealed)')).toHaveCount(0)
})

test('immediate focus reveal restores the normal card interaction transitions', async ({ page }) => {
  await openHome(page)
  const card = page.locator('.focus-product')
  await card.locator('.focus-card-main').focus()
  await expect(card).toHaveClass(/revealed/)
  await expect(card).not.toHaveAttribute('data-reveal-immediate', 'true')
  await expect.poll(() => card.evaluate(element => getComputedStyle(element).transitionDuration)).not.toBe('0s')
})

test('focus during an observer-triggered home stagger immediately shows its card', async ({ page }) => {
  await openHome(page)
  await page.locator('.theme-orbit').focus()
  const card = page.locator('.world-card').last()
  await card.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(card).toBeInViewport()
  await expect(card).toHaveClass(/revealed/)
  const opacity = await card.evaluate(element => {
    element.focus({ preventScroll: true })
    return getComputedStyle(element).opacity
  })
  expect(opacity).toBe('1')
  await expect.poll(() => card.evaluate(element => getComputedStyle(element).transitionDuration)).not.toBe('0s')
})

test('home reload keeps its fragment URL while foreground drawing frames are unavailable', async ({ page }) => {
  await openHome(page, '/en/#home-worlds')
  await expect(page).toHaveURL(/#home-worlds$/)
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 1
    window.cancelAnimationFrame = () => {}
  })
  await page.reload()
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect(page.locator('#home-worlds')).toBeAttached()
  await expect(page).toHaveURL(/#home-worlds$/)
})

for (const path of ['/zh-hk/', '/en/']) {
  test(`home hash content in ${path} avoids replay on reload`, async ({ page }) => {
    await openHome(page, `${path}#home-worlds`)
    await expect(page.locator('#home-worlds .reveal:not(.revealed)')).toHaveCount(0)
    await expect(page).toHaveURL(/#home-worlds$/)
    await page.reload()
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
    await expect(page.locator('#home-worlds')).toBeAttached()
    await expect(page.locator('#home-worlds .reveal:not(.revealed)')).toHaveCount(0)
    await expect(page).toHaveURL(/#home-worlds$/)
    await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  })
}

for (const route of ['academics', 'honors', 'research', 'works', 'concerts', 'others', '404']) {
  test(`${route} does not inherit home document snap`, async ({ page }) => {
    await page.goto(route === '404' ? '/404.html' : `/${route}/`)
    await expect(page.locator('html')).not.toHaveClass(/home-scroll-snap/)
    await expect(page.locator('html')).toHaveCSS('scroll-snap-type', 'none')
  })
}
