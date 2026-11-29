import { expect, test, type Page } from '@playwright/test'
import { resolve, sep } from 'node:path'

async function gotoMediaFixture(page: Page, query: string) {
  const root = process.env.MEDIA_FIXTURE_ROOT ?? resolve(process.cwd(), 'test-results/media-fixture')
  await page.route('**/media-fixture/**', async route => {
    const relative = new URL(route.request().url()).pathname.slice('/media-fixture/'.length) || 'index.html'
    const file = resolve(root, relative)
    if (!file.startsWith(root + sep)) return route.abort()
    await route.fulfill({ path: file })
  })
  await page.goto('/media-fixture/?' + query, { waitUntil: 'domcontentloaded' })
  await expect(page.locator('html')).toHaveAttribute('data-fixture-ready', 'true')
}

function deferred() {
  let release = () => {}
  const promise = new Promise<void>(resolve => { release = resolve })
  return { promise, release }
}

async function waitForStableDocumentScroll(page: Page) {
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const rail = document.querySelector<HTMLElement>('#concert-archive-rail')
    if (!rail) {
      resolve(false)
      return
    }
    let previous = window.scrollY
    let previousRail = rail.scrollLeft
    let stableFrames = 0
    let checkedFrames = 0
    const check = () => {
      const current = window.scrollY
      const currentRail = rail.scrollLeft
      stableFrames = Math.abs(current - previous) <= 1 && Math.abs(currentRail - previousRail) <= 1
        ? stableFrames + 1
        : 0
      checkedFrames += 1
      if (stableFrames >= 8) {
        resolve(true)
      } else if (checkedFrames >= 120) {
        resolve(false)
      } else {
        previous = current
        previousRail = currentRail
        requestAnimationFrame(check)
      }
    }
    requestAnimationFrame(check)
  }))).toBe(true)
}

async function startPosterRetryEventCapture(page: Page) {
  await page.evaluate(() => {
    type RetryDebug = {
      events: Array<Record<string, unknown>>
      mutations: Array<Record<string, unknown>>
      buttonRect: Record<string, number>
      cleanup?: () => void
    }
    const debugWindow = window as typeof window & { __posterRetryDebug?: RetryDebug }
    const retry = document.querySelector<HTMLButtonElement>('.concert-poster .poster-retry')
    const poster = retry?.closest<HTMLElement>('.concert-poster')
    const card = retry?.closest<HTMLElement>('.concert-rail-card')
    const rail = document.querySelector<HTMLElement>('#concert-archive-rail')
    if (!retry || !poster) throw new Error('The poster retry button was not present for event capture')

    const rect = retry.getBoundingClientRect()
    const debug: RetryDebug = {
      events: [],
      mutations: [],
      buttonRect: { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom }
    }
    debugWindow.__posterRetryDebug = debug

    const describe = (element: Element | null) => element
      ? `${element.tagName.toLowerCase()}${element.id ? '#' + element.id : ''}${element.getAttribute('class') ? '.' + element.getAttribute('class')!.trim().replace(/\s+/gu, '.') : ''}`
      : null
    const record = (event: Event, phase: 'capture' | 'bubble') => {
      const pointer = event as PointerEvent
      const hasPoint = typeof pointer.clientX === 'number' && typeof pointer.clientY === 'number'
      const x = hasPoint ? pointer.clientX : null
      const y = hasPoint ? pointer.clientY : null
      const target = event.target instanceof Element ? event.target : null
      const path = event.composedPath().filter((node): node is Element => node instanceof Element)
      const isInsidePoster = path.includes(poster)
      const isNearRetry = x !== null && y !== null
        && x >= rect.left - 80 && x <= rect.right + 80
        && y >= rect.top - 80 && y <= rect.bottom + 80
      if (event.type !== 'scroll' && !isInsidePoster && !isNearRetry) return
      if (event.type === 'pointermove' && debug.events.filter(entry => entry.type === 'pointermove').length >= 8) return

      const hit = x !== null && y !== null ? document.elementFromPoint(x, y) : null
      const buttonRect = retry.getBoundingClientRect()
      const cardStyle = card ? getComputedStyle(card) : null
      debug.events.push({
        type: event.type,
        phase,
        time: performance.now(),
        trusted: event.isTrusted,
        defaultPrevented: event.defaultPrevented,
        target: describe(target),
        path: path.slice(0, 6).map(describe),
        hitAtPoint: describe(hit),
        point: x !== null && y !== null ? { x, y } : null,
        pointerType: 'pointerType' in event ? pointer.pointerType : null,
        pointerId: 'pointerId' in event ? pointer.pointerId : null,
        button: 'button' in event ? pointer.button : null,
        isPrimary: 'isPrimary' in event ? pointer.isPrimary : null,
        scrollY: window.scrollY,
        railScrollLeft: rail?.scrollLeft ?? null,
        activeElement: describe(document.activeElement),
        retryConnected: retry.isConnected,
        retryRect: { left: buttonRect.left, top: buttonRect.top, right: buttonRect.right, bottom: buttonRect.bottom },
        posterState: poster.dataset.posterState,
        posterTransform: getComputedStyle(poster).transform,
        posterTranslate: getComputedStyle(poster).translate,
        revealImmediate: card?.dataset.revealImmediate ?? null,
        revealClass: card?.className ?? null,
        transitionDelay: card ? getComputedStyle(card).transitionDelay : null,
        cardRect: card ? (() => {
          const cardRect = card.getBoundingClientRect()
          return { left: cardRect.left, top: cardRect.top, right: cardRect.right, bottom: cardRect.bottom }
        })() : null,
        cardTransform: cardStyle?.transform ?? null,
        cardTranslate: cardStyle?.translate ?? null
      })
    }

    const cleanupCallbacks: Array<() => void> = []
    const listen = (target: EventTarget, type: string, phase: 'capture' | 'bubble', capture: boolean) => {
      const listener: EventListener = event => record(event, phase)
      target.addEventListener(type, listener, capture)
      cleanupCallbacks.push(() => target.removeEventListener(type, listener, capture))
    }
    for (const type of ['pointerover', 'pointermove', 'pointerdown', 'mousedown', 'focusin', 'pointerup', 'mouseup', 'click', 'pointercancel', 'gotpointercapture', 'lostpointercapture']) {
      listen(document, type, 'capture', true)
      listen(document, type, 'bubble', false)
    }
    listen(window, 'scroll', 'capture', true)
    const observer = new MutationObserver(records => {
      for (const mutation of records) {
        debug.mutations.push({
          time: performance.now(),
          type: mutation.type,
          target: describe(mutation.target instanceof Element ? mutation.target : null),
          attributeName: mutation.attributeName,
          posterState: poster.dataset.posterState,
          requestId: poster.querySelector<HTMLImageElement>('.poster-foreground')?.dataset.requestId ?? null,
          added: [...mutation.addedNodes].map(node => node instanceof Element ? describe(node) : node.nodeName),
          removed: [...mutation.removedNodes].map(node => node instanceof Element ? describe(node) : node.nodeName)
        })
      }
    })
    observer.observe(poster, { attributes: true, attributeFilter: ['data-poster-state'], childList: true, subtree: true })
    cleanupCallbacks.push(() => observer.disconnect())
    debug.cleanup = () => cleanupCallbacks.splice(0).forEach(cleanup => cleanup())
  })
}

