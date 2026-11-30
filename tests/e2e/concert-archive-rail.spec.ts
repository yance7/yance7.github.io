import { expect, test, type Locator, type Page } from '@playwright/test'
import { resolve, sep } from 'node:path'

const archiveIds = [
  'fforever-2026-10-06',
  'zhou-shen-2026-09-27',
  'wangsulong-2026-08-30',
  'wangsulong-2026-08-19',
  'xuezhiqian-2026-07-26',
  'zhoujielun-2026-06-26',
  'jd-summer-2026-05-31',
  'mayday-2026-05-15',
  'zhangjie-2026-04-19',
  'huangzihongfan-2026-03-14',
  'kpl-2025-11-08',
  'zhangyixing-2025-10-06',
  'taozhe-2025-09-19',
  'xietingfeng-2025-08-10',
  'zhangjie-2025-04-18',
  'dengziqi-2024-08-25'
] as const

const FIXED_NOW = new Date('2026-08-21T12:00:00+08:00')

function railOn(page: Page) {
  const shell = page.locator('.concert-archive-shell')
  const stage = page.locator('.concert-archive-rail')
  return {
    shell,
    stage,
    current: page.locator('[data-current-concert-id]'),
    centered: stage.locator('[data-centered="true"]'),
    occurrences: shell.getByRole('listitem'),
    previous: page.locator('[data-rail-direction="previous"]'),
    next: page.locator('[data-rail-direction="next"]'),
    playback: page.locator('[data-rail-playback]')
  }
}

async function gotoConcerts(page: Page, path = '/concerts/') {
  await page.clock.setFixedTime(FIXED_NOW)
  await page.goto(path)
  const rail = railOn(page)
  await expect(rail.shell).toHaveAttribute('data-rail-ready', 'true')
  return rail
}

async function gotoConcertFixture(page: Page, count: number) {
  const fixtureRoot = process.env.MEDIA_FIXTURE_ROOT ?? resolve(process.cwd(), process.env.PLAYWRIGHT_OUTPUT_DIR ?? 'test-results/local', 'media-fixture')
  await page.route('**/media-fixture/**', async route => {
    const relative = new URL(route.request().url()).pathname.slice('/media-fixture/'.length) || 'index.html'
    const file = resolve(fixtureRoot, relative)
    if (!file.startsWith(fixtureRoot + sep)) return route.abort()
    await route.fulfill({ path: file })
  })
  await page.goto('/media-fixture/?count=' + count)
  await expect(page.locator('html')).toHaveAttribute('data-fixture-ready', 'true')
  return railOn(page)
}

async function slotPosition(stage: Locator, id = archiveIds[0]) {
  return stage.locator('.concert-rail-card[data-concert-id="' + id + '"]').first().evaluate(element => {
    const box = element.getBoundingClientRect()
    return (box.left + box.right) / 2
  })
}

async function nextPaints(page: Page, frames = 8) {
  await page.evaluate(count => new Promise<void>(resolve => {
    const next = () => {
      if (--count === 0) resolve()
      else requestAnimationFrame(next)
    }
    requestAnimationFrame(next)
  }), frames)
}

test('reduced-motion concert controls visit every occurrence across three seams in both directions @concert-loop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rail = await gotoConcerts(page)
  await expect(rail.next).toBeEnabled()
  await expect(rail.previous).toBeEnabled()
  for (const [button, direction] of [[rail.next, 1], [rail.previous, -1]] as const) {
    for (let step = 1; step <= archiveIds.length * 3; step++) {
      await button.press('Enter')
      const index = (direction * step + archiveIds.length * 3) % archiveIds.length
      await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[index]!)
    }
  }
  await expect(rail.stage.locator('.concert-rail-card')).not.toHaveCount(archiveIds.length)
  await expect(page.locator('#concert-fforever-2026-10-06')).toHaveCount(1)
})

