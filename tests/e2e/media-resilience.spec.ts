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

const posterRetryTarget = '**/assets/images/concerts/thumbs/concert-20261006-fforever.*'
const firstConcert = '/en/concerts/#concert-fforever-2026-10-06'

function currentThumbnail(page: Page) {
  return page.locator('.concert-rail-card[data-centered="true"] .concert-poster')
}

async function preparePosterRetry(page: Page, path = firstConcert) {
  const thumbnails: string[] = []
  const originals: string[] = []
  let allowRetry = false
  page.on('request', request => {
    if (request.url().includes('/concerts/originals/')) originals.push(request.url())
  })
  await page.route(posterRetryTarget, async route => {
    thumbnails.push(new URL(route.request().url()).pathname)
    if (allowRetry) await route.continue()
    else await route.fulfill({ status: 503, headers: { 'cache-control': 'no-store' } })
  })
  await page.goto(path)
  const poster = currentThumbnail(page)
  const caption = page.locator('.concert-current')
  const retry = caption.getByRole('button', { name: 'Retry image', exact: true })
  await expect(poster).toHaveAttribute('data-poster-state', 'error')
  await expect(retry).toBeVisible()
  return { poster, caption, retry, thumbnails, originals, allow: () => { allowRetry = true } }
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
  try {
    await expect(status).toHaveText('Loading poster')
    await expect(status).toHaveAttribute('aria-live', 'off')
    await expect(poster).toHaveAttribute('aria-busy', 'true')
  } finally { gate.release() }
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
  await expect(poster.locator('.poster-skeleton')).toHaveCount(0)
  await expect(status).toHaveCount(0)
  await expect(poster).toHaveAttribute('aria-busy', 'false')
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
  const oldSource = await poster.locator('.poster-foreground').getAttribute('src')
  await page.getByRole('button', { name: 'Change poster', exact: true }).click()
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
  await expect(poster.locator('.poster-foreground')).not.toHaveAttribute('src', oldSource!)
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
  await expect(currentThumbnail(page)).toHaveAttribute('data-poster-state', 'ready')
  await expect(page.locator('.concert-archive-occurrences').getByRole('listitem')).toHaveCount(16)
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


test('poster WebP failure falls back to a decoded JPEG exactly once', async ({ page }) => {
  const requests = new Map<string, number>()
  await page.route('**/assets/images/concerts/thumbs/*.webp', async route => {
    const url = route.request().url()
    requests.set(url, (requests.get(url) ?? 0) + 1)
    await route.fulfill({ status: 404, headers: { 'cache-control': 'no-store' } })
  })
  await page.goto(firstConcert)
  const poster = currentThumbnail(page)
  await poster.scrollIntoViewIfNeeded()
  const image = poster.locator('.poster-foreground')
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await expect.poll(() => image.evaluate(element => (element as HTMLImageElement).currentSrc)).toMatch(/\.jpg$/)
  expect([...requests.values()].every(count => count <= 2)).toBe(true)
  await expect(poster).toHaveAttribute('data-poster-state', 'ready')
})

for (const activation of ['mouse', 'Enter', 'Space', 'touch'] as const) {
  test('poster retry preserves the caption focus and thumbnail bounds with ' + activation + ' @poster-retry', async ({ page }, testInfo) => {
    test.skip(activation === 'touch' && testInfo.project.use.hasTouch !== true, 'Native touch requires a touch project')
    const scenario = await preparePosterRetry(page)
    const { poster, caption, retry, thumbnails, originals } = scenario
    const size = await poster.evaluate(element => [element.clientWidth, element.clientHeight])
    const previousRequest = Number(await poster.locator('img').getAttribute('data-request-id'))
    const current = await caption.getAttribute('data-current-concert-id')
    const initialThumbnails = [...new Set(thumbnails)]
    expect(initialThumbnails).toHaveLength(2)
    expect(initialThumbnails.every(path => path.includes('/thumbs/'))).toBe(true)
    scenario.allow()

    if (activation === 'mouse') await retry.click()
    else if (activation === 'touch') await retry.tap()
    else await retry.press(activation)
    await expect(caption).toBeFocused()
    await expect(caption).toHaveAttribute('data-current-concert-id', current!)
    await expect(retry).toHaveCount(0)
    await expect(poster).toHaveAttribute('data-poster-state', 'ready')
    await expect(poster.locator('img')).toHaveAttribute('data-request-id', String(previousRequest + 1))
    expect(await poster.evaluate(element => [element.clientWidth, element.clientHeight])).toEqual(size)
    expect(thumbnails.slice(initialThumbnails.length).every(path => initialThumbnails.includes(path))).toBe(true)
    expect(thumbnails.length).toBeGreaterThan(initialThumbnails.length)
    await expect(page.locator('a[href*="/concerts/originals/"]')).toHaveCount(0)
    expect(originals).toEqual([])
  })
}

test('poster retry rehomes keyboard focus when horizontal wheel input changes the selection @poster-retry', async ({ page }, testInfo) => {
  test.skip(testInfo.project.use.hasTouch === true, 'Horizontal wheel is covered on desktop')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const { caption, retry } = await preparePosterRetry(page, '/en/concerts/')
  await expect(caption).toHaveAttribute('data-current-concert-id', 'fforever-2026-10-06')
  const stage = page.locator('.concert-archive-rail')
  await stage.scrollIntoViewIfNeeded()
  await retry.evaluate(button => button.focus({ preventScroll: true }))
  await expect(retry).toBeFocused()
  await stage.hover()
  await page.mouse.wheel(210, 0)
  await expect(caption).toHaveAttribute('data-current-concert-id', 'zhou-shen-2026-09-27')
  await expect(caption).toBeFocused()
  await expect(retry).toHaveCount(0)
})

test('poster deadline ignores a real late image load until the user retries @poster-retry', async ({ page }) => {
  await page.clock.install()
  const responseGate = deferred()
  await page.route(posterRetryTarget, async route => {
    const response = await route.fetch()
    await responseGate.promise
    await route.fulfill({ response })
  })
  try {
    await page.goto(firstConcert, { waitUntil: 'domcontentloaded' })
    const poster = currentThumbnail(page)
    await expect(poster).toHaveAttribute('data-poster-state', 'loading')
    await page.clock.fastForward(12001)
    await expect(poster).toHaveAttribute('data-poster-state', 'error')
    responseGate.release()
    await expect.poll(() => poster.locator('.poster-foreground').evaluate(element => (element as HTMLImageElement).complete)).toBe(true)
    await expect(poster).toHaveAttribute('data-poster-state', 'error')
    await page.getByRole('button', { name: 'Retry image', exact: true }).click()
    await expect(poster).toHaveAttribute('data-poster-state', 'ready')
  } finally {
    responseGate.release()
  }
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