async function attachPosterRetryEventCapture(page: Page, scenario: Awaited<ReturnType<typeof preparePosterRetry>>) {
  const pageState = await page.evaluate(() => {
    const debugWindow = window as typeof window & { __posterRetryDebug?: {
      events: Array<Record<string, unknown>>
      mutations: Array<Record<string, unknown>>
      buttonRect: Record<string, number>
    } }
    const poster = document.querySelector<HTMLElement>('.concert-poster')
    const retry = poster?.querySelector<HTMLButtonElement>('.poster-retry')
    const image = poster?.querySelector<HTMLImageElement>('.poster-foreground')
    const rect = retry?.getBoundingClientRect()
    return {
      events: debugWindow.__posterRetryDebug?.events ?? [],
      mutations: debugWindow.__posterRetryDebug?.mutations ?? [],
      initialButtonRect: debugWindow.__posterRetryDebug?.buttonRect ?? null,
      final: {
        scrollY: window.scrollY,
        activeElement: document.activeElement instanceof Element ? document.activeElement.tagName.toLowerCase() + '.' + document.activeElement.getAttribute('class') : null,
        posterState: poster?.dataset.posterState ?? null,
        retryConnected: retry?.isConnected ?? false,
        retryRect: rect ? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom } : null,
        imageSource: image?.currentSrc ?? null,
        requestId: image?.dataset.requestId ?? null,
        imageComplete: image?.complete ?? null,
        imageNaturalWidth: image?.naturalWidth ?? null
      }
    }
  })
  const evidence = {
    ...pageState,
    initialRequestId: scenario.initialRequestId,
    initialUrls: scenario.initialUrls,
    retryUrls: scenario.retryUrls
  }
  const serialized = JSON.stringify(evidence, null, 2)
  await test.info().attach('poster-retry-native-events.json', {
    body: Buffer.from(serialized, 'utf8'),
    contentType: 'application/json'
  })
  console.info(`POSTER_RETRY_NATIVE_EVENTS ${JSON.stringify(evidence)}`)
}

const posterRetryTarget = '**/assets/images/concerts/thumbs/concert-20261006-fforever.*'