test('continuous wheel input rolls through three complete cycles and back without recycling a visible slot @concert-loop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rail = await gotoConcerts(page)
  await rail.stage.scrollIntoViewIfNeeded()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const result = await rail.stage.evaluate(async element => {
    const bounds = element.getBoundingClientRect()
    const width = bounds.width
    const stride = width / (width <= 500 ? 1.57 : width <= 790 ? 3.65 : 6.3)
    const start = element.closest('.concert-archive-shell')!
    const points = () => {
      const stage = element.getBoundingClientRect()
      return [...element.querySelectorAll<HTMLElement>('.concert-rail-card')].map(poster => {
        const rect = poster.getBoundingClientRect()
        return { slot: poster.dataset.concertSlot!, center: (rect.left + rect.right) / 2 - stage.left,
          width: Math.min(rect.right, stage.right) - Math.max(rect.left, stage.left) }
      }).filter(poster => poster.width > 0)
    }
    const selected = () => start.querySelector<HTMLElement>('[data-current-concert-id]')!.dataset.currentConcertId
    const visited: Array<string | undefined> = [selected()]
    let previous = points()
    let maxSlots = 0
    let biggest = { pixels: 0, direction: 0, step: 0 }
    const breaks: Array<{ step: number; direction: number; count: number; matches: number; width: number; slots: string[] }> = []
    for (const direction of [1, -1]) {
      for (let step = 0; step < 48 * 5; step++) {
        element.dispatchEvent(new WheelEvent('wheel', { deltaX: direction * stride / 5, bubbles: true, cancelable: true }))
        await new Promise<void>(done => requestAnimationFrame(() => done()))
        const current = points()
        maxSlots = Math.max(maxSlots, element.querySelectorAll('.concert-rail-card').length)
        const overlapping = current.flatMap(poster => {
          const old = previous.find(other => other.slot === poster.slot)
          return old ? [{ pixels: Math.abs(poster.center - old.center), step, direction }] : []
        })
        if (!current.length || !overlapping.length) {
          breaks.push({ step, direction, count: current.length, matches: overlapping.length, width,
            slots: [...element.querySelectorAll<HTMLElement>('.concert-rail-card')].map(card => card.dataset.concertSlot + ': ' + card.getBoundingClientRect().x)
          })
        }
        for (const sample of overlapping) if (sample.pixels > biggest.pixels) biggest = sample
        previous = current
        const active = selected()
        if (active !== visited.at(-1)) visited.push(active)
      }
    }
    return { visited, maxSlots, breaks: breaks.slice(0, 5), biggest, stride }
  })
  const expected = [archiveIds[0], ...[1, -1].flatMap(direction =>
    Array.from({ length: archiveIds.length * 3 }, (_, step) =>
      archiveIds[((step + 1) * direction + archiveIds.length * 3) % archiveIds.length]!))
  ]
  expect(result.visited).toEqual(expected)
  expect(result.maxSlots).toBeLessThanOrEqual(11)
  expect(result.breaks).toEqual([])
  expect(result.biggest.pixels, JSON.stringify(result.biggest)).toBeLessThanOrEqual(result.stride / 5 + .5)
})

test('concert archive exposes one ordered list with metadata and unique anchors @concert-loop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rail = await gotoConcerts(page)
  expect(await rail.occurrences.evaluateAll(rows => rows.map(row => row.getAttribute('data-concert-id')))).toEqual(archiveIds)
  await expect(rail.shell.locator('[data-concert-status="upcoming"]')).toHaveCount(3)
  await expect(rail.shell.locator('[data-concert-status="attended"]')).toHaveCount(13)
  await expect(rail.stage.getByRole('link')).toHaveCount(0)
  await expect(rail.stage.getByRole('button')).toHaveCount(0)
  await expect(rail.stage.locator('.concert-rail-track')).toHaveAttribute('aria-hidden', 'true')
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[0])
  await expect(rail.current).toContainText('2026.10.06')
  await expect(page.locator('.page-concerts > section')).toHaveCount(2)
})

test('two occurrences with a shared poster retain their own dates @concert-loop', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rail = await gotoConcerts(page, '/en/concerts/#concert-wangsulong-2026-08-30')
  await expect(rail.current).toHaveAttribute('data-current-concert-id', 'wangsulong-2026-08-30')
  await expect(rail.current).toContainText('2026.08.30')
  const thumbnail = await rail.centered.locator('img').getAttribute('src')
  await rail.next.press('Enter')
  await expect(rail.current).toHaveAttribute('data-current-concert-id', 'wangsulong-2026-08-19')
  await expect(rail.current).toContainText('2026.08.19')
  await expect(rail.centered.locator('img')).toHaveAttribute('src', thumbnail!)
})

