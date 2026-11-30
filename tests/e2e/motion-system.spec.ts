import { expect, test, type Page } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

// Request rendering once, then observe the original CSS and JavaScript cleanup.
// Waiting for a RAF callback can hide cleanup that already met the poll budget.
function expectPreferenceCleanup<T>(page: import('@playwright/test').Page, read: () => Promise<T>) {
  let renderingRequest: Promise<number> | undefined
  return expect.poll(async () => {
    renderingRequest ??= page.evaluate(() => requestAnimationFrame(() => {}))
    await renderingRequest
    return read()
  })
}

test('@pointer-refinement runtime pointer capability changes clear magnetic feedback and restore the native cursor', async ({ page }) => {
  test.skip(!(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)), 'fine pointer only')
  // Playwright cannot change pointer/hover media at runtime. Override only these
  // capability values on real MediaQueryList objects and emit their change events.
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    const lists: MediaQueryList[] = []
    let capable = true
    window.matchMedia = (query) => {
      const media = original(query)
      if (query === '(pointer: fine)' || query === '(hover: hover)') {
        Object.defineProperty(media, 'matches', { get: () => capable })
        lists.push(media)
      }
      return media
    }
    Object.assign(window, {
      setTestPointerCapability: (value: boolean) => {
        capable = value
        for (const media of lists) media.dispatchEvent(new Event('change'))
      }
    })
  })
  await page.goto('/404.html')
  const button = page.locator('.y-button').first()
  const visual = button.locator('.y-button__visual')
  await button.hover({ position: { x: 8, y: 8 } })
  await expect.poll(() => visual.evaluate((element) => element.style.translate)).not.toBe('')
  await page.evaluate(() => (window as Window & { setTestPointerCapability?: (value: boolean) => void }).setTestPointerCapability!(false))
  await expect(page.locator('.sitewide-cursor')).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveClass(/sitewide-cursor-active/)
  await expect.poll(() => visual.evaluate((element) => element.style.translate)).toBe('')
  await page.evaluate(() => (window as Window & { setTestPointerCapability?: (value: boolean) => void }).setTestPointerCapability!(true))
  await button.hover({ position: { x: 12, y: 12 } })
  await expect(page.locator('.sitewide-cursor')).toBeVisible()
  await expect.poll(() => visual.evaluate((element) => element.style.translate)).not.toBe('')
})

test('@pointer-refinement magnetic buttons keep a stable hit area and bounded visual displacement', async ({ page }) => {
  await page.goto('/404.html')
  test.skip(!(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)), 'fine pointer only')
  const button = page.locator('.y-button').first()
  await expect(button).toBeVisible()
  const baseline = await button.boundingBox()
  await button.hover({ position: { x: 8, y: 8 } })
  const visual = button.locator('.y-button__visual')
  await expect(visual).toBeAttached()
  await expect.poll(() => visual.evaluate((element) => element.style.translate)).not.toBe('')
  const offsets = await visual.evaluate((element) => element.style.translate.split(' ').map(Number.parseFloat))
  expect(Math.hypot(...offsets)).toBeLessThanOrEqual(4)
  const hovered = await button.boundingBox()
  expect(hovered?.x).toBeCloseTo(baseline!.x, 1)
  expect(hovered?.y).toBeCloseTo(baseline!.y, 1)
  await page.mouse.move(0, 0)
  await expect.poll(() => visual.evaluate((element) => element.style.translate)).toBe('')
})