async function preparePosterRetry(page: Page) {
  const initialResponse = deferred()
  const retryResponse = deferred()
  let acceptingRetry = false
  const initialUrls: string[] = []
  const retryUrls: string[] = []
  await page.route(posterRetryTarget, async route => {
    const url = route.request().url()
    if (!acceptingRetry) {
      initialUrls.push(url)
      await initialResponse.promise
      await route.fulfill({ status: 404, headers: { 'cache-control': 'no-store' } })
      return
    }
    retryUrls.push(url)
    await retryResponse.promise
    await route.continue()
  })
  await page.goto('/en/concerts/')
  const poster = page.locator('.concert-poster').first()
  await poster.scrollIntoViewIfNeeded()
  const initialSize = await poster.evaluate(element => ({ width: element.clientWidth, height: element.clientHeight }))
  initialResponse.release()
  const retry = poster.getByRole('button', { name: 'Retry image', exact: true })
  await expect(retry).toBeVisible()
  const failedImage = poster.locator('.poster-foreground')
  await expect.poll(() => failedImage.evaluate(element => (element as HTMLImageElement).complete)).toBe(true)
  await expect.poll(() => failedImage.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBe(0)
  await expect(failedImage).toHaveAttribute('data-request-id', /^\d+$/)
  const initialRequestId = Number(await failedImage.getAttribute('data-request-id'))
  const failedLayer = await poster.locator('.poster-foreground-layer').elementHandle()
  if (!failedLayer) throw new Error('The failed poster generation was not present')
  const failedSize = await poster.evaluate(element => ({ width: element.clientWidth, height: element.clientHeight }))
  expect(Math.abs(initialSize.width - failedSize.width)).toBeLessThanOrEqual(1)
  expect(Math.abs(initialSize.height - failedSize.height)).toBeLessThanOrEqual(1)
  await expect(poster.getByRole('link', { name: 'Open original image', exact: true })).toHaveAttribute('href', /\/assets\/images\/concerts\/originals\/[^/]+\.jpg$/)
  expect(initialUrls.length).toBeGreaterThan(0)

  return {
    poster,
    retry,
    failedLayer,
    initialSize,
    initialRequestId,
    initialUrls,
    retryUrls,
    allowRetry: () => { acceptingRetry = true },
    releaseRetry: () => retryResponse.release()
  }
}

async function activatePosterRetry(
  scenario: Awaited<ReturnType<typeof preparePosterRetry>>,
  page: Page,
  activate: () => Promise<void>
) {
  await startPosterRetryEventCapture(page)
  scenario.allowRetry()
  try {
    await activate()
    await expect.poll(
      () => scenario.retryUrls.length,
      { message: 'Retry activation must issue a new target image request before its response is released' }
    ).toBeGreaterThan(0)
    await expect.poll(
      () => scenario.failedLayer.evaluate(element => element.isConnected),
      { message: 'Retry activation must replace the failed picture generation before image recovery' }
    ).toBe(false)
    await expect.poll(
      () => scenario.poster.locator('.poster-foreground').getAttribute('data-request-id'),
      { message: 'One retry activation must advance the image request generation exactly once' }
    ).toBe(String(scenario.initialRequestId + 1))
    await expect(scenario.poster).toHaveAttribute('data-poster-state', 'loading')
    expect(scenario.retryUrls.every(url => scenario.initialUrls.includes(url))).toBe(true)
    expect([...scenario.initialUrls, ...scenario.retryUrls].every(url => new URL(url).search === '')).toBe(true)
    scenario.releaseRetry()
    await expect(scenario.poster).toHaveAttribute('data-poster-state', 'ready')
    await expect(scenario.poster.locator('.poster-foreground')).toHaveAttribute('data-request-id', String(scenario.initialRequestId + 1))
    const readySize = await scenario.poster.evaluate(element => ({ width: element.clientWidth, height: element.clientHeight }))
    expect(Math.abs(scenario.initialSize.width - readySize.width)).toBeLessThanOrEqual(1)
    expect(Math.abs(scenario.initialSize.height - readySize.height)).toBeLessThanOrEqual(1)
  } catch (error) {
    try {
      await attachPosterRetryEventCapture(page, scenario)
    } catch {
      // Preserve the activation or readiness failure if diagnostic attachment also fails.
    }
    throw error
  } finally {
    scenario.releaseRetry()
    try {
      await page.evaluate(() => {
        const debugWindow = window as typeof window & { __posterRetryDebug?: { cleanup?: () => void } }
        debugWindow.__posterRetryDebug?.cleanup?.()
      })
    } catch {
      // The page may already be closed after an earlier browser failure.
    }
  }
}

test('slow poster shows only its delayed static placeholder and then becomes ready', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-22T00:00:00Z') })
  await page.clock.pauseAt(new Date('2026-10-22T00:00:01Z'))
  const gate = deferred()
  await page.route('**/assets/images/concerts/thumbs/*.webp', async route => {
    const response = await route.fetch()
    await gate.promise
    await route.fulfill({ response })
  })
  await gotoMediaFixture(page, 'view=poster')
  const poster = page.locator('.concert-poster')
  await expect(poster).toHaveAttribute('data-poster-state', 'loading')
  await page.clock.runFor(119)
  await expect(poster.locator('.poster-skeleton')).toHaveCount(0)
  await page.clock.runFor(2)
  await expect(poster.locator('.poster-skeleton')).toBeVisible()
  const status = poster.getByRole('status')
  const open = poster.locator('.poster-open')
  try {
    await expect(status).toHaveText('Loading poster')
    await expect(status).toHaveAttribute('aria-live', 'off')
    await expect(open).toHaveAttribute('aria-describedby', /.+/)
    expect(await open.getAttribute('aria-describedby')).toBe(await status.getAttribute('id'))
  } finally { gate.release() }
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
  await expect(poster.locator('.poster-skeleton')).toHaveCount(0)
  await expect(status).toHaveCount(0)
  await expect(open).not.toHaveAttribute('aria-describedby', /.+/)
  await page.clock.fastForward(12001)
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
})