test('native wheel consumes horizontal and Shift input while leaving vertical and pinch gestures alone @concert-input', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rail = await gotoConcerts(page)
  const wheel = async (deltaX: number, deltaY: number, keys: { shiftKey?: boolean; ctrlKey?: boolean } = {}) => rail.stage.evaluate((stage, data) => {
    const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, ...data })
    stage.dispatchEvent(event)
    return event.defaultPrevented
  }, { deltaX, deltaY, ...keys })
  const old = await slotPosition(rail.stage)
  expect(await wheel(0, 100)).toBe(false)
  expect(await wheel(70, 0, { ctrlKey: true })).toBe(false)
  expect(await slotPosition(rail.stage)).toBe(old)
  expect(await wheel(70, 0)).toBe(true)
  await expect.poll(() => slotPosition(rail.stage)).toBeLessThan(old - 65)
  expect(await wheel(0, -70, { shiftKey: true })).toBe(true)
  await expect.poll(() => slotPosition(rail.stage)).toBeCloseTo(old, 2)
})

test('ordinary wheel input over visible posters scrolls the document @concert-input', async ({ page }, testInfo) => {
  test.skip(testInfo.project.use.hasTouch === true, 'Native wheel applies on a fine pointer')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { stage } = await gotoConcerts(page)
  await stage.scrollIntoViewIfNeeded()
  const box = (await stage.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, Math.min(box.y + box.height / 2, 440))
  const old = await page.evaluate(() => scrollY)
  await page.mouse.wheel(0, -100)
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(old)
})

test('horizontal input follows the actual distance across a fractional layout breakpoint @concert-input', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rail = await gotoConcerts(page)
  const wheel = () => rail.stage.dispatchEvent('wheel', { deltaX: 30, bubbles: true, cancelable: true })
  for (const width of [499.8, 500.2]) {
    await rail.shell.evaluate((shell, value) => { shell.style.width = value + 'px' }, width)
    await expect.poll(async () => Math.abs(await rail.stage.evaluate(stage => stage.getBoundingClientRect().width) - width)).toBeLessThan(.06)
    const before = await slotPosition(rail.stage)
    await wheel()
    await expect.poll(async () => before - await slotPosition(rail.stage)).toBeCloseTo(30, 0)
  }
})

test('reverse drag immediately crosses the seam again without revealing an original @concert-input', async ({ page }, testInfo) => {
  test.skip(testInfo.project.use.hasTouch === true, 'The touch drag is covered with native Chromium input')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const originals: string[] = []
  page.on('request', request => { if (request.url().includes('/concerts/originals/')) originals.push(request.url()) })
  const rail = await gotoConcerts(page, '/en/concerts/#concert-' + archiveIds.at(-1))
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds.at(-1)!)
  await rail.stage.scrollIntoViewIfNeeded()
  const box = (await rail.stage.boundingBox())!
  const x = box.x + box.width * .66
  const y = Math.max(94, box.y + box.height / 2)
  const stride = box.width / (box.width <= 500 ? 1.57 : box.width <= 790 ? 3.65 : 6.3)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - stride, y, { steps: 9 })
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[0])
  await page.mouse.move(x, y, { steps: 9 })
  await page.mouse.up()
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds.at(-1)!)
  await expect(rail.stage).toHaveAttribute('data-dragging', 'false')
  await expect(rail.stage.locator('.poster-open, [data-original-src], a[href*="/originals/"]')).toHaveCount(0)
  expect(originals).toEqual([])
})

test('a native phone swipe can reverse across the seam and vertical touch still scrolls @concert-input', async ({ page, context, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'This test uses browser-native touch dispatch')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rail = await gotoConcerts(page, '/en/concerts/#concert-' + archiveIds.at(-1))
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds.at(-1)!)
  const cdp = await context.newCDPSession(page)
  const box = (await rail.stage.boundingBox())!
  const y = Math.max(110, box.y + box.height * .5)
  const x = box.x + box.width * .90
  const move = (x: number, y: number) => cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let step = 1; step <= 8; step++) await move(x - step * box.width * .073, y)
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[0])
  for (let step = 7; step >= 0; step--) await move(x - step * box.width * .073, y)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds.at(-1)!)
  const oldScroll = await page.evaluate(() => scrollY)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let step = 1; step <= 9; step++) await move(x, y + 18 * step)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(oldScroll - 30)
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds.at(-1)!)
})