for (const surface of [
  { route: 'works', card: '#project-fresheye', hover: 'h3', title: 'h3' },
  { route: 'honors', card: '.honor-card:first-child', hover: 'h3', title: 'h3' }
]) {
  test(`@pointer-refinement clears ${surface.route} hover when touch takes over from a fine pointer`, async ({ page, context, browserName, hasTouch }) => {
    test.skip(browserName !== 'chromium' || hasTouch, 'native mixed input requires desktop Chromium')
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/en/${surface.route}/`)
    await waitForHydration(page)
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
    await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/)
    const card = page.locator(surface.card).first()
    const target = card.locator(surface.hover).first()
    const sheen = card
    const outside = { x: 12, y: 200 }
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    // Keep Playwright's own scrolling from moving the surface under a stationary pointer.
    await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto' })
    await card.evaluate(element => scrollTo({ top: scrollY + element.getBoundingClientRect().top - 170, behavior: 'instant' }))
    await expect(card).toHaveClass(/\brevealed\b/)
    await expect(card).toHaveCSS('transform', 'none')
    await expect(target).toBeInViewport({ ratio: .99 })
    await page.mouse.move(outside.x, outside.y)
    expect(await card.evaluate((element, point) => {
      const hit = document.elementFromPoint(point.x, point.y)
      return hit && !element.contains(hit) && !hit.closest('a, button')
    }, outside)).toBe(true)

    const readStyle = () => card.evaluate(element => {
      const style = getComputedStyle(element)
      return {
        translation: style.translate,
        border: style.borderTopColor,
        background: style.backgroundColor,
        accent: getComputedStyle(element, '::before').width
      }
    })
    const readSheen = () => sheen.evaluate(element => ['--pointer-active', '--rx', '--ry'].map(name => element.style.getPropertyValue(name)))
    const readSheenActivation = async () => (await readSheen())[0]
    const resting = await readStyle()
    await target.hover({ position: { x: 24, y: 12 } })
    await expect.poll(readSheenActivation).toBe('1')
    await expect.poll(readStyle).not.toEqual(resting)

    const client = await context.newCDPSession(page)
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [outside] })
    try {
      expect(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)).toBe(true)
      await expect.poll(readSheen).toEqual(['', '', ''])
      await expect.poll(readStyle).toEqual(resting)
    } finally {
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }

    await target.hover({ position: { x: 36, y: 16 } })
    await expect.poll(readSheenActivation).toBe('1')
    await expect.poll(readStyle).not.toEqual(resting)
    const title = await card.locator(surface.title).first().evaluate(element => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x: x + width / 2, y: y + height / 2 }
    })
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [title] })
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(readSheen).toEqual(['', '', ''])
    await expect.poll(readStyle).toEqual(resting)
    await target.hover({ position: { x: 32, y: 18 } })
    await expect.poll(readSheenActivation).toBe('1')
    await expect.poll(readStyle).not.toEqual(resting)
  })
}

test('@pointer-refinement touch cancels a queued magnetic mouse frame', async ({ page, context, browserName, hasTouch }) => {
  test.skip(browserName !== 'chromium' || hasTouch, 'native mixed input requires desktop Chromium')
  await page.goto('/404.html')
  await waitForHydration(page)
  const button = page.locator('.y-button').first()
  const visual = button.locator('.y-button__visual')
  await button.evaluate(element => {
    const globals = window as Window & { runHeldMagneticFrame?: () => void }
    const request = window.requestAnimationFrame
    const cancel = window.cancelAnimationFrame
    const heldFrameId = -1
    let armed = false
    let held: FrameRequestCallback | undefined
    element.addEventListener('pointermove', () => { armed = true }, { capture: true, once: true })
    window.requestAnimationFrame = callback => {
      if (!armed) return request.call(window, callback)
      armed = false
      held = callback
      element.dataset.testFrameQueued = 'true'
      return heldFrameId
    }
    window.cancelAnimationFrame = id => {
      if (id === heldFrameId) held = undefined
      else cancel.call(window, id)
    }
    globals.runHeldMagneticFrame = () => {
      window.requestAnimationFrame = request
      window.cancelAnimationFrame = cancel
      held?.(performance.now())
    }
  })
  await button.hover({ position: { x: 8, y: 8 } })
  await expect(button).toHaveAttribute('data-test-frame-queued', 'true')
  const readOffset = () => visual.evaluate(element => element.style.translate)
  expect(await readOffset()).toBe('')

  const client = await context.newCDPSession(page)
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 12, y: 200 }] })
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.evaluate(() => (window as Window & { runHeldMagneticFrame?: () => void }).runHeldMagneticFrame?.())
  expect(await readOffset()).toBe('')
  await button.hover({ position: { x: 12, y: 12 } })
  await expect.poll(readOffset).not.toBe('')
})

test('@pointer-refinement motion directives clear immediately when runtime preferences change', async ({ page }) => {
  await page.goto('/404.html')
  test.skip(!(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)), 'fine pointer only')
  const button = page.locator('.y-button').first()
  await button.hover({ position: { x: 8, y: 8 } })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => button.evaluate((element) => element.style.translate)).toBe('')
  await expect.poll(() => button.locator('.y-button__visual').evaluate((element) => element.style.translate)).toBe('')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/works/')
  await page.mouse.move(0, 0)
  const sheen = page.locator('[data-pointer-sheen]').first()
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')
  await sheen.scrollIntoViewIfNeeded()
  await expect(sheen).toHaveClass(/revealed/)
  await expect(sheen).toHaveCSS('transform', 'none')
  await sheen.hover()
  await expect.poll(() => sheen.evaluate((element) => element.style.getPropertyValue('--pointer-active'))).toBe('1')
  await page.emulateMedia({ forcedColors: 'active' })
  await expect.poll(() => page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true)
  await expectPreferenceCleanup(page, () => sheen.evaluate(element => ({
    active: element.style.getPropertyValue('--pointer-active'),
    height: getComputedStyle(document.querySelector('.pointer-motion-preference-sentinel')!).height
  }))).toEqual({ active: '', height: '2px' })
})

test('@pointer-refinement motion directives clear when native media change notifications are missed', async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window)
    window.matchMedia = query => {
      const media = original(query)
      if (query === '(prefers-reduced-motion: reduce)' || query === '(forced-colors: active)') {
        media.addEventListener = () => undefined
      }
      return media
    }
    const addListener = Element.prototype.addEventListener
    Element.prototype.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
      if (type === 'transitionend' && this.classList.contains('pointer-motion-preference-sentinel')) return
      addListener.call(this, type, listener, options)
    }
  })
  await page.goto('/works/')
  test.skip(!(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)), 'fine pointer only')
  const sheen = page.locator('[data-pointer-sheen]').first()
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')
  await sheen.scrollIntoViewIfNeeded()
  await expect(sheen).toHaveClass(/revealed/)
  await expect(sheen).toHaveCSS('transform', 'none')
  await sheen.hover()
  await expect.poll(() => sheen.evaluate(element => element.style.getPropertyValue('--pointer-active'))).toBe('1')
  await page.emulateMedia({ forcedColors: 'active' })
  await expect.poll(() => page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true)
  await expectPreferenceCleanup(page, () => sheen.evaluate(element => ({
    active: element.style.getPropertyValue('--pointer-active'),
    height: getComputedStyle(document.querySelector('.pointer-motion-preference-sentinel')!).height
  }))).toEqual({ active: '', height: '2px' })
  await expect(page.locator('.sitewide-cursor')).toHaveCount(0)
  await expect(page.locator('html')).not.toHaveClass(/sitewide-cursor-active/)
  await page.emulateMedia({ forcedColors: 'none' })
  await expectPreferenceCleanup(page, () => page.evaluate(() => ({
    count: document.querySelectorAll('.sitewide-cursor').length,
    height: getComputedStyle(document.querySelector('.pointer-motion-preference-sentinel')!).height
  }))).toEqual({ count: 1, height: '1px' })
  await sheen.hover({ position: { x: 100, y: 100 } })
  await expect.poll(() => sheen.evaluate(element => element.style.getPropertyValue('--pointer-active'))).toBe('1')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
  await expectPreferenceCleanup(page, () => sheen.evaluate(element => ({
    active: element.style.getPropertyValue('--pointer-active'),
    width: getComputedStyle(document.querySelector('.pointer-motion-preference-sentinel')!).width
  }))).toEqual({ active: '', width: '2px' })
})

for (const media of [{ reducedMotion: 'reduce' }, { forcedColors: 'active' }] as const) {
  test(`@pointer-refinement effects clear without animation frames or preference notifications ${JSON.stringify(media)}`, async ({ page }) => {
    await page.addInitScript(() => {
      const requestFrame = requestAnimationFrame.bind(window)
      window.requestAnimationFrame = callback => requestFrame(time => {
        if (!(window as Window & { pausePreferenceFrames?: boolean }).pausePreferenceFrames) callback(time)
      })
      const match = matchMedia.bind(window)
      window.matchMedia = query => {
        const result = match(query)
        if (query === '(prefers-reduced-motion: reduce)' || query === '(forced-colors: active)') {
          result.addEventListener = () => {}
        }
        return result
      }
      const NativeObserver = ResizeObserver
      window.ResizeObserver = class extends NativeObserver {
        constructor(callback: ResizeObserverCallback) {
          super((entries, observer) => {
            const observable = entries.filter(entry => !entry.target.classList.contains('pointer-motion-preference-sentinel'))
            if (observable.length) callback(observable, observer)
          })
        }
      }
    })
    await page.goto('/works/')
    test.skip(!(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)), 'fine pointer only')
    await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')
    const sheen = page.locator('[data-pointer-sheen]').first()
    await sheen.scrollIntoViewIfNeeded()
    await expect(sheen).toHaveClass(/revealed/)
    await expect(sheen).toHaveCSS('transform', 'none')
    await sheen.hover()
    await expect.poll(() => sheen.evaluate(element => element.style.getPropertyValue('--pointer-active'))).toBe('1')
    // This case exercises the timer fallback independently of the CSS sentinel.
    // Its dimensions can also remain stale while WebKit rendering is stalled.
    await page.addStyleTag({ content: '.pointer-motion-preference-sentinel { width: 1px !important; height: 1px !important; }' })
    try {
      await page.evaluate(() => { (window as Window & { pausePreferenceFrames?: boolean }).pausePreferenceFrames = true })
      await page.emulateMedia(media)
      await expect.poll(() => sheen.evaluate(element => ({
        active: element.style.getPropertyValue('--pointer-active'),
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        forcedColors: matchMedia('(forced-colors: active)').matches
      }))).toEqual({ active: '', reducedMotion: 'reducedMotion' in media, forcedColors: 'forcedColors' in media })
      await expect(page.locator('.sitewide-cursor')).toHaveCount(0)
      await expect(page.locator('html')).not.toHaveClass(/sitewide-cursor-active/)
      await page.emulateMedia('reducedMotion' in media ? { reducedMotion: 'no-preference' } : { forcedColors: 'none' })
      await expect.poll(() => page.evaluate(() => ({
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
        forcedColors: matchMedia('(forced-colors: active)').matches
      }))).toEqual({ reducedMotion: false, forcedColors: false })
      await expect(page.locator('.sitewide-cursor')).toHaveCount(1)
      await expect(page.locator('html')).not.toHaveClass(/sitewide-cursor-active/)
    } finally {
      await page.evaluate(() => {
        ;(window as Window & { pausePreferenceFrames?: boolean }).pausePreferenceFrames = false
        dispatchEvent(new Event('blur'))
      })
    }
  })
}

test('Academics passive rows remain inside layout after pointer emphasis', async ({ page }) => {
  await page.goto('/academics/')
  const finePointer = await page.evaluate(() => window.matchMedia('(hover: hover) and (pointer: fine)').matches)
  test.skip(!finePointer, 'Hover emphasis is only observable on fine-pointer projects')

  const row = page.locator('.ap-row').first()

  await row.hover()

  await expect(row).toBeVisible()

  const geometry = await row.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return {
      left: rect.left,
      right: rect.right,
      viewport: window.innerWidth
    }
  })

  expect(geometry.left).toBeGreaterThanOrEqual(0)
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewport + 1)
})

test('Academics AP rows emphasize their result without shifting layout', async ({ page }) => {
  await page.goto('/academics/')
  const finePointer = await page.evaluate(() => (
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
    && !window.matchMedia('(hover: none), (pointer: coarse)').matches
  ))
  test.skip(!finePointer, 'Hover emphasis is only observable on fine-pointer projects')
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready', { timeout: 10_000 })

  const row = page.locator('.ap-row').first()
  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto'
  })
  await row.scrollIntoViewIfNeeded()
  await expect(page.locator('.metric-strip')).toHaveAttribute('data-metrics-ready', 'true')
  await page.locator('.metric-card').evaluateAll((elements) => {
    elements.forEach((element) => {
      (element as HTMLElement).style.contentVisibility = 'visible'
    })
  })
  await row.scrollIntoViewIfNeeded()
  await expect.poll(() => row.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const header = document.querySelector('.site-nav')?.getBoundingClientRect()
    const headerBottom = header?.bottom ?? 0
    return rect.top >= headerBottom && rect.bottom <= window.innerHeight
  })).toBe(true)
  await expect(row).toHaveClass(/revealed/)
  await expect(row).toHaveCSS('transform', 'none')
  const initialBackground = await row.evaluate((element) => getComputedStyle(element).backgroundColor)
  const initialNumberColor = await row.locator('.ap-no').evaluate((element) => getComputedStyle(element).color)

  await row.hover()
  await expect.poll(() => row.evaluate((element) => element.matches(':hover'))).toBe(true)

  await expect.poll(() => row.evaluate((element) => getComputedStyle(element).backgroundColor))
    .not.toBe(initialBackground)
  await expect.poll(() => row.locator('.ap-no').evaluate((element) => getComputedStyle(element).color))
    .not.toBe(initialNumberColor)
})

test('Research toolchain groups use a bounded staggered reveal', async ({ page }) => {
  await page.goto('/research/')
  await waitForHydration(page)

  const groups = page.locator('.toolchain-group')

  await expect(groups).toHaveCount(3)

  const delays = await groups.evaluateAll((elements) => (
    elements.map((element) => element.style.transitionDelay.split(',')[0])
  ))

  expect(delays).toEqual(['', '60ms', '120ms'])
})

test('Research toolchain groups expose a passive accent without lifting the group', async ({ page }) => {
  await page.goto('/research/')
  await waitForHydration(page)
  const finePointer = await page.evaluate(() => window.matchMedia('(hover: hover) and (pointer: fine)').matches)
  test.skip(!finePointer, 'Hover emphasis is only observable on fine-pointer projects')

  const group = page.locator('.toolchain-group').first()

  await page.evaluate(() => {
    document.documentElement.style.scrollBehavior = 'auto'
  })
  await group.scrollIntoViewIfNeeded()
  await expect.poll(() => group.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const headerBottom = document.querySelector('.site-nav')?.getBoundingClientRect().bottom ?? 0
    return rect.top >= headerBottom && rect.bottom <= window.innerHeight
  })).toBe(true)
  await expect(group).toHaveClass(/revealed/)
  await expect(group).toHaveCSS('transform', 'none')
  await group.hover()

  await expect.poll(() => group.evaluate((element) => {
    const hovered = element.matches(':hover')
    const opacity = Number.parseFloat(getComputedStyle(element, '::after').opacity)
    return hovered && opacity > 0
  })).toBe(true)

  const state = await group.evaluate((element) => ({
    content: getComputedStyle(element, '::after').content,
    transform: getComputedStyle(element).transform
  }))

  expect(state.content).not.toBe('none')
  expect(state.transform).toBe('none')
})

test('Research tool tags remain flat information labels on hover', async ({ page }) => {
  await page.goto('/research/')
  await waitForHydration(page)

  const tool = page.locator('.tc-tool').first()

  await tool.hover()

  await expect.poll(() => tool.evaluate((element) => getComputedStyle(element).transform))
    .toBe('none')
})

test('Honor filter controls keep hover-only styling off coarse pointers', async ({ page }) => {
  const coarsePointer = await page.evaluate(() => window.matchMedia('(hover: none), (pointer: coarse)').matches)
  test.skip(!coarsePointer, 'Hover-only styling is only observable on coarse-pointer projects')

  await page.goto('/honors/')
  const filter = page.locator('[data-honor-filter="international"]')
  await expect(filter).toBeVisible()
  await page.mouse.move(0, 0)

  const before = await filter.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      background: style.backgroundColor,
      border: style.borderColor,
      color: style.color,
      boxShadow: style.boxShadow,
      transform: style.transform
    }
  })

  await filter.hover()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const after = await filter.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      background: style.backgroundColor,
      border: style.borderColor,
      color: style.color,
      boxShadow: style.boxShadow,
      transform: style.transform
    }
  })

  expect(after).toEqual(before)
})

test('New interaction polish does not introduce motion under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/research/')
  await waitForHydration(page)

  const group = page.locator('.toolchain-group').first()

  await group.hover()
  await expect(group).toBeVisible()

  const pseudoTransition = await group.evaluate((element) => (
    getComputedStyle(element, '::after').transitionDuration
  ))

  expect(['0s', '0.01ms', '1e-05s']).toContain(pseudoTransition)
})

test('reveal content remains fully readable before and during its entrance @reading-motion', async ({ page }) => {
  await page.goto('/works/')
  await waitForHydration(page)
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')

  const secondProject = page.locator('#project-ap-microeconomics-notes')
  await expect(secondProject).toHaveClass(/reveal/)
  await expect(secondProject).not.toHaveClass(/revealed/)
  // Wait for the prepared transform before reading the entrance style.
  await expect.poll(() => secondProject.evaluate((element) => {
    const style = getComputedStyle(element)
    const offset = new DOMMatrixReadOnly(style.transform).m42
    return Math.abs(offset - 16) < 0.5
  })).toBe(true)

  const initialMotion = await secondProject.evaluate((element) => {
    const style = getComputedStyle(element)
    const properties = style.transitionProperty.split(',').map((property) => property.trim())
    const durations = style.transitionDuration.split(',').map((duration) => duration.trim())
    const transformDuration = durations[properties.indexOf('transform')] ?? '0s'
    const durationMs = transformDuration.endsWith('ms')
      ? Number.parseFloat(transformDuration)
      : Number.parseFloat(transformDuration) * 1000

    return {
      distance: getComputedStyle(document.documentElement).getPropertyValue('--reveal-distance').trim(),
      offsetY: new DOMMatrixReadOnly(style.transform).m42,
      opacity: Number(style.opacity),
      durationMs
    }
  })
  expect(initialMotion.distance).toBe('16px')
  // WebKit can report the computed matrix a few thousandths off the authored px.
  expect(initialMotion.offsetY).toBeCloseTo(16, 0)
  expect(initialMotion.opacity).toBe(1)
  expect(initialMotion.durationMs).toBe(500)

  const frames = await secondProject.evaluate(element => new Promise<Array<{ opacity: string; offset: number }>>((resolve, reject) => {
    // Inspect the actual CSS transition before the first paint. Headless WebKit
    // can defer compositor frames while other browser workers are painting.
    const observer = new MutationObserver(() => {
      if (!element.classList.contains('revealed')) return
      observer.disconnect()
      const animations = element.getAnimations()
      if (animations.some(({ effect }) => effect instanceof KeyframeEffect
        && effect.getKeyframes().some(frame => frame.opacity !== undefined && Number(frame.opacity) !== 1))) {
        reject(new Error('Reading content must keep its opacity throughout the entrance'))
        return
      }
      const transition = animations.find(animation => (
        'transitionProperty' in animation && animation.transitionProperty === 'transform'
      ))
      const timing = transition?.effect?.getComputedTiming()
      if (!transition || !timing || typeof timing.duration !== 'number') {
        reject(new Error('Expected a transform transition on the real viewport reveal'))
        return
      }

      const { delay = 0, duration } = timing
      transition.pause()
      const sample = () => {
        const style = getComputedStyle(element)
        return { opacity: style.opacity, offset: new DOMMatrixReadOnly(style.transform).m42 }
      }
      const frames = [0, .25, .5, .75].map(progress => {
        transition.currentTime = delay + duration * progress
        return sample()
      })
      transition.finish()
      frames.push(sample())
      resolve(frames)
    })
    observer.observe(element, { attributes: true, attributeFilter: ['class'] })
    element.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'nearest' })
  }))
  await expect(secondProject).toHaveClass(/revealed/)
  expect(frames.map(frame => frame.opacity)).toEqual(['1', '1', '1', '1', '1'])
  expect(frames[0]?.offset).toBeCloseTo(16, 0)
  expect(frames.slice(1, -1).every(frame => frame.offset > 0 && frame.offset < 16)).toBe(true)
  expect(frames.at(-1)?.offset).toBeCloseTo(0, 2)

  await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' }))
  await expect.poll(() => secondProject.evaluate((element) => element.classList.contains('revealed'))).toBe(true)

  for (const route of ['/', '/honors/']) {
    await page.goto(route)
    await waitForHydration(page)
    const delays = await page.locator('.reveal').evaluateAll((elements) => elements
      .map((element) => element.style.transitionDelay)
      .filter(Boolean)
      .map((value) => Number.parseFloat(value)))
    expect(delays.every((delay) => delay <= 180)).toBe(true)
  }
})

test('home section headings use the tightened entrance values', async ({ page }) => {
  await page.goto('/')
  await waitForHydration(page)
  const head = page.locator('.reveal.section-head').first()
  await expect(head).toHaveClass(/reveal/)
  const headMotion = await head.evaluate((element) => {
    const style = getComputedStyle(element)
    const properties = style.transitionProperty.split(',').map((property) => property.trim())
    const durations = style.transitionDuration.split(',').map((duration) => duration.trim())
    return {
      distance: style.getPropertyValue('--reveal-distance').trim(),
      transformDuration: durations[properties.indexOf('transform')] ?? '0s'
    }
  })
  expect(headMotion.distance).toBe('10px')
  expect(Number.parseFloat(headMotion.transformDuration)).toBeCloseTo(0.36, 3)
})

for (const item of [
  { route: '/research/', width: 1280 },
  { route: '/works/', width: 1280 },
  { route: '/zh-hk/research/', width: 1280 },
  { route: '/works/', width: 390 }
]) {
  test(`Chinese archive lyric glyphs stay readable at ${item.width}px: ${item.route}`, async ({ page }) => {
    await page.setViewportSize({ width: item.width, height: item.width === 390 ? 844 : 720 })
    await page.goto(item.route)
    await waitForHydration(page)

    const title = page.locator('h1.hero-title.hero-lyric')
    await expect(title).toHaveCount(1)
    const characters = title.locator('.lyric-char')
    await expect(characters.first()).toHaveCSS('animation-name', 'none')
    await expect(characters.first()).toHaveCSS('opacity', '1')
    await expect(characters.last()).toBeVisible()
    await expect(characters.last()).toHaveCSS('opacity', '1')
  })
}

for (const route of ['/research/', '/zh-hk/research/', '/en/honors/']) {
  test(`reduced motion keeps the archive lyric readable without a rise: ${route}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(route)
    await waitForHydration(page)

    const title = page.locator('h1.hero-title.hero-lyric')
    await expect(title).toBeVisible()
    await expect(title).toHaveCSS('animation-name', 'none')
    await expect(title).toHaveCSS('transform', 'none')
    await expect(title).toHaveCSS('opacity', '1')
  })
}