test('poster decode failure uses one JPEG fallback without a retry loop', async ({ page }) => {
  await page.addInitScript(() => {
    const nativeDecode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = function () {
      if (this.matches('.poster-foreground') && this.currentSrc.endsWith('.webp')) return Promise.reject(new DOMException('Fixture decode failure', 'EncodingError'))
      return nativeDecode.call(this)
    }
  })
  await gotoMediaFixture(page, 'view=poster')
  const poster = page.locator('.concert-poster')
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
  await expect.poll(() => poster.locator('.poster-foreground').evaluate(element => (element as HTMLImageElement).currentSrc)).toMatch(/\.jpg$/)
  await expect(poster.locator('.poster-error')).toHaveCount(0)
})

test('poster source changes reject a previous image decode completion', async ({ page }) => {
  await page.addInitScript(() => {
    const nativeDecode = HTMLImageElement.prototype.decode
    const state = globalThis as typeof globalThis & { __releasePosterDecode?: () => void; __oldPosterImage?: HTMLImageElement }
    let heldSource = ''
    let release = () => {}
    const gate = new Promise<void>(resolve => { release = resolve })
    HTMLImageElement.prototype.decode = function () {
      if (this.matches('.poster-foreground')) {
        heldSource ||= this.currentSrc
        if (this.currentSrc === heldSource) {
          state.__releasePosterDecode = release
          state.__oldPosterImage = this
          return gate
        }
      }
      return nativeDecode.call(this)
    }
  })
  await gotoMediaFixture(page, 'view=poster')
  const poster = page.locator('.concert-poster')
  await expect.poll(() => page.evaluate(() => !!(globalThis as typeof globalThis & { __releasePosterDecode?: unknown }).__releasePosterDecode)).toBe(true)
  const oldSource = await poster.locator('.poster-foreground').getAttribute('data-original-src')
  await page.getByRole('button', { name: 'Change poster', exact: true }).click()
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
  await expect(poster.locator('.poster-foreground')).not.toHaveAttribute('data-original-src', oldSource!)
  await page.evaluate(() => {
    const state = globalThis as typeof globalThis & { __releasePosterDecode?: () => void; __oldPosterImage?: HTMLImageElement }
    state.__releasePosterDecode?.()
    state.__oldPosterImage?.dispatchEvent(new Event('error'))
  })
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
  await expect.poll(() => poster.locator('.poster-foreground').evaluate(element => (element as HTMLImageElement).currentSrc)).toMatch(/\.webp$/)
})

test('native lazy poster fallback works without IntersectionObserver', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, 'IntersectionObserver', { value: undefined, configurable: true }) })
  const originals: string[] = []
  page.on('request', request => { if (/\/assets\/images\/concerts\/originals\/[^/]+\.jpg$/.test(request.url())) originals.push(request.url()) })
  await gotoMediaFixture(page, 'view=rail&count=16')
  const first = page.locator('.concert-poster').first()
  await expect(first).toHaveAttribute('data-poster-state', 'ready')
  await expect(page.locator('.concert-rail-card')).toHaveCount(16)
  expect(originals).toEqual([])
})

test('a decoded poster remount becomes ready after a native cache warmup', async ({ page }) => {
  await gotoMediaFixture(page, 'view=poster')
  const poster = page.locator('.concert-poster')
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
  const source = await poster.locator('.poster-foreground').evaluate(element => (element as HTMLImageElement).currentSrc)
  await page.getByRole('button', { name: 'Toggle poster', exact: true }).click()
  await expect(poster).toHaveCount(0)
  await page.unroute('**/media-fixture/**')
  await page.evaluate(async src => {
    const image = new Image()
    image.src = src
    await image.decode()
  }, source)
  await page.getByRole('button', { name: 'Toggle poster', exact: true }).click()
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
  await expect(poster.locator('.poster-error')).toHaveCount(0)
})

test('rapid lightbox navigation rejects the previous pending image result', async ({ page }) => {
  const gate = deferred()
  await page.route('**/assets/images/concerts/originals/fixture-*.jpg', async route => {
    if (route.request().url().endsWith('fixture-first.jpg')) await gate.promise
    await route.fulfill({ path: resolve(process.cwd(), 'public/assets/images/concerts/originals/concert-20251108-kpl-finals.jpg') })
  })
  try {
    await gotoMediaFixture(page, 'view=lightbox')
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    await page.keyboard.press('ArrowRight')
    await expect(dialog.locator('.lb-meta-index')).toHaveText('2 / 2')
    await expect(dialog.locator('.lb-stage img')).toHaveClass(/loaded/)
    gate.release()
    await expect(dialog.locator('.lb-stage img')).toHaveAttribute('src', '/assets/images/concerts/originals/fixture-second.jpg')
    await expect(dialog.locator('.lb-stage img')).toHaveClass(/loaded/)
    await expect(dialog.getByRole('alert')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  } finally {
    gate.release()
  }
})

test('poster WebP failure falls back to a decoded JPEG exactly once', async ({ page }) => {
  const requests = new Map<string, number>()
  await page.route('**/assets/images/concerts/thumbs/*.webp', async route => {
    const url = route.request().url()
    requests.set(url, (requests.get(url) ?? 0) + 1)
    await route.fulfill({ status: 404, headers: { 'cache-control': 'no-store' } })
  })
  await page.goto('/en/concerts/')
  const poster = page.locator('.concert-poster').first()
  await poster.scrollIntoViewIfNeeded()
  const image = poster.locator('.poster-foreground')
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).currentSrc)).toMatch(/\.jpg$/)
  expect([...requests.values()].every(count => count <= 2)).toBe(true)
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
})