test('cancelled touch drag releases capture without adding inertia @concert-input', async ({ page, context, browserName, isMobile }) => {
  test.skip(browserName !== 'chromium' || !isMobile, 'This test uses Chromium touch dispatch')
  const rail = await gotoConcerts(page, '/en/concerts/#concert-' + archiveIds[0])
  const cdp = await context.newCDPSession(page)
  const box = (await rail.stage.boundingBox())!
  const x = box.x + box.width * .7
  const y = Math.max(105, box.y + box.height / 2)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - 60, y }] })
  await expect(rail.stage).toHaveAttribute('data-dragging', 'true')
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] })
  await expect(rail.stage).toHaveAttribute('data-dragging', 'false')
  const stopped = await slotPosition(rail.stage)
  await nextPaints(page)
  expect(await slotPosition(rail.stage)).toBe(stopped)
})

test('concert controls keep focus and position after rapid directions @concert-input', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const rail = await gotoConcerts(page, '/en/concerts/#concert-' + archiveIds[0])
  await rail.next.focus()
  await rail.next.press('Enter')
  await rail.next.press('Enter')
  await rail.next.press('ArrowLeft')
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[1])
  await expect(rail.next).toBeFocused()
  await expect.poll(async () => rail.centered.evaluate(element => {
    const poster = element.getBoundingClientRect()
    const viewport = element.closest('.concert-archive-rail')!.getBoundingClientRect()
    return Math.abs((poster.left + poster.right - viewport.left - viewport.right) / 2)
  })).toBeLessThan(1)
})

test('pressing a concert control preserves the full button hit area @concert-input', async ({ page }, testInfo) => {
  test.skip(testInfo.project.use.hasTouch === true, 'This case holds down a mouse button before release')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const rail = await gotoConcerts(page, '/en/concerts/')
  await rail.next.scrollIntoViewIfNeeded()
  await rail.next.evaluate(button => button.focus({ preventScroll: true }))
  await expect(rail.next.locator('span')).toHaveCSS('outline-style', 'solid')
  expect(await rail.next.evaluate(button => {
    const box = button.getBoundingClientRect()
    return document.elementFromPoint(box.left + 1, box.top + 1) === button
  })).toBe(true)
  await rail.next.hover({ position: { x: 1, y: 1 } })
  const original = await rail.next.evaluate(button => button.getBoundingClientRect().toJSON())
  await page.mouse.down()
  try {
    await expect.poll(() => rail.next.evaluate(button => button.matches(':active'))).toBe(true)
    const pressed = await rail.next.evaluate(button => ({
      box: button.getBoundingClientRect().toJSON(),
      transform: getComputedStyle(button).transform
    }))
    expect(pressed.transform).toBe('none')
    expect(pressed.box).toEqual(original)
  } finally {
    await page.mouse.up()
  }
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[1])
})

test('automatic drift stops on focus and explicit pause, then resumes on request @concert-lifecycle', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  const rail = await gotoConcerts(page, '/en/concerts/')
  await rail.stage.scrollIntoViewIfNeeded()
  const initial = await slotPosition(rail.stage)
  await expect.poll(() => slotPosition(rail.stage)).toBeLessThan(initial - 2)
  await rail.playback.focus()
  const focused = await slotPosition(rail.stage)
  await nextPaints(page)
  expect(await slotPosition(rail.stage)).toBe(focused)
  await rail.playback.press('Enter')
  await expect(rail.playback).toHaveAccessibleName('Resume poster drift')
  await rail.playback.evaluate(button => button.blur())
  const paused = await slotPosition(rail.stage)
  await nextPaints(page)
  expect(await slotPosition(rail.stage)).toBe(paused)
  await rail.playback.press('Enter')
  await expect(rail.playback).toHaveAccessibleName('Pause poster drift')
  await expect.poll(() => slotPosition(rail.stage)).toBeLessThan(paused - 2)
})