test('Chinese archive titles stay readable when the entry bundle fails', async ({ page }) => {
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, (route) => route.abort())
  await page.goto('/zh-hk/research/', { waitUntil: 'domcontentloaded' })

  const title = page.locator('h1.hero-title.hero-lyric')
  await expect(title).toContainText('不完美')
  await expect(title).toHaveCSS('opacity', '1')
  await expect(title).toHaveCSS('transform', /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/u)
  await expect(title.locator('.lyric-char').last()).toHaveCSS('visibility', 'visible')
  await expect(title.locator('.lyric-char').last()).toHaveCSS('opacity', '1')
})

test('reduced motion completes every reveal immediately', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/research/')
  await waitForHydration(page)

  await expect.poll(() => page.locator('.reveal').count()).toBeGreaterThan(0)
  await expect.poll(() => page.locator('.reveal:not(.revealed)').count()).toBe(0)
  const states = await page.locator('.reveal').evaluateAll((elements) => elements.map((element) => {
    const style = getComputedStyle(element)
    const toMilliseconds = (duration: string) => {
      const value = Number.parseFloat(duration)
      return duration.trim().endsWith('ms') ? value : value * 1000
    }

    return {
      opacity: Number.parseFloat(style.opacity),
      transform: style.transform,
      transformIsIdentity: style.transform === 'none' || new DOMMatrixReadOnly(style.transform).isIdentity,
      transitionDuration: style.transitionDuration.split(',').map(toMilliseconds),
      transitionDelay: style.transitionDelay.split(',').map(toMilliseconds)
    }
  }))
  expect(states.every(({ opacity, transformIsIdentity, transitionDuration, transitionDelay }) => (
    opacity === 1
      && transformIsIdentity
      && transitionDuration.every((duration) => duration <= 0.01)
      && transitionDelay.every((delay) => delay === 0)
  )), JSON.stringify(states)).toBe(true)
})

