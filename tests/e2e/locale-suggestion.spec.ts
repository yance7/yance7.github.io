import { chromium, expect, test, type Page } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

const suggestion = (page: Page) => page.getByRole('group', { name: '语言建议' })

const nativePreferences = [
  ['en-US', 'English', '/en/'],
  ['zh-Hant', '繁體中文', '/zh-hk/'],
  ['zh-HK', '繁體中文', '/zh-hk/'],
  ['zh-TW', '繁體中文', '/zh-hk/'],
  ['zh-MO', '繁體中文', '/zh-hk/'],
  ['zh-Hant-CN', '繁體中文', '/zh-hk/']
] as const

for (const [locale, label, href] of nativePreferences) {
  test.describe(`native ${locale}`, () => {
    test.use({ locale })

    test('suggests a language on the bare home URL without changing the page language', async ({ page }) => {
      await page.goto('/')
      await waitForHydration(page)
      await expect(suggestion(page).getByRole('link', { name: label, exact: true })).toHaveAttribute('href', href)
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
      await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute('href', 'https://yance.me/')
      expect(await page.evaluate(() => location.pathname)).toBe('/')
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
    })
  })
}

for (const locale of ['zh-CN', 'zh-Hans', 'zh-Hans-HK', 'fr-FR']) {
  test.describe(`native ${locale}`, () => {
    test.use({ locale })

    test('keeps the bare home URL quiet', async ({ page }) => {
      await page.goto('/')
      await waitForHydration(page)
      await expect(suggestion(page)).toHaveCount(0)
    })
  })
}

test.describe('mixed preferences', () => {
  test.use({ locale: 'fr-FR' })

  const cases = [
    { preferences: ['fr-FR', 'ZH-hAnT-tW', 'en-US'], destination: '/zh-hk/' },
    { preferences: ['fr-FR', 'EN-gb', 'zh-TW'], destination: '/en/' },
    { preferences: ['fr-FR', 'zh-Hans-HK', 'en-US'], destination: null },
    { preferences: ['fr-FR', 'zh-Latn-TW', 'not_a_tag', 'en-US'], destination: '/en/' },
    { preferences: ['fr-FR', 'zh', 'de-DE'], destination: null }
  ]

  for (const { preferences, destination } of cases) {
    test(`uses the first supported preference from ${preferences.join(', ')}`, async ({ page }) => {
      await page.addInitScript(languages => {
        Object.defineProperty(navigator, 'languages', { configurable: true, value: languages })
      }, preferences)
      await page.goto('/')
      await waitForHydration(page)
      if (destination) await expect(suggestion(page).getByRole('link')).toHaveAttribute('href', destination)
      else await expect(suggestion(page)).toHaveCount(0)
    })
  }
})