test('drift stops offscreen without waiting for an observer callback @concert-lifecycle', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => {
    const NativeObserver = window.IntersectionObserver
    window.IntersectionObserver = class extends NativeObserver {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        let railWasVisible = false
        super((entries, observer) => {
          const delivered = entries.filter(entry => {
            if (!entry.target.matches('.concert-archive-rail')) return true
            if (railWasVisible || !entry.isIntersecting) return false
            railWasVisible = true
            return true
          })
          if (delivered.length) callback(delivered, observer)
        }, options)
      }
    }
  })
  const rail = await gotoConcerts(page, '/en/concerts/')
  await rail.stage.scrollIntoViewIfNeeded()
  const initial = await slotPosition(rail.stage)
  await expect.poll(() => slotPosition(rail.stage)).toBeLessThan(initial - 2)
  await page.evaluate(() => {
    const tail = document.createElement('div')
    tail.style.height = '120vh'
    document.body.append(tail)
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' })
  })
  await expect.poll(() => rail.stage.evaluate(stage => stage.getBoundingClientRect().bottom <= 0)).toBe(true)
  await nextPaints(page, 1)
  const offscreen = await slotPosition(rail.stage)
  await nextPaints(page)
  expect(await slotPosition(rail.stage)).toBe(offscreen)
  await rail.stage.scrollIntoViewIfNeeded()
  await expect(rail.stage).toBeInViewport()
  await expect.poll(() => slotPosition(rail.stage)).toBeLessThan(offscreen - 2)
})

test('automatic drift stops when hidden and respects a live reduced-motion change @concert-lifecycle', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => {
    const nativeMatchMedia = window.matchMedia.bind(window)
    window.matchMedia = query => {
      const list = nativeMatchMedia(query)
      if (query !== '(prefers-reduced-motion: reduce)') return list
      const add = list.addEventListener.bind(list)
      list.addEventListener = (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => {
        if (type !== 'change' && listener) add(type, listener, options)
      }
      return list
    }
    let forcedHidden = false
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => forcedHidden })
    document.addEventListener('test-hide-archive', () => { forcedHidden = true })
    document.addEventListener('test-show-archive', () => { forcedHidden = false })
  })
  const rail = await gotoConcerts(page, '/en/concerts/')
  await rail.stage.scrollIntoViewIfNeeded()
  const initial = await slotPosition(rail.stage)
  await expect.poll(() => slotPosition(rail.stage)).toBeLessThan(initial - 2)
  const setVisibility = (visible: boolean) => page.evaluate(show => {
    document.dispatchEvent(new Event(show ? 'test-show-archive' : 'test-hide-archive'))
    document.dispatchEvent(new Event('visibilitychange'))
  }, visible)
  await setVisibility(false)
  const hiddenPosition = await slotPosition(rail.stage)
  await nextPaints(page)
  expect(await slotPosition(rail.stage)).toBe(hiddenPosition)
  await setVisibility(true)
  await expect.poll(() => slotPosition(rail.stage)).toBeLessThan(hiddenPosition - 2)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
  await expect(rail.playback).toBeDisabled()
  await nextPaints(page, 2)
  const stopped = await slotPosition(rail.stage)
  await nextPaints(page)
  expect(await slotPosition(rail.stage)).toBe(stopped)
  await rail.previous.press('Space')
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds.at(-1)!)
})

test('concert hash keeps the real occurrence and centers it through resize @concert-lifecycle', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    const NativeObserver = window.ResizeObserver
    window.ResizeObserver = class extends NativeObserver {
      constructor(callback: ResizeObserverCallback) {
        super((entries, observer) => {
          const delivered = entries.filter(entry => !entry.target.matches('.concert-archive-rail'))
          if (delivered.length) callback(delivered, observer)
        })
      }
    }
  })
  const id = archiveIds[10]
  const rail = await gotoConcerts(page, '/zh-hk/concerts/?year=2025#concert-' + id)
  const anchor = rail.shell.locator('#concert-' + id)
  await expect(anchor).toHaveCount(1)
  await expect(rail.current).toHaveAttribute('data-current-concert-id', id)
  async function expectCentered() {
    await expect.poll(async () => rail.centered.evaluate(item => {
      const poster = item.getBoundingClientRect()
      const stage = item.closest('.concert-archive-rail')!.getBoundingClientRect()
      const steps = stage.width <= 500 ? 1.57 : stage.width <= 790 ? 3.65 : 6.3
      return Math.max(Math.abs((poster.left + poster.right - stage.left - stage.right) / 2),
        Math.abs(poster.width - stage.width * .82 / steps))
    })).toBeLessThan(1)
    await expect(rail.current).toHaveAttribute('data-current-concert-id', id)
  }
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport)
    await expectCentered()
  }
  // The container query also follows a layout change that produces no window or rail resize callback.
  await rail.shell.evaluate(shell => { shell.style.width = '340px' })
  await expectCentered()
  await expect(page).toHaveURL('/zh-hk/concerts/?year=2025#concert-' + id)
  await page.evaluate(next => { window.location.hash = 'concert-' + next }, archiveIds[3])
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[3])
  await page.goBack()
  await expect(rail.current).toHaveAttribute('data-current-concert-id', id)
})