test('card hover composes with a running reveal without replacing its offset', async ({ page }) => {
  test.skip(!(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)), 'fine pointer only')
  await page.goto('/works/')
  await waitForHydration(page)
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')
  const card = page.locator('#project-ap-microeconomics-notes')
  await expect(card).not.toHaveClass(/revealed/)
  await expect.poll(() => card.evaluate(element => new DOMMatrixReadOnly(getComputedStyle(element).transform).m42)).toBe(16)
  const offset = await card.evaluate(element => new Promise<number>((resolve, reject) => {
    // A queued transitionrun event can arrive after a 500ms transition finishes
    // on a busy browser. Observe the real reveal class mutation in its microtask
    // and pause the original CSS transition before the next painting opportunity.
    const observer = new MutationObserver(() => {
      if (!element.classList.contains('revealed')) return
      observer.disconnect()
      const transition = element.getAnimations().find(animation => (
        'transitionProperty' in animation && animation.transitionProperty === 'transform'
      ))
      if (!transition) {
        reject(new Error('Expected the CSS transform transition at reveal start'))
        return
      }
      transition.pause()
      transition.currentTime = 250
      resolve(new DOMMatrixReadOnly(getComputedStyle(element).transform).m42)
    })
    observer.observe(element, { attributes: true, attributeFilter: ['class'] })
    element.scrollIntoView({ block: 'center', behavior: 'instant' })
  }))
  expect(offset).toBeGreaterThan(0)
  await card.hover()
  await expect.poll(() => card.evaluate(element => element.matches(':hover'))).toBe(true)
  await expect.poll(() => card.evaluate(element => getComputedStyle(element).translate)).toBe('0px -2px')
  expect(await card.evaluate(element => new DOMMatrixReadOnly(getComputedStyle(element).transform).m42)).toBeCloseTo(offset, 2)
  await card.evaluate(element => element.getAnimations().forEach(animation => animation.finish()))
  await expect(card).toHaveCSS('opacity', '1')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(card).toHaveCSS('translate', 'none')
  await expect(card).toHaveCSS('transform', 'none')
})