test.describe('an English browser', () => {
  test.use({ locale: 'en-US' })

  for (const path of ['/en/', '/zh-hk/', '/index.html', '/?', '/#', '/?source=archive', '/#home-worlds']) {
    test(`keeps the suggestion hidden on ${path}`, async ({ page }) => {
      await page.goto(path)
      await waitForHydration(page)
      await expect(suggestion(page)).toHaveCount(0)
    })
  }

  test('shows the suggestion when an external document links to the bare homepage', async ({ page, baseURL }) => {
    const incoming = new URL('/incoming', baseURL)
    incoming.hostname = 'localhost'
    await page.route(incoming.href, route => route.fulfill({
      contentType: 'text/html',
      body: `<a href="${new URL('/', baseURL).href}">Open archive</a>`
    }))
    await page.goto(incoming.href)
    await page.getByRole('link', { name: 'Open archive' }).click()
    await waitForHydration(page)
    await expect(suggestion(page)).toBeVisible()
    expect(await page.evaluate(() => new URL(document.referrer).hostname)).toBe('localhost')
  })

  test('suppresses a return to the root from another site page', async ({ page, baseURL }) => {
    await page.goto('/academics/')
    await waitForHydration(page)
    await page.getByRole('banner').getByRole('link', { name: '返回首页: Yance.', exact: true }).click()
    await expect(page).toHaveURL(new URL('/', baseURL).href)
    await waitForHydration(page)
    await expect(suggestion(page)).toHaveCount(0)
    expect(await page.evaluate(() => new URL(document.referrer).pathname)).toBe('/academics/')
  })

  test('suppresses an internal home link when the browser sends no referrer', async ({ page, baseURL }) => {
    await page.route('**/academics/', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, headers: { ...response.headers(), 'referrer-policy': 'no-referrer' } })
    })
    await page.goto('/academics/')
    await page.getByRole('banner').getByRole('link', { name: '返回首页: Yance.', exact: true }).click()

    await expect(page).toHaveURL(new URL('/', baseURL).href)
    await waitForHydration(page)
    expect(await page.evaluate(() => document.referrer)).toBe('')
    await expect(suggestion(page)).toHaveCount(0)
    expect(await page.evaluate(() => ({ ...sessionStorage }))).toEqual({})

    await page.goto('/academics/')
    await page.goto('/')
    await expect(suggestion(page)).toBeVisible()
  })

  test('reloads an eligible document without reopening the suggestion', async ({ page }) => {
    await page.goto('/')
    await expect(suggestion(page)).toBeVisible()
    await page.reload()
    await waitForHydration(page)
    await expect(suggestion(page)).toHaveCount(0)
  })

  test('restores the history entry without reopening the suggestion', async ({ page, baseURL }) => {
    await page.goto('/')
    await expect(suggestion(page)).toBeVisible()
    await page.goto('/academics/')
    await page.goBack({ waitUntil: 'commit' })
    await page.waitForFunction(url => location.href === url, new URL('/', baseURL).href)
    await waitForHydration(page)
    await expect(suggestion(page)).toHaveCount(0)
  })

  test('dismisses the suggestion for the rest of the tab session', async ({ page }) => {
    await page.goto('/')
    await suggestion(page).getByRole('button', { name: '关闭语言建议' }).click()
    await expect(suggestion(page)).toHaveCount(0)
    expect(await page.evaluate(() => ({ ...sessionStorage }))).toEqual({ 'yance-locale-suggestion-dismissed': '1' })

    await page.goto('/academics/')
    await page.goto('/')
    await waitForHydration(page)
    expect(await page.evaluate(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).type)).toBe('navigate')
    await expect(suggestion(page)).toHaveCount(0)
  })

  test('closes the first offer when leaving the homepage during this tab session', async ({ page }) => {
    await page.goto('/')
    await expect(suggestion(page)).toBeVisible()
    await page.goto('/academics/')
    await page.goto('/')
    await waitForHydration(page)
    await expect(suggestion(page)).toHaveCount(0)
    expect(await page.evaluate(() => ({ ...sessionStorage }))).toEqual({ 'yance-locale-suggestion-dismissed': '1' })
  })

  test('follows the suggested language link and remembers only its site locale', async ({ page }) => {
    await page.goto('/')
    const link = suggestion(page).getByRole('link', { name: 'English' })
    await expect(link).toHaveAttribute('lang', 'en')
    await link.click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
    expect(await page.evaluate(() => location.pathname)).toBe('/en/')
    expect(await page.evaluate(() => ({ ...sessionStorage }))).toEqual({ 'yance-locale': 'en' })
    expect(await page.evaluate(() => localStorage.getItem('yance-locale'))).toBeNull()
  })

  test('prioritizes a manual language choice made with the existing switcher', async ({ page }) => {
    await page.goto('/academics/')
    await waitForHydration(page)
    const mobile = page.locator('.locale-switcher-mobile summary')
    if (await mobile.isVisible()) await mobile.click()
    await page.getByRole('navigation', { name: '语言选择' }).getByRole('link', { name: /^切换至繁體中文:/u }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-HK')
    expect(await page.evaluate(() => sessionStorage.getItem('yance-locale'))).toBe('zh-HK')
    expect(await page.evaluate(() => localStorage.getItem('yance-locale'))).toBeNull()

    await page.goto('/')
    await waitForHydration(page)
    await expect(suggestion(page)).toHaveCount(0)
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  })

  test('remembers a native language selection before the startup scripts load', async ({ page }) => {
    await page.route('**/ssg-bootstrap.js', route => route.abort())
    await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, route => route.abort())
    await page.goto('/academics/')
    await expect(page.locator('body')).not.toHaveAttribute('data-hydrated', 'true')

    const mobile = page.locator('.locale-switcher-mobile summary')
    if (await mobile.isVisible()) await mobile.click()
    await page.getByRole('navigation', { name: '语言选择' }).getByRole('link', { name: /^切换至繁體中文:/u }).click()

    await expect(page).toHaveURL(/\/zh-hk\/academics\/$/u)
    expect(await page.evaluate(() => sessionStorage.getItem('yance-locale'))).toBe('zh-HK')
  })

  test('respects an earlier saved site language', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('yance-locale', 'zh-CN'))
    await page.goto('/')
    await waitForHydration(page)
    await expect(suggestion(page)).toHaveCount(0)
    expect(await page.evaluate(() => sessionStorage.getItem('yance-locale'))).toBeNull()
  })

  test('leaves native language navigation available when storage is denied', async ({ page }) => {
    await page.addInitScript(() => {
      for (const name of ['localStorage', 'sessionStorage']) {
        Object.defineProperty(window, name, {
          get() { throw new DOMException('Storage access denied', 'SecurityError') }
        })
      }
    })
    await page.goto('/')
    await suggestion(page).getByRole('link', { name: 'English' }).click()
    await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  })
})