test('returning from an unknown concert hash restores the linked occurrence @concert-lifecycle', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const path = '/en/concerts/#concert-' + archiveIds.at(-1)
  const rail = await gotoConcerts(page, path)
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds.at(-1)!)
  await rail.next.press('Enter')
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[0])
  await page.evaluate(() => { window.location.hash = 'concert-unknown' })
  await expect(page).toHaveURL('/en/concerts/#concert-unknown')
  await page.goBack()
  await expect(page).toHaveURL(path)
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds.at(-1)!)
})

test('concert language links carry the occurrence, search parameters and locale @concert-lifecycle', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const id = archiveIds[3]
  const rail = await gotoConcerts(page, '/concerts/?year=2026#concert-' + id)
  await expect(rail.current).toHaveAttribute('data-current-concert-id', id)
  const english = page.locator('.locale-switcher-desktop a[hreflang="en"]')
  await expect(english).toHaveAttribute('href', '/en/concerts/?year=2026#concert-' + id)
  await english.click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(rail.current).toHaveAttribute('data-current-concert-id', id)
})

test('width and loading remain usable without ResizeObserver or IntersectionObserver @concert-lifecycle', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined })
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined })
  })
  const rail = await gotoConcerts(page, '/en/concerts/#concert-' + archiveIds[5])
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[5])
  await expect(rail.centered.locator('.concert-poster')).toHaveAttribute('data-poster-state', 'ready')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(rail.centered.locator('img')).toBeVisible()
  await rail.previous.press('Enter')
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[4])
})

test('one concert has a single visual poster and disabled movement @concert-lifecycle', async ({ page }) => {
  const rail = await gotoConcertFixture(page, 1)
  await expect(rail.centered).toBeVisible()
  await expect(rail.occurrences).toHaveCount(1)
  await expect(rail.stage.locator('.concert-rail-card')).toHaveCount(1)
  for (const control of [rail.previous, rail.next, rail.playback]) await expect(control).toBeDisabled()
})

test('an empty concert rail offers a localized empty state @concert-lifecycle', async ({ page }) => {
  const rail = await gotoConcertFixture(page, 0)
  await expect(rail.stage).toBeHidden()
  await expect(page.locator('.archive-empty')).toBeVisible()
  await expect(rail.next).toBeDisabled()
})

test('changes to the archive preserve valid data while discarded occurrences disappear @concert-lifecycle', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const rail = await gotoConcertFixture(page, 16)
  await rail.previous.press('Enter')
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[0])
  await page.getByRole('button', { name: 'Keep three shows' }).click()
  await expect(rail.occurrences).toHaveCount(3)
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds.at(-1)!)
  await rail.previous.press('Enter')
  await expect(rail.occurrences).toHaveCount(3)
  await expect(rail.current).toHaveAttribute('data-current-concert-id', archiveIds[13])
})

test('regular and enlarged English archive copy leaves every control and detail readable @concert-lifecycle', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 320, height: 720 })
  const rail = await gotoConcerts(page, '/en/concerts/#concert-' + archiveIds[6])
  for (const fontSize of ['100%', '200%']) {
    const root = page.locator('html')
    await root.evaluate((element, size) => { element.style.fontSize = size }, fontSize)
    await expect(root).toHaveCSS('font-size', fontSize === '200%' ? '32px' : '16px')
    await expect(rail.current).toContainText('Beijing Workers Stadium')
    for (const control of [rail.next, rail.previous, rail.playback]) {
      const box = (await control.boundingBox())!
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(320)
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  }
})