test('AP rows and method groups remain readable without an animated parent displacement @reading-motion', async ({ page }) => {
  for (const [route, panel, child] of [
    ['/academics/', '.ap-panel', '.ap-row'],
    ['/research/', '.toolchain-panel', '.toolchain-group']
  ]) {
    await page.goto(route!)
    await expect(page.locator(panel!)).not.toHaveClass(/reveal/)
    await expect(page.locator(child!).first()).toHaveClass(/reveal/)
    const motion = await page.locator(child!).last().evaluate(element => {
      const style = getComputedStyle(element)
      const properties = style.transitionProperty.split(',').map(value => value.trim())
      const durations = style.transitionDuration.split(',').map(value => value.trim())
      return { opacity: style.opacity, duration: durations[properties.indexOf('transform')] }
    })
    expect(motion).toEqual({ opacity: '1', duration: '0.5s' })
  }
})

test('theme controls use bounded transitions for state changes', async ({ page }) => {
  await page.goto('/en/')

  const durations = await page.locator('.theme-orbit, .orbit-knob').evaluateAll((elements) => (
    elements.map((element) => getComputedStyle(element).transitionDuration)
  ))
  const milliseconds = durations.map((duration) => (
    duration.endsWith('ms') ? Number.parseFloat(duration) : Number.parseFloat(duration) * 1000
  ))

  expect(milliseconds.every((duration) => duration >= 180 && duration <= 320), JSON.stringify(durations)).toBe(true)
})