test.describe('without scripts', () => {
  test.use({ locale: 'en-US', javaScriptEnabled: false })

  test('keeps the Simplified Chinese homepage and native language links available', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
    await expect(page.locator('main#main h1')).toContainText('Yance')
    await expect(suggestion(page)).toHaveCount(0)
    await expect(page.locator('.locale-switcher a[hreflang="en"]').first()).toHaveAttribute('href', '/en/')
  })
})

test('keeps the suggestion closed on a real browser cache restoration', async ({ baseURL }, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'Uses the full Chromium browser to verify a persisted pageshow')
  const browser = await chromium.launch({ channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] })
  try {
    const context = await browser.newContext({ baseURL, locale: 'en-US', reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.addInitScript(() => {
      window.addEventListener('pageshow', event => {
        if (event.persisted) document.documentElement.dataset.restoredFromHistory = 'true'
      })
    })
    await page.goto('/')
    await expect(suggestion(page)).toBeVisible()
    await page.goto('/academics/')
    await page.goBack({ waitUntil: 'commit' })
    await page.waitForFunction(url => location.href === url, new URL('/', baseURL).href)
    await expect(page.locator('html')).toHaveAttribute('data-restored-from-history', 'true')
    await expect(suggestion(page)).toHaveCount(0)
  } finally {
    await browser.close()
  }
})

const prerenderedLayoutSelectors = [
  '.site-nav',
  '.home-hero-copy',
  '.home-hero-visual'
]
const homeLayoutSelectors = ['.home-hero-slideshow__panel', '.home-hero-particles', ...prerenderedLayoutSelectors]

async function homeGeometry(page: Page, selectors = homeLayoutSelectors) {
  await expect(page.locator(selectors[0]!)).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  return page.evaluate(items => items.map(selector => {
    const item = document.querySelector<HTMLElement>(selector)
    if (!item) throw new Error(`Missing ${selector}`)
    if (item.dataset.inkBounds) {
      // Use the painted mask bounds once the canvas replaces the fallback SVG.
      const canvas = item.querySelector('canvas')
      if (!canvas?.width || !canvas.height) throw new Error('The YANCE mask is not painted')
      const frame = canvas.getBoundingClientRect()
      const ink = JSON.parse(item.dataset.inkBounds) as { left: number; top: number; width: number; height: number }
      const pixelRatio = Number(item.dataset.pixelRatio)
      const scaleX = frame.width * pixelRatio / canvas.width
      const scaleY = frame.height * pixelRatio / canvas.height
      const left = frame.left + ink.left * scaleX
      const top = frame.top + ink.top * scaleY
      return { left, top, right: left + ink.width * scaleX, bottom: top + ink.height * scaleY }
    }
    const { left, top, right, bottom } = item.getBoundingClientRect()
    return { left, top, right, bottom }
  }), selectors)
}