test('poster double failure preserves dimensions and retries the same URLs', async ({ page }) => {
  const scenario = await preparePosterRetry(page)
  await activatePosterRetry(scenario, page, () => scenario.retry.click())
})

test('poster retry keeps its pointer target while the rail moves during a trusted click', async ({ page }, testInfo) => {
  test.skip(!['chromium', 'webkit-desktop'].includes(testInfo.project.name), 'Active rail scroll overlap is checked in desktop Chromium and WebKit')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const scenario = await preparePosterRetry(page)
  await scenario.retry.scrollIntoViewIfNeeded()
  await waitForStableDocumentScroll(page)
  let initialScrollLeft = 0
  let observedRailState: {
    scrollLeft: number
    time: number
    hasPointerCapture: boolean
  } | null = null
  await scenario.retry.evaluate(button => {
    button.addEventListener('pointerdown', () => { button.dataset.pointerdownActiveSnap = 'true' }, { once: true })
  })
  await activatePosterRetry(scenario, page, async () => {
    const rail = page.locator('#concert-archive-rail')
    initialScrollLeft = await rail.evaluate(element => element.scrollLeft)
    await scenario.retry.hover()
    // The active rail snap can move the control between hover and press. Re-aim at
    // its current box and press until the trusted pointerdown lands on the button.
    let pressed = false
    for (let attempt = 0; attempt < 5 && !pressed; attempt += 1) {
      const retryBox = await scenario.retry.boundingBox()
      if (!retryBox) throw new Error('Poster retry button is missing')
      await page.mouse.move(retryBox.x + retryBox.width / 2, retryBox.y + retryBox.height / 2)
      await page.mouse.down()
      pressed = await scenario.retry
        .evaluate((button) => button.dataset.pointerdownActiveSnap === 'true')
        .catch(() => false)
      if (!pressed) {
        pressed = await expect.poll(
          () => scenario.retry.evaluate((button) => button.dataset.pointerdownActiveSnap === 'true'),
          { timeout: 300 }
        ).toBe(true).then(() => true).catch(() => false)
      }
      if (!pressed) await page.mouse.up()
    }
    expect(pressed, 'the trusted press must land on the retry button').toBe(true)
    try {
      await page.mouse.wheel(120, 0)
      await expect.poll(async () => {
        observedRailState = await page.evaluate(() => {
          const debug = (window as typeof window & { __posterRetryDebug?: { events: Array<Record<string, unknown>> } }).__posterRetryDebug
          const pointerDown = debug?.events.find(event => event.type === 'pointerdown')
          const pointerId = Number(pointerDown?.pointerId)
          const retry = document.querySelector<HTMLButtonElement>('.concert-poster .poster-retry')
          const rail = document.querySelector<HTMLElement>('#concert-archive-rail')
          return {
            scrollLeft: rail?.scrollLeft ?? Number.NaN,
            time: performance.now(),
            hasPointerCapture: Boolean(retry && Number.isFinite(pointerId) && retry.hasPointerCapture(pointerId))
          }
        })
        return observedRailState.hasPointerCapture
          && observedRailState.scrollLeft !== initialScrollLeft
      },
        { message: 'The rail position must change while pointer capture is held' }
      ).toBe(true)
    } finally {
      await page.mouse.up()
    }

    const events = await page.evaluate(() => {
      const debug = (window as typeof window & { __posterRetryDebug?: { events: Array<Record<string, unknown>> } }).__posterRetryDebug
      return debug?.events ?? []
    })
    const pointerEvents = events.filter(event => event.phase === 'capture' && ['pointerdown', 'pointerup', 'click'].includes(String(event.type)))
    expect(pointerEvents.map(event => event.type)).toEqual(['pointerdown', 'pointerup', 'click'])
    if (!observedRailState) throw new Error('The native wheel scroll position was not observed during the held click')
    const pointerDownTime = Number(pointerEvents.find(event => event.type === 'pointerdown')?.time)
    const pointerUpTime = Number(pointerEvents.find(event => event.type === 'pointerup')?.time)
    expect(observedRailState.scrollLeft).not.toBe(initialScrollLeft)
    expect(observedRailState.hasPointerCapture).toBe(true)
    expect(observedRailState.time).toBeGreaterThan(pointerDownTime)
    expect(observedRailState.time).toBeLessThan(pointerUpTime)
    const pointerUp = pointerEvents.find(event => event.type === 'pointerup')
    if (process.platform === 'linux' && testInfo.project.name === 'webkit-desktop') expect(pointerUp?.hitAtPoint).not.toBe('button.poster-retry')
    expect(pointerEvents.every(event => event.target === 'button.poster-retry')).toBe(true)
    expect(Math.max(...pointerEvents.map(event => Number(event.scrollY))) - Math.min(...pointerEvents.map(event => Number(event.scrollY)))).toBeLessThanOrEqual(1)
  })
})