test('interactive button feedback stays inside the 160–220ms budget', async ({ page }) => {
  test.skip(!(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)), 'fine pointer only')
  for (const [route, selector] of [
    ['/404.html', '.y-button'],
    ['/honors/', '.filter-btn'],
    ['/research/', '.method-toggle, .tl-link']
  ]) {
    await page.goto(route!)
    const control = page.locator(selector!).first()
    await expect(control).toBeAttached()
    const durations = await page.locator(selector!).evaluateAll(elements => elements.flatMap(element => getComputedStyle(element).transitionDuration.split(',').map(value => Number.parseFloat(value) * (value.trim().endsWith('ms') ? 1 : 1000))))
    expect(durations.every(value => value >= 160 && value <= 220), `${route}: ${durations}`).toBe(true)
  }
})

test('the disabled concert playback button keeps its passive appearance on hover', async ({ page }) => {
  test.skip(!(await page.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches)), 'fine pointer only')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/concerts/')
  const playback = page.locator('[data-rail-playback]')
  await expect(playback).toBeDisabled()
  const appearance = () => playback.locator('span').evaluate(element => {
    const style = getComputedStyle(element)
    return [style.transform, style.color, style.backgroundColor, style.borderColor]
  })
  const before = await appearance()
  await playback.hover()
  expect(await appearance()).toEqual(before)
})

test('mobile menu close control uses a bounded hover transition', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en/')

  await page.locator('.menu-trigger').click()
  const close = page.locator('.mobile-menu-close')
  await expect(close).toBeVisible()

  const duration = await close.evaluate((element) => getComputedStyle(element).transitionDuration)
  const milliseconds = duration.endsWith('ms') ? Number.parseFloat(duration) : Number.parseFloat(duration) * 1000
  expect(milliseconds, duration).toBeGreaterThanOrEqual(180)
  expect(milliseconds, duration).toBeLessThanOrEqual(320)
})

test('reduced motion removes delayed mobile menu entry motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en/')

  await page.locator('.menu-trigger').click()
  const labels = page.locator('.mobile-menu a .mm-label')
  await expect(labels.last()).toBeVisible()
  const animations = await labels.evaluateAll(elements => elements.map(element => {
    const { animationName, animationDelay, opacity, transform } = getComputedStyle(element)
    return { animationName, animationDelay, opacity, transform }
  }))
  expect(animations).toEqual(animations.map(() => ({ animationName: 'none', animationDelay: '0s', opacity: '1', transform: 'none' })))
})

test('quick hash navigation reveals the targeted Works project', async ({ page }) => {
  await page.goto('/works/#project-ap-microeconomics-notes', { waitUntil: 'domcontentloaded' })
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')

  const target = page.locator('#project-ap-microeconomics-notes')
  await expect(target).toHaveClass(/revealed/)
  await expect(target).toHaveCSS('opacity', '1')
  await expect(target).toHaveCSS('transform', 'none')
})

type TitleRise = {
  starts: number
  duration: number
  finished: boolean
  samples: Array<{ offset: number; visible: boolean; y: number; hydrated: boolean }>
}