async function enhancedHomeGeometry(page: Page) {
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/)
  // The canvas mask finishes loading after the page fonts and hydration settle.
  await expect(page.locator('.home-hero-particles')).toHaveAttribute('data-particle-state', 'paused')
  return homeGeometry(page)
}

function expectSameGeometry(
  actual: Awaited<ReturnType<typeof homeGeometry>>,
  baseline: Awaited<ReturnType<typeof homeGeometry>>,
  selectors = homeLayoutSelectors
) {
  actual.forEach((rect, position) => {
    const reference = baseline[position]!
    for (const edge of ['left', 'top', 'right', 'bottom'] as const) {
      expect(rect[edge], `${selectors[position]} ${edge}`).toBeCloseTo(reference[edge], 0)
    }
  })
}

test.describe('suggestion geometry', () => {
  test.use({ locale: 'en-US' })

  test('hydrates the suggestion without moving the prerendered homepage', async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 640 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    let releaseEntry!: () => void
    const entryGate = new Promise<void>(resolve => { releaseEntry = resolve })
    await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, async route => {
      await entryGate
      await route.continue()
    })

    let baseline: Awaited<ReturnType<typeof homeGeometry>>
    try {
      await page.goto('/', { waitUntil: 'commit' })
      await expect(page.locator('.home-hero-visual')).toHaveCSS('position', 'relative')
      await expect(page.locator('body')).not.toHaveAttribute('data-hydrated', 'true')
      await expect(suggestion(page)).toHaveCount(0)
      baseline = await homeGeometry(page, prerenderedLayoutSelectors)
    } finally {
      releaseEntry()
    }

    await waitForHydration(page)
    await expect(suggestion(page)).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/)
    expectSameGeometry(await homeGeometry(page, prerenderedLayoutSelectors), baseline, prerenderedLayoutSelectors)
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true)
  })

  for (const viewport of [{ width: 1366, height: 640 }, { width: 1280, height: 680 }, { width: 320, height: 568 }, { width: 390, height: 844 }]) {
    test(`preserves homepage geometry at ${viewport.width}×${viewport.height}`, async ({ browser, page, baseURL }) => {
      await page.setViewportSize(viewport)
      const colorScheme = viewport.width === 1366 || viewport.width === 320 ? 'dark' : 'light'
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      const quietContext = await browser.newContext({ baseURL, locale: 'zh-CN', viewport, reducedMotion: 'reduce', colorScheme })
      try {
        const quietPage = await quietContext.newPage()
        await quietPage.goto('/')
        await waitForHydration(quietPage)
        await expect(suggestion(quietPage)).toHaveCount(0)
        const baseline = await enhancedHomeGeometry(quietPage)

        await page.goto('/')
        await waitForHydration(page)
        const prompt = suggestion(page)
        await expect(prompt).toBeVisible()
        const shown = await enhancedHomeGeometry(page)
        expectSameGeometry(shown, baseline)
        const tip = await prompt.evaluate(element => {
          const { left, top, right, bottom } = element.getBoundingClientRect()
          return { left, top, right, bottom }
        })
        const frame = shown.at(-1)!
        expect(tip.left).toBeGreaterThanOrEqual(frame.left)
        expect(tip.right).toBeLessThanOrEqual(frame.right)
        expect(tip.top).toBeGreaterThanOrEqual(frame.top)
        expect(tip.bottom).toBeLessThanOrEqual(frame.bottom)
        shown.slice(0, -1).forEach((obstacle, position) => {
          const separate = tip.right <= obstacle.left || tip.left >= obstacle.right || tip.bottom <= obstacle.top || tip.top >= obstacle.bottom
          expect(separate, `${homeLayoutSelectors[position]} intersects the language suggestion`).toBe(true)
        })
        for (const control of await prompt.locator('a, button').all()) {
          const bounds = await control.boundingBox()
          expect(bounds?.width ?? 0).toBeGreaterThanOrEqual(44)
          expect(bounds?.height ?? 0).toBeGreaterThanOrEqual(44)
        }

        await prompt.getByRole('button', { name: '关闭语言建议' }).click()
        await expect(prompt).toHaveCount(0)
        expectSameGeometry(await enhancedHomeGeometry(page), baseline)
      } finally {
        await quietContext.close()
      }
    })
  }
})