test('poster retry keeps its pointer target during vertical document scrolling', async ({ page }, testInfo) => {
  test.skip(!['chromium', 'webkit-desktop'].includes(testInfo.project.name), 'Vertical document scroll activation is checked in desktop Chromium and WebKit')
  const scenario = await preparePosterRetry(page)
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/u)
  await page.evaluate(() => document.fonts.ready)
  await scenario.retry.scrollIntoViewIfNeeded()
  await waitForStableDocumentScroll(page)

  await activatePosterRetry(scenario, page, async () => {
    await scenario.retry.hover()
    await page.mouse.down()
    try {
      const press = await page.evaluate(() => {
        const debug = (window as typeof window & { __posterRetryDebug?: { events: Array<Record<string, unknown>> } }).__posterRetryDebug
        return debug?.events.find(event => event.phase === 'capture' && event.type === 'pointerdown')
      })
      expect(press).toMatchObject({ target: 'button.poster-retry', trusted: true })
      const initialScrollY = await page.evaluate(() => window.scrollY)
      await page.mouse.wheel(0, 120)
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(initialScrollY)
    } finally {
      await page.mouse.up()
    }

    const pointerUpTarget = await page.evaluate(() => {
      const debug = (window as typeof window & { __posterRetryDebug?: { events: Array<Record<string, unknown>> } }).__posterRetryDebug
      return debug?.events.find(event => event.phase === 'capture' && event.type === 'pointerup')?.target
    })
    expect(pointerUpTarget).toBe('button.poster-retry')
  })
})

test('poster retry cancels a mouse press dragged outside without rail movement', async ({ page }) => {
  const scenario = await preparePosterRetry(page)
  await scenario.retry.scrollIntoViewIfNeeded()
  await waitForStableDocumentScroll(page)
  const rail = page.locator('#concert-archive-rail')
  const initialScrollLeft = await rail.evaluate(element => element.scrollLeft)
  const cancelTarget = page.getByRole('link', { name: 'Return home: Yance.' })

  scenario.allowRetry()
  await scenario.retry.hover()
  await page.mouse.down()
  try {
    await cancelTarget.hover()
  } finally {
    await page.mouse.up()
    scenario.releaseRetry()
  }

  await expect(scenario.poster).toHaveAttribute('data-poster-state', 'error')
  expect(scenario.retryUrls).toHaveLength(0)
  expect(await rail.evaluate(element => element.scrollLeft)).toBe(initialScrollLeft)
})

test('poster retry cancels a mouse press dragged outside after rail movement starts', async ({ page }, testInfo) => {
  test.skip(!['chromium', 'webkit-desktop'].includes(testInfo.project.name), 'Active rail scroll overlap is checked in desktop Chromium and WebKit')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const scenario = await preparePosterRetry(page)
  await scenario.retry.scrollIntoViewIfNeeded()
  await waitForStableDocumentScroll(page)
  const rail = page.locator('#concert-archive-rail')
  const initialScrollLeft = await rail.evaluate(element => element.scrollLeft)
  const initialScrollY = await page.evaluate(() => window.scrollY)
  const cancelTarget = page.locator('[data-rail-direction="next"]')

  await scenario.retry.evaluate(button => {
    button.addEventListener('pointerdown', event => console.info(`poster-retry-pointerdown-active-snap-cancel:${(event as PointerEvent).pointerId}`), { once: true })
  })
  const pointerDown = page.waitForEvent('console', {
    predicate: message => message.text().startsWith('poster-retry-pointerdown-active-snap-cancel:'),
    timeout: 1_000
  })
  scenario.allowRetry()
  await scenario.retry.hover()
  await page.mouse.down()
  try {
    const pointerId = Number((await pointerDown).text().split(':').pop())
    expect(Number.isFinite(pointerId)).toBe(true)
    await page.mouse.wheel(120, 0)
    await expect.poll(async () => {
      const state = await page.evaluate(id => {
        const retry = document.querySelector<HTMLButtonElement>('.concert-poster .poster-retry')
        const railElement = document.querySelector<HTMLElement>('#concert-archive-rail')
        return {
          hasPointerCapture: Boolean(retry && retry.hasPointerCapture(id)),
          scrollLeft: railElement?.scrollLeft ?? Number.NaN
        }
      }, pointerId)
      return state.hasPointerCapture && state.scrollLeft !== initialScrollLeft
    }, {
      message: 'The rail must move and activate pointer capture before the mouse is dragged out'
    }).toBe(true)
    await expect(cancelTarget).toBeInViewport()
    const cancelBounds = await cancelTarget.boundingBox()
    if (!cancelBounds) throw new Error('The poster error message must remain visible while the rail moves')
    await page.mouse.move(cancelBounds.x + cancelBounds.width / 2, cancelBounds.y + cancelBounds.height / 2)
  } finally {
    await page.mouse.up()
    scenario.releaseRetry()
  }

  await expect(scenario.poster).toHaveAttribute('data-poster-state', 'error')
  expect(Math.abs(await page.evaluate(() => window.scrollY) - initialScrollY)).toBeLessThanOrEqual(1)
  expect(await scenario.failedLayer.evaluate(element => element.isConnected)).toBe(true)
  expect(scenario.retryUrls).toHaveLength(0)
})

test('poster retry supports keyboard Enter activation', async ({ page }) => {
  const scenario = await preparePosterRetry(page)
  await scenario.retry.focus()
  await activatePosterRetry(scenario, page, () => page.keyboard.press('Enter'))
})

test('poster retry supports keyboard Space activation', async ({ page }) => {
  const scenario = await preparePosterRetry(page)
  await scenario.retry.focus()
  await activatePosterRetry(scenario, page, () => page.keyboard.press('Space'))
})