for (const prefix of ['', '/zh-hk', '/en']) for (const pageName of ['academics', 'honors', 'research', 'works', 'concerts']) {
  const route = `${prefix}/${pageName}/`
  test(`archive title rises once at the top and stays readable: ${route}`, async ({ page }) => {
    await page.addInitScript(() => {
      const rise: TitleRise = { starts: 0, duration: 0, finished: false, samples: [] }
      Object.assign(window, { archiveTitleRise: rise })
      const capture = (element: Element) => {
        const style = getComputedStyle(element)
        rise.samples.push({
          offset: style.transform === 'none' ? 0 : new DOMMatrixReadOnly(style.transform).m42,
          visible: style.visibility === 'visible' && style.opacity === '1',
          y: window.scrollY,
          hydrated: document.body.dataset.hydrated === 'true'
        })
      }
      document.addEventListener('animationstart', (event) => {
        const target = event.target
        if (event.animationName !== 'hero-title-rise' || !(target instanceof Element) || !target.matches('h1.hero-lyric')) return
        rise.starts += 1
        if (rise.starts !== 1) return
        const animation = target.getAnimations().find(animation => (animation as CSSAnimation).animationName === event.animationName)
        rise.duration = Number(animation?.effect?.getTiming().duration)
        const frame = () => {
          if (rise.finished) return
          capture(target)
          requestAnimationFrame(frame)
        }
        frame()
      })
      document.addEventListener('animationend', (event) => {
        const target = event.target
        if (event.animationName !== 'hero-title-rise' || !(target instanceof Element) || !target.matches('h1.hero-lyric')) return
        capture(target)
        rise.finished = true
      })
    })

    const readRise = () => page.evaluate(() => (window as Window & { archiveTitleRise?: TitleRise }).archiveTitleRise)
    const observeBeforeTakeover = route === '/en/research/'
    let releaseEntry: (() => void) | undefined
    if (observeBeforeTakeover) {
      const entryGate = new Promise<void>((resolve) => { releaseEntry = resolve })
      await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, async (entry) => {
        await entryGate
        await entry.continue()
      })
    }
    try {
      await page.goto(route, { waitUntil: 'commit' })
      if (observeBeforeTakeover) {
        await expect.poll(async () => (await readRise())?.samples.filter(sample => !sample.hydrated).length)
          .toBeGreaterThanOrEqual(2)
      }
    } finally {
      releaseEntry?.()
    }
    await waitForHydration(page)
    const heading = page.locator('h1.hero-title.hero-lyric')
    await expect.poll(async () => (await readRise())?.finished).toBe(true)
    const rise = (await readRise())!
    expect(rise.starts).toBe(1)
    expect(rise.duration).toBeGreaterThanOrEqual(600)
    expect(rise.duration).toBeLessThanOrEqual(800)
    expect(rise.samples.at(-1)?.offset).toBeCloseTo(0, 1)
    expect(rise.samples.every(sample => sample.visible && sample.y === 0)).toBe(true)
    expect(rise.samples.slice(1).every((sample, index) => sample.offset <= rise.samples[index]!.offset + .25)).toBe(true)
    await expect(heading).toHaveClass(/revealed/u)

    const offsets = await heading.evaluate((element) => {
      const original = element.getAnimations().find(animation => (animation as CSSAnimation).animationName === 'hero-title-rise')
      const effect = original?.effect
      if (!(effect instanceof KeyframeEffect)) throw new Error('Missing CSS title keyframes')

      // Sample the same CSS effect at fixed positions after the natural entrance.
      // On busy runners the start and end notifications can arrive in one frame.
      const timing = effect.getTiming()
      const sample = new Animation(new KeyframeEffect(element, effect.getKeyframes(), timing), document.timeline)
      const offset = () => {
        const transform = getComputedStyle(element).transform
        return transform === 'none' ? 0 : new DOMMatrixReadOnly(transform).m42
      }
      try {
        sample.currentTime = 0
        const start = offset()
        sample.currentTime = Number(timing.duration) / 2
        return { start, middle: offset() }
      } finally {
        sample.cancel()
      }
    })
    expect(offsets.start).toBeGreaterThanOrEqual(10)
    expect(offsets.start).toBeLessThanOrEqual(16)
    expect(offsets.middle).toBeGreaterThan(0)
    expect(offsets.middle).toBeLessThan(offsets.start)

    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0)
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await expect(heading).toHaveCSS('transform', /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/u)
    expect((await readRise())?.starts).toBe(1)
  })
}

test('major section headings enter once on viewport entry and stay settled when scrolling back', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.goto('/academics/')
  await waitForHydration(page)
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')

  const heading = page.locator('#sec-ap-archive .section-head')
  await expect(heading).toBeAttached()
  await expect(heading).not.toHaveClass(/revealed/)
  await heading.scrollIntoViewIfNeeded()
  await expect(heading).toHaveClass(/revealed/)
  await expect.poll(() => heading.evaluate((element) => {
    const style = getComputedStyle(element)
    return style.opacity === '1' && (style.transform === 'none' || style.transform === 'matrix(1, 0, 0, 1, 0, 0)')
  })).toBe(true)

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await expect(heading).toHaveClass(/revealed/)
  await heading.scrollIntoViewIfNeeded()
  await expect(heading).toHaveCSS('opacity', '1')
  await expect(heading).toHaveCSS('transform', 'none')
})

test('reduced motion keeps the home title static', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await waitForHydration(page)
  await expect(page.locator('.home-hero-typewriter')).toHaveCSS('animation-name', 'none')
})

test('hash arrival keeps the archive lyric heading readable', async ({ page }) => {
  await page.goto('/en/research/#fishfreshnet-v2', { waitUntil: 'domcontentloaded' })
  await waitForHydration(page)
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')

  const heading = page.locator('h1.hero-title')
  await expect(heading).toHaveText('You share this imperfect dream with me')
  await expect(heading).toHaveAccessibleName('Research · You share this imperfect dream with me')
  await expect(heading).toHaveCSS('opacity', '1')

  const target = page.locator('#fishfreshnet-v2')
  await expect(target).toHaveClass(/revealed/)
  await expect.poll(() => target.evaluate((element) => Number.parseFloat(getComputedStyle(element).opacity))).toBe(1)
  await expect.poll(() => target.evaluate((element) => getComputedStyle(element).transform)).toBe('none')
})

type ArchiveDetailMotionSample = { opacity: string; distance: number; name: string }
type ArchiveDetailMotionWindow = Window & { archiveDetailMotion?: ArchiveDetailMotionSample[] }