test('poster retry supports touch activation', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.use.hasTouch, 'Touch activation is covered by mobile browser projects')
  const scenario = await preparePosterRetry(page)
  await activatePosterRetry(scenario, page, () => scenario.retry.tap())
})

test('poster deadline ignores a real late image load until the user retries', async ({ page }) => {
  await page.clock.install()
  const responseGate = deferred()
  await page.route('**/assets/images/concerts/thumbs/*.webp', async route => {
    const response = await route.fetch()
    await responseGate.promise
    await route.fulfill({ response })
  })
  await page.goto('/en/concerts/', { waitUntil: 'domcontentloaded' })
  const poster = page.locator('.concert-poster').first()
  await poster.scrollIntoViewIfNeeded()
  await expect(poster).toHaveAttribute('data-poster-state', 'loading')
  await page.clock.fastForward(12001)
  await expect(poster).toHaveAttribute('data-poster-state', 'error')
  responseGate.release()
  await expect.poll(() => poster.locator('.poster-foreground').evaluate(element => (element as HTMLImageElement).complete)).toBe(true)
  await expect(poster).toHaveAttribute('data-poster-state', 'error')
  await poster.getByRole('button', { name: 'Retry image', exact: true }).click()
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
})

test('lightbox deadline keeps its caption and rejects a late result until retry', async ({ page }) => {
  await page.clock.install()
  const responseGate = deferred()
  await page.route('**/assets/images/concerts/originals/*.jpg', async route => {
    const response = await route.fetch()
    await responseGate.promise
    await route.fulfill({ response })
  })
  await page.goto('/en/concerts/')
  await page.locator('.poster-open').first().click()
  const lightbox = page.getByRole('dialog')
  await expect(lightbox).toBeVisible()
  const caption = await lightbox.locator('figcaption').textContent()
  await page.clock.fastForward(10001)
  await expect(lightbox.getByRole('alert')).toBeVisible()
  responseGate.release()
  await expect.poll(() => lightbox.locator('.lb-stage img').evaluate(element => (element as HTMLImageElement).complete)).toBe(true)
  await expect(lightbox.getByRole('alert')).toBeVisible()
  await lightbox.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(lightbox.locator('.lb-stage img')).toHaveClass(/loaded/)
  expect(await lightbox.locator('figcaption').textContent()).toBe(caption)
  await expect(lightbox.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.site-shell')).toHaveAttribute('inert', '')
  await page.keyboard.press('Escape')
  await expect(lightbox).toHaveCount(0)
  await expect(page.locator('.poster-open').first()).toBeFocused()
})

test('pre-rendered page content stays available while its chunk is delayed and fails', async ({ page }) => {
  const responseGate = deferred()
  const chunkRequested = deferred()
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route(/\/assets\/vue\/WorksPage-[^/]+\.js$/, async route => {
    chunkRequested.release()
    await responseGate.promise
    await route.abort('failed')
  })
  try {
    await page.goto('/en/works/?source=a#project-fresheye', { waitUntil: 'domcontentloaded' })
    await chunkRequested.promise
    await expect(page.locator('.page-works')).toBeVisible()
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('.site-footer')).toBeVisible()
    await expect(page.locator('.page-content-skeleton')).toHaveCount(0)
    await expect(page.locator('.page-load-error')).toHaveCount(0)
    await expect(page).toHaveURL(/\/en\/works\/\?source=a#project-fresheye$/u)
    expect(await page.locator('body').getAttribute('data-hydrated')).toBeNull()
  } finally {
    responseGate.release()
  }

  await expect(page.locator('.enhancement-notice')).toBeVisible()
  await expect(page.locator('.page-works')).toBeVisible()
  await expect(page.locator('#project-fresheye')).toBeInViewport()
  expect(errors).toEqual([])
})

test('a slow successful page chunk hydrates without replacing pre-rendered content', async ({ page }) => {
  const gate = deferred()
  const chunkRequested = deferred()
  await page.route(/\/assets\/vue\/WorksPage-[^/]+\.js$/, async route => {
    const response = await route.fetch()
    chunkRequested.release()
    await gate.promise
    await route.fulfill({ response })
  })
  try {
    await page.goto('/en/works/?source=a#project-fresheye', { waitUntil: 'domcontentloaded' })
    await chunkRequested.promise
    await expect(page.locator('.page-works')).toBeVisible()
    await expect(page.locator('h1')).toHaveCount(1)
    await expect(page.locator('.site-footer')).toBeVisible()
    await expect(page.locator('.page-content-skeleton')).toHaveCount(0)
    await expect(page.locator('.page-load-error')).toHaveCount(0)
    await expect(page).toHaveURL(/\/en\/works\/\?source=a#project-fresheye$/u)
    expect(await page.locator('body').getAttribute('data-hydrated')).toBeNull()
  } finally {
    gate.release()
  }

  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('.page-works')).toBeVisible()
  await expect(page.locator('#project-fresheye')).toBeInViewport()
  await expect(page.locator('.page-content-skeleton')).toHaveCount(0)
  await expect(page.locator('.enhancement-notice')).toHaveCount(0)
})

test('failed pre-rendered page chunks keep content and navigation available', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route(/\/assets\/vue\/WorksPage-[^/]+\.js$/, route => route.abort('failed'))
  await page.goto('/en/works/', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.enhancement-notice')).toBeVisible()
  await expect(page.locator('.page-works')).toBeVisible()
  await expect(page.locator('.page-content-skeleton')).toHaveCount(0)
  await expect(page.locator('.page-load-error')).toHaveCount(0)
  await expect(page.locator('.site-footer')).toBeVisible()
  let navigation = page.getByRole('navigation', { name: 'Main navigation', exact: true })
  if (!await navigation.isVisible()) {
    await page.getByRole('button', { name: 'Open navigation', exact: true }).click()
    navigation = page.getByRole('navigation', { name: 'Mobile navigation', exact: true })
  }
  await navigation.locator('a[href="/en/academics/"]').click()
  await expect(page).toHaveURL(/\/en\/academics\/$/u)
  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('.page-academics')).toBeVisible()
  expect(errors).toEqual([])
})