test('archive labels, credits and introduction stay readable during their entrance @reading-motion', async ({ page }) => {
  await page.addInitScript(() => {
    const samples: ArchiveDetailMotionSample[] = []
    Object.assign(window, { archiveDetailMotion: samples })
    document.addEventListener('animationstart', event => {
      if (event.animationName !== 'hero-detail-rise' || !(event.target instanceof HTMLElement)) return
      const element = event.target
      const record = () => {
        const style = getComputedStyle(element)
        const distance = style.transform === 'none' ? 0 : new DOMMatrixReadOnly(style.transform).m42
        samples.push({ opacity: style.opacity, distance, name: element.className })
      }
      record()
      requestAnimationFrame(record)
      element.addEventListener('animationend', record, { once: true })
    })
  })
  await page.goto('/en/research/')
  await waitForHydration(page)
  const readings = () => page.evaluate(() => (window as ArchiveDetailMotionWindow).archiveDetailMotion ?? [])
  await expect.poll(async () => new Set((await readings()).map(sample => sample.name)).size).toBe(3)
  const samples = await readings()
  expect(samples.every(item => item.opacity === '1' && item.distance >= 0 && item.distance <= 5)).toBe(true)
})

test('not-found page reason and return links are visible without an entrance @reading-motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en/404.html')
  await waitForHydration(page)
  await expect(page.locator('.archive-hero--error .hero-title')).toHaveCSS('animation-name', 'none')
  const reason = page.locator('.page-404 .hero-copy')
  await expect(reason).toHaveCSS('opacity', '1')
  await expect(reason).toBeInViewport()
  await expect(page.getByText(await reason.textContent() ?? '', { exact: true })).toHaveCount(1)
  const links = page.locator('.error-actions').getByRole('link')
  for (const link of await links.all()) await expect(link).toBeInViewport()
  await links.first().focus()
  await expect(links.first()).toBeFocused()
})

test('the concert archive remains readable at its fragment when enhancement fails @reading-motion', async ({ page }) => {
  const id = 'dengziqi-2024-08-25'
  const route = '/en/concerts/#concert-' + id
  await page.route(/\/assets\/vue\/ConcertsPage-[^/]+\.js$/u, request => request.abort('failed'))
  await page.goto(route)
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'error')
  await expect(page.locator('.page-load-error')).toBeVisible()
  const fallback = page.getByRole('list', { name: 'CONCERT ARCHIVE' })
  await expect(fallback.getByRole('listitem')).toHaveCount(16)
  await expect(fallback.locator('#concert-' + id)).toBeInViewport()
  await expect(fallback.locator('#concert-' + id)).toContainText('I AM GLORIA')
  await expect(page).toHaveURL(route)
})

test('a concert fragment stays in view after the skeleton is replaced by a load error @concert-fallback', async ({ page }) => {
  const id = 'concert-fforever-2026-10-06'
  const route = `/en/concerts/#${id}`
  await page.setViewportSize({ width: 844, height: 390 })
  let releaseChunk!: () => void
  const chunkGate = new Promise<void>(resolve => { releaseChunk = resolve })
  await page.route(/\/assets\/vue\/ConcertsPage-[^/]+\.js$/u, async request => {
    await chunkGate
    await request.abort('failed')
  })

  try {
    await page.goto(route, { waitUntil: 'commit' })
    await expect(page.locator('.page-content-skeleton')).toBeVisible()
    await page.addStyleTag({ content: 'html { overflow-anchor: none; }' })
  } finally {
    releaseChunk()
  }

  await expect(page.getByRole('alert').filter({ hasText: 'PAGE LOAD ERROR' })).toBeVisible()
  await expect(page.locator('.page-content-skeleton')).toHaveCount(0)
  const target = page.getByRole('list', { name: 'CONCERT ARCHIVE' }).locator(`#${id}`)
  await expect(target).toContainText('City of Stars')
  await expect(target).toBeInViewport({ ratio: .95 })
  await expect(page).toHaveURL(route)
})

async function skipToMainByKeyboard(page: Page, browserName: string) {
  const skipLink = page.getByRole('link', { name: 'Skip to main content' })
  // Playwright WebKit uses the default keyboard setting that skips links when tabbing.
  if (browserName === 'webkit') await skipLink.focus()
  else await page.keyboard.press('Tab')
  await expect(skipLink).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
}

test('the Honors filter responds to keyboard navigation during page arrival', async ({ page, browserName }) => {
  await page.goto('/en/honors/', { waitUntil: 'domcontentloaded' })
  await waitForHydration(page)
  await skipToMainByKeyboard(page, browserName)

  const filters = page.getByRole('group', { name: 'Filter honors by competition scope' })
  await page.keyboard.press('Tab')
  await expect(filters.getByRole('button', { name: /^All\b/u })).toBeFocused()
  await page.keyboard.press('Tab')
  const international = filters.getByRole('button', { name: /^International\b/u })
  await expect(international).toBeFocused()
  await page.keyboard.press('Space')
  await expect(international).toHaveAttribute('aria-pressed', 'true')
})

test('the Research methodology responds to keyboard navigation during page arrival', async ({ page, browserName }) => {
  await page.goto('/en/research/', { waitUntil: 'domcontentloaded' })
  await waitForHydration(page)
  await skipToMainByKeyboard(page, browserName)

  const main = page.getByRole('main')
  const methodology = main.locator('summary.method-toggle').first()
  await page.keyboard.press('Tab')
  await expect(methodology).toBeFocused()
  await expect(main.locator('.tl-item').first()).toHaveCSS('opacity', '1')
  await page.keyboard.press('Enter')
  await expect(main.locator('details.tl-method').first()).toHaveAttribute('open', '')
})

test('scrolling to the document end reveals the footer and all remaining content', async ({ page }) => {
  await page.goto('/concerts/')

  await page.locator('.site-footer').scrollIntoViewIfNeeded()
  await expect(page.locator('.site-footer')).toBeVisible()
  await expect.poll(() => page.locator('.reveal:not(.revealed)').count()).toBe(0)
})