for (const failure of ['network', 'http'] as const) test('page chunk errors keep the original deep link for a successful reload after ' + failure, async ({ page }) => {
  const chunk = /\/assets\/vue\/WorksPage-[^/]+\.js$/
  await page.route(chunk, route => failure === 'network'
    ? route.abort('failed')
    : route.fulfill({ status: 503, headers: { 'cache-control': 'no-store' }, body: 'Temporary service failure' }))
  await page.goto('/en/works/?source=a#project-fresheye', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('.enhancement-notice')).toBeVisible()
  await expect(page.locator('.page-works')).toBeVisible()
  await expect(page.locator('#project-fresheye')).toBeInViewport()
  expect(page.url()).toMatch(/\/en\/works\/\?source=a#project-fresheye$/)
  await page.unroute(chunk)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('.enhancement-notice')).toHaveCount(0)
  await expect(page.locator('#project-fresheye')).toBeInViewport()
})

test('a failed page chunk preserves a newer hash chosen while static content stays available', async ({ page }) => {
  const gate = deferred()
  const chunkRequested = deferred()
  await page.route(/\/assets\/vue\/WorksPage-[^/]+\.js$/, async route => {
    chunkRequested.release()
    await gate.promise
    await route.fulfill({ status: 503, headers: { 'cache-control': 'no-store' }, body: 'Late chunk failure' })
  })
  try {
    await page.goto('/en/works/#project-fresheye', { waitUntil: 'domcontentloaded' })
    await chunkRequested.promise
    await expect(page.locator('.page-works')).toBeVisible()
    await expect(page.locator('.page-content-skeleton')).toHaveCount(0)
    const skip = page.getByRole('link', { name: 'Skip to main content', exact: true })
    await skip.focus()
    await expect(skip).toBeFocused()
    await skip.click()
    await expect(page).toHaveURL(/#main$/)
  } finally {
    gate.release()
  }

  await expect(page.locator('.enhancement-notice')).toBeVisible()
  await expect(page.locator('.page-works')).toBeVisible()
  await expect(page.locator('#main')).toBeInViewport()
  await expect(page).toHaveURL(/#main$/)
})

const emptyCopy = {
  'zh-CN': { works: '作品正在整理中', honors: '这一分类暂时没有记录', concerts: '暂时还没有演唱会记录', home: '精选内容正在整理中' },
  'zh-HK': { works: '作品正在整理中', honors: '這一分類暫時沒有記錄', concerts: '暫時還沒有演唱會記錄', home: '精選內容正在整理中' },
  en: { works: 'Projects are being organized', honors: 'There are no records', concerts: 'There are no concert records', home: 'Selected work is being organized' }
}
for (const locale of ['zh-CN', 'zh-HK', 'en'] as const) {
  for (const view of ['works', 'honors', 'concerts', 'home'] as const) {
    test('empty ' + view + ' shows a real localized state in ' + locale, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await gotoMediaFixture(page, 'view=' + view + '&empty=1&locale=' + locale)
      await expect(page.locator('.archive-empty')).toContainText(emptyCopy[locale][view])
      if (view === 'works') await expect(page.locator('.showcase')).toHaveCount(0)
      if (view === 'honors') {
        await expect(page.locator('.honor-card')).toHaveCount(0)
        await expect(page.locator('.archive-empty button')).toHaveCount(0)
        await expect(page.locator('.metric-card b')).toHaveText(['0', '0', '0', '0'])
      }
      if (view === 'concerts') await expect(page.locator('.concert-rail-controls')).toHaveCount(0)
      if (view === 'home') await expect(page.locator('.home-focus-connector')).toHaveCount(0)
    })
  }
}

test('an empty honors filter offers a working view-all action', async ({ page }) => {
  await gotoMediaFixture(page, 'view=honors&filtered=1')
  await expect(page.locator('.honor-card')).toHaveCount(1)
  await page.getByRole('button').and(page.locator('[data-honor-filter="national"]')).click()
  await expect(page.locator('.archive-empty')).toBeVisible()
  await page.getByRole('button', { name: 'View all', exact: true }).click()
  await expect(page.locator('.honor-card')).toHaveCount(1)
  await expect(page.locator('.archive-empty')).toHaveCount(0)
  await expect(page.getByRole('button').and(page.locator('[data-honor-filter="all"]'))).toHaveAttribute('aria-pressed', 'true')
})
