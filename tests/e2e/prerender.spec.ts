import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

const staticPages = [
  { key: 'home', path: '/', evidenceHref: 'https://fresheye.yance.me' },
  { key: 'academics', path: '/academics/' },
  { key: 'honors', path: '/honors/' },
  { key: 'research', path: '/research/', evidenceHref: 'https://github.com/yance7/FishFreshNetV2' },
  { key: 'works', path: '/works/', evidenceHref: 'https://fresheye.yance.me' },
  { key: 'others', path: '/others/' }
]
const locales = [
  { prefix: '', key: 'zh-CN', notice: '核心内容与链接可直接浏览', fontName: 'zh-cn' },
  { prefix: '/zh-hk', key: 'zh-HK', notice: '核心內容與連結可直接瀏覽', fontName: 'zh-hk' },
  { prefix: '/en', key: 'en', notice: 'Core content and links remain available without JavaScript', fontName: 'en' }
]
const routes = locales.flatMap(({ prefix, key, notice }) => staticPages.map(({ key: pageKey, path, evidenceHref }) => ({
  path: prefix ? `${prefix}${path}` : path,
  pageKey,
  locale: key,
  notice,
  evidenceHref
})))
const fallbackRoutes = [
  {
    marker: 'concerts', path: '/concerts/', kicker: '演唱会', heading: '缘分让我们相遇乱世以外',
    credit: { artist: '邓紫棋', song: '「光年之外」', release: '2016 年《Passengers》电影主题曲单曲' },
    localeLinks: ['/concerts/', '/zh-hk/concerts/', '/en/concerts/'], homeHref: '/'
  },
  {
    marker: 'concerts', path: '/zh-hk/concerts/', kicker: '演唱會', heading: '緣分讓我們相遇亂世以外',
    credit: { artist: '鄧紫棋', song: '「光年之外」', release: '2016 年《Passengers》電影主題曲單曲' },
    localeLinks: ['/concerts/', '/zh-hk/concerts/', '/en/concerts/'], homeHref: '/zh-hk/'
  },
  {
    marker: 'concerts', path: '/en/concerts/', kicker: 'Concerts', heading: 'Fate brought us together beyond this restless world',
    credit: { artist: 'G.E.M.', song: '“Light Years Away”', release: 'Light Years Away ("Passengers" Movie Theme Song) – Single (2016)' },
    localeLinks: ['/concerts/', '/zh-hk/concerts/', '/en/concerts/'], homeHref: '/en/'
  },
  { marker: '404', path: '/404.html', heading: '这一页走丢了', localeLinks: ['/', '/zh-hk/', '/en/'], homeHref: '/' },
  { marker: '404', path: '/zh-hk/404.html', heading: '這一頁走失了', localeLinks: ['/', '/zh-hk/', '/en/'], homeHref: '/zh-hk/' },
  { marker: '404', path: '/en/404.html', heading: 'This page wandered off', localeLinks: ['/', '/zh-hk/', '/en/'], homeHref: '/en/' }
] as const

for (const contract of fallbackRoutes) {
  if (contract.marker !== 'concerts') continue
  test(`concert startup shell keeps its lyric heading and credit through takeover: ${contract.path}`, async ({ page }) => {
    let markEntryRequested!: () => void
    let releaseEntry!: () => void
    const entryRequested = new Promise<void>((resolve) => { markEntryRequested = resolve })
    const entryGate = new Promise<void>((resolve) => { releaseEntry = resolve })
    await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, async (route) => {
      markEntryRequested()
      await entryGate
      await route.continue()
    })

    try {
      await page.goto(contract.path, { waitUntil: 'commit' })
      await entryRequested
      const shell = page.locator('.startup-shell .shell-fallback')
      const heading = shell.getByRole('heading', { level: 1 })
      await expect(heading).toHaveText(contract.heading)
      await expect(heading).toHaveAccessibleName(`${contract.kicker} · ${contract.heading}`)
      await expect(shell.locator('.shell-fallback-kicker')).toHaveText(contract.kicker)
      const credit = shell.locator('.shell-fallback-credit')
      await expect(credit).toContainText(contract.credit.artist)
      await expect(credit).toContainText(contract.credit.song)
      await expect(credit).toContainText(contract.credit.release)
      await expect(shell.locator(':scope > .shell-fallback-kicker + h1 + .shell-fallback-credit + p')).not.toBeEmpty()
    } finally {
      releaseEntry()
    }

    await waitForHydration(page)
    const heading = page.getByRole('heading', { level: 1 })
    await expect(heading).toHaveCount(1)
    await expect(heading).toHaveText(contract.heading)
    await expect(heading).toHaveAccessibleName(`${contract.kicker} · ${contract.heading}`)
    await expect(page.locator('.hero-main > .hero-kicker + h1.hero-lyric + .lyric-credit + .hero-copy')).not.toBeEmpty()
    await expect(page.locator('.lyric-credit')).toContainText(contract.credit.artist)
    await expect(page.locator('.lyric-credit')).toContainText(contract.credit.song)
    await expect(page.locator('.lyric-credit .lc-release')).toContainText(contract.credit.release)
  })
}

async function deferGreetingFontFallback(page: import('@playwright/test').Page) {
  // This test deliberately holds the font response while comparing layout.
  // Keep that wait separate from the real one-second fallback tested elsewhere.
  await page.addInitScript(() => {
    const nativeSetTimeout = window.setTimeout.bind(window)
    window.setTimeout = ((callback: TimerHandler, delay = 0, ...args: unknown[]) => (
      nativeSetTimeout(callback, delay === 1000 ? 60_000 : delay, ...args)
    )) as typeof window.setTimeout
  })
}

test.describe('static page routes without JavaScript', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 320, height: 800 } })

  for (const { path, pageKey, locale, notice, evidenceHref } of routes) {
    test(`${locale} ${pageKey} ${path} serves readable page content and navigation`, async ({ page }) => {
      const response = await page.goto(path)
      expect(response?.status()).toBe(200)

      const main = page.locator('main#main')
      await expect(main).toBeVisible()
      await expect(main).toHaveAttribute('tabindex', '-1')
      await expect(main.locator('h1')).toHaveCount(1)
      await expect(main.locator('h1')).not.toBeEmpty()
      if (pageKey === 'home') {
        await expect(page.locator('.home-hero-typewriter')).toBeVisible()
        await expect(page.locator('.home-hero-typewriter-line-greeting')).not.toBeEmpty()
        await expect(page.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').first())
          .toHaveCSS('visibility', 'visible')
      } else {
        const hero = main.locator('.hero-main')
        const heading = hero.getByRole('heading', { level: 1 })
        if (pageKey === 'others') {
          await expect(hero.locator(':scope > .hero-kicker + h1.hero-heading + .hero-copy')).not.toBeEmpty()
          await expect(heading).toHaveAccessibleName(locale === 'en' ? 'Others' : '其他')
          await expect(main.locator('#wooden-fish')).toBeVisible()
        } else {
          const kicker = await hero.locator('.hero-kicker').textContent()
          const lyric = await heading.textContent()
          await expect(hero.locator(':scope > .hero-kicker + h1.hero-lyric + .lyric-credit + .hero-copy')).not.toBeEmpty()
          await expect(heading).toHaveAccessibleName(`${kicker} · ${lyric}`)
        }
        await expect(heading).toHaveCSS('animation-name', 'none')
        await expect(heading).toHaveCSS('opacity', '1')
      }
      await expect(page.locator('.site-footer')).toBeVisible()
      await expect(page.locator('.nav-rail')).toBeVisible()
      await expect(page.locator('.nav-rail a')).toHaveCount(7)
      await expect(page.locator('.menu-trigger')).toBeHidden()
      await expect(page.locator('.theme-orbit')).toBeHidden()
      await expect(page.locator('.locale-switcher-desktop a')).toHaveCount(3)
      await expect(page.locator('head link[rel="stylesheet"][href*="/fonts-route-"]')).toHaveCount(1)
      await expect(page.locator('.site-footer a[href="mailto:yc@yance.me"]')).toHaveCount(1)
      await expect(page.locator('.site-footer a[href="https://github.com/yance7"]')).toHaveCount(1)
      if (evidenceHref) {
        await expect(main.locator(`a[href="${evidenceHref}"]`).first()).toHaveAttribute('href', evidenceHref)
      }
      await expect(page.locator('.noscript-notice')).toContainText(notice)

      const hasHorizontalOverflow = await page.evaluate(() =>
        document.documentElement.scrollWidth > document.documentElement.clientWidth
      )
      expect(hasHorizontalOverflow).toBe(false)
    })
  }

  for (const route of fallbackRoutes) {
    test(`${route.marker} ${route.path} serves readable fallback content without JavaScript`, async ({ page }) => {
      const response = await page.goto(route.path)
      expect(response?.status()).toBe(200)

      const fallback = page.locator(`main[data-noscript-fallback="${route.marker}"]`)
      await expect(fallback).toBeVisible()
      await expect(fallback).toHaveAttribute('tabindex', '-1')
      await expect(fallback.locator('h1')).toHaveText(route.heading)
      if (route.marker === 'concerts') {
        await expect(fallback.getByRole('heading', { level: 1 })).toHaveAccessibleName(`${route.kicker} · ${route.heading}`)
        await expect(fallback.locator('.noscript-fallback-kicker')).toHaveText(route.kicker)
        const credit = fallback.locator('.noscript-fallback-credit')
        await expect(credit).toContainText(route.credit.artist)
        await expect(credit).toContainText(route.credit.song)
        await expect(credit).toContainText(route.credit.release)
        await expect(fallback.locator(':scope > .noscript-fallback-kicker + h1 + .noscript-fallback-credit + p:not(.noscript-notice)')).not.toBeEmpty()
      }
      await expect(fallback.locator(`a[href="${route.homeHref}"]`).first()).toBeVisible()
      for (const href of route.localeLinks) {
        await expect(fallback.locator(`a[href="${href}"]`).first()).toBeVisible()
      }
      if (route.marker === 'concerts') {
        expect(await fallback.locator('.noscript-concert-list li').count()).toBeGreaterThanOrEqual(10)
        await expect(fallback.locator('.noscript-concert-list [id^="concert-"] img[src^="/assets/images/concerts/thumbs/"]').first()).toBeVisible()
        await expect(fallback.locator('a[href*="/assets/images/concerts/originals/"]')).toHaveCount(0)
      }
      const hasHorizontalOverflow = await page.evaluate(() =>
        document.documentElement.scrollWidth > document.documentElement.clientWidth
      )
      expect(hasHorizontalOverflow).toBe(false)
    })
  }

  for (const { prefix, key } of locales) {
    test(`${key} concert date fragments reach the static archive @concert-fallback`, async ({ page }) => {
      const id = 'concert-dengziqi-2024-08-25'
      const route = `${prefix}/concerts/#${id}`
      await page.goto(route)

      const target = page.locator(`[id="${id}"]`)
      await expect(target).toHaveCount(1)
      await expect(page.locator(`main[data-noscript-fallback="concerts"] #${id}`)).toBeInViewport()
      await expect(page).toHaveURL(route)
    })

    test(`${key} honors filters are disabled without JavaScript`, async ({ page }) => {
      const path = prefix ? `${prefix}/honors/` : '/honors/'
      await page.goto(path)
      const filters = page.locator('.honor-filter [data-honor-filter]')

      await expect(filters).toHaveCount(4)
      for (const filter of await filters.all()) await expect(filter).toBeDisabled()
    })
  }

  test('native methodology details can be opened without JavaScript', async ({ page }) => {
    await page.goto('/en/research/')
    const details = page.locator('.tl-method').first()
    expect(await details.evaluate((element) => element.tagName)).toBe('DETAILS')
    await expect(details).not.toHaveAttribute('open')
    await expect(details.locator('.method-disclosure')).toBeHidden()

    await details.locator('summary').click()
    await expect(details).toHaveAttribute('open', '')
    await expect(details.locator('.method-disclosure')).toBeVisible()
    const methodologyText = (await details.locator('.method-grid p').first().innerText()).trim()
    const accessibilityTree = await details.ariaSnapshot()
    expect(accessibilityTree).toContain(methodologyText)
  })

  for (const { prefix, key } of locales) {
    test(`${key} published papers remain reachable without JavaScript`, async ({ page }) => {
      await page.goto(`${prefix}/research/`)
      await expect(page.locator('.citation-source')).toHaveCount(0)
      await expect(page.locator('.tl-item pre')).toHaveCount(0)
      for (const [id, href] of [
        ['fishfreshnet-v1', 'https://ieeexplore.ieee.org/abstract/document/11605650'],
        ['corn-growth', 'https://www.bio-conferences.org/articles/bioconf/abs/2026/30/bioconf_icbb2026_02029/bioconf_icbb2026_02029.html']
      ]) {
        const paper = page.locator('#' + id)
        await expect(paper.locator('.copy-citation')).toBeDisabled()
        await expect(paper.locator('.tl-actions a[href="' + href + '"]')).toBeVisible()
        await expect(paper.locator('.citation-formats')).toBeHidden()
      }
    })
  }

  test('skip link reaches main content without JavaScript', async ({ page }, testInfo) => {
    await page.goto('/en/research/')
    const skipLink = page.locator('.skip-link')
    const main = page.locator('main#main')

    await expect(skipLink).toHaveAttribute('href', '#main')
    const webkitProject = testInfo.project.name.startsWith('webkit-')
    if (webkitProject) {
      await skipLink.focus()
    } else {
      await page.keyboard.press('Tab')
      await expect(skipLink).toBeFocused()
    }
    await page.keyboard.press('Enter')
    await expect(main).toBeFocused()
    if (!webkitProject) {
      await page.keyboard.press('Tab')
      await expect(main.locator('.tl-method summary').first()).toBeFocused()
      await page.keyboard.press('Tab')
      await expect(main.locator('a[href]').first()).toBeFocused()
    }
  })
})

test.describe('hydration of static page routes', () => {
  for (const { path, locale } of routes) {
    test(`${locale} ${path} hydrates without replacing server content`, async ({ page }) => {
      const runtimeErrors: string[] = []
      const browserMessages: string[] = []
      page.on('pageerror', (error) => runtimeErrors.push(error.message))
      page.on('console', (message) => {
        if (!['error', 'warning'].includes(message.type())) return
        browserMessages.push(`${message.type()}: ${message.text()}`)
        if (/hydration|mismatch|server-rendered/i.test(message.text())) runtimeErrors.push(message.text())
      })

      await page.goto(path)
      await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
      await expect(page.locator('html')).toHaveAttribute('data-vue-enhanced', 'true')
      const hydratedDom = await page.evaluate(() => {
        const app = document.querySelector('#app')
        return {
          appHtml: app?.innerHTML.slice(0, 1600) ?? '',
          mainCount: document.querySelectorAll('#app main#main').length,
          headingCount: document.querySelectorAll('#app main#main h1').length
        }
      })
      expect(runtimeErrors, `Hydration diagnostics: ${JSON.stringify({ hydratedDom, browserMessages })}`).toEqual([])
      await expect(page.locator('#app main#main')).toHaveCount(1)
      await expect(page.locator('main#main h1')).toHaveCount(1)
      await expect(page.locator('#app .site-footer')).toHaveCount(1)
    })
  }
})

test.describe('dark-mode first paint hydrates without mismatch', () => {
  for (const { path, locale } of routes) {
    test(`${locale} ${path} keeps the saved dark theme through hydration`, async ({ page }) => {
      const runtimeErrors: string[] = []
      const browserMessages: string[] = []
      page.on('pageerror', (error) => runtimeErrors.push(error.message))
      page.on('console', (message) => {
        if (!['error', 'warning'].includes(message.type())) return
        browserMessages.push(`${message.type()}: ${message.text()}`)
        if (/hydration|mismatch|server-rendered/i.test(message.text())) runtimeErrors.push(message.text())
      })
      await page.addInitScript(() => localStorage.setItem('yance-theme', 'dark'))

      await page.goto(path)
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
      const orbit = page.locator('.theme-orbit')
      await expect(orbit).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
      await expect(orbit).toHaveAttribute('aria-pressed', 'true')
      await expect(orbit).toHaveClass(/dark/)
      expect(runtimeErrors, `Dark hydration diagnostics: ${JSON.stringify(browserMessages)}`).toEqual([])
    })
  }

  test('system dark preference renders the dark theme before hydration', async ({ browser }) => {
    const context = await browser.newContext({ colorScheme: 'dark' })
    const page = await context.newPage()
    const runtimeErrors: string[] = []
    page.on('pageerror', (error) => runtimeErrors.push(error.message))
    page.on('console', (message) => {
      if (/hydration|mismatch|server-rendered/i.test(message.text())) runtimeErrors.push(message.text())
    })

    await page.goto('/academics/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('.theme-orbit')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('.theme-orbit')).toHaveAttribute('aria-pressed', 'true')
    expect(runtimeErrors).toEqual([])
    await context.close()
  })

  test('concerts startup shell takes over the saved dark theme without a flash', async ({ page }) => {
    const runtimeErrors: string[] = []
    page.on('pageerror', (error) => runtimeErrors.push(error.message))
    page.on('console', (message) => {
      if (/hydration|mismatch|server-rendered/i.test(message.text())) runtimeErrors.push(message.text())
    })
    await page.addInitScript(() => localStorage.setItem('yance-theme', 'dark'))

    await page.goto('/concerts/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('.theme-orbit')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await expect(page.locator('.theme-orbit')).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('#app main#main')).toHaveCount(1)
    expect(runtimeErrors).toEqual([])
  })
})

test('desktop static markup hides the theme control that requires JavaScript', async ({ browser }) => {
  const context = await browser.newContext({
    locale: 'zh-CN',
    javaScriptEnabled: false,
    viewport: { width: 1440, height: 1000 }
  })
  const page = await context.newPage()
  await page.goto('/')

  await expect(page.locator('.theme-orbit')).toBeHidden()
  await expect(page.locator('.nav-rail')).toBeVisible()
  await expect(page.locator('.home-hero-slideshow__image--current')).toBeVisible()
  await context.close()
})

test('mobile navigation keeps the main-content position when Vue hydrates', async ({ browser }, testInfo) => {
  test.skip(testInfo.project.name === 'firefox-desktop-smoke', 'Firefox does not support mobile context emulation')
  const viewport = { width: 390, height: 844 }
  const staticContext = await browser.newContext({ javaScriptEnabled: false, viewport, isMobile: true })
  const staticPage = await staticContext.newPage()
  await staticPage.goto('/research/')
  await expect(staticPage.locator('.nav-rail')).toBeVisible()
  const staticMainTop = await staticPage.locator('main#main').evaluate((element) => element.getBoundingClientRect().top)
  await staticContext.close()

  const hydratedContext = await browser.newContext({ viewport, isMobile: true })
  const hydratedPage = await hydratedContext.newPage()
  await hydratedPage.goto('/research/')
  await expect(hydratedPage.locator('body')).toHaveAttribute('data-hydrated', 'true')
  const hydratedMainTop = await hydratedPage.locator('main#main').evaluate((element) => element.getBoundingClientRect().top)
  await hydratedContext.close()

  expect(hydratedMainTop).toBe(staticMainTop)
})

test('static routes use one generated locale font stylesheet', async ({ page }) => {
  const fontStylesheetRequests: string[] = []
  page.on('request', (request) => {
    if (/\/assets\/vue\/fonts-(?:route-)?en-[^/]+\.css$/u.test(request.url())) {
      fontStylesheetRequests.push(request.url())
    }
  })

  await page.goto('/en/research/')
  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  const stylesheet = page.locator('head link[rel="stylesheet"][href*="/fonts-route-en-"]')
  await expect(stylesheet).toHaveCount(1)
  const stylesheetUrl = new URL((await stylesheet.getAttribute('href'))!, page.url()).href
  expect(fontStylesheetRequests).toEqual([stylesheetUrl])
})

for (const { prefix, key, fontName } of locales) {
  test(`${key} homepage route font stylesheet loads even when the entry script fails`, async ({ page }) => {
    const fontStylesheetRequests: string[] = []
    page.on('request', (request) => {
      if (request.url().includes(`/assets/vue/fonts-route-${fontName}-`)) {
        fontStylesheetRequests.push(request.url())
      }
    })
    await page.route('**/ssg-bootstrap.js', (route) => route.abort())

    await page.goto(`${prefix}/`)
    const stylesheet = page.locator(`head link[rel="stylesheet"][href*="fonts-route-${fontName}-"]`)
    await expect(stylesheet).toHaveCount(1)
    await expect(page.locator('body')).toHaveAttribute('data-rendered', 'ssg')
    await expect(page.locator('main#main')).toBeVisible()
    expect(fontStylesheetRequests).toHaveLength(1)
  })
}

test('pre-rendered content stays visible while the entry script is delayed', async ({ page }) => {
  let markEntryRequested!: () => void
  let releaseEntry!: () => void
  const entryRequested = new Promise<void>((resolve) => { markEntryRequested = resolve })
  const entryGate = new Promise<void>((resolve) => { releaseEntry = resolve })
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, async (route) => {
    markEntryRequested()
    await entryGate
    await route.continue()
  })

  try {
    await page.goto('/en/research/', { waitUntil: 'commit' })
    await entryRequested
    await expect(page.locator('main#main h1')).toBeVisible()
    await expect(page.locator('.site-footer')).toBeVisible()
    expect(await page.locator('body').getAttribute('data-hydrated')).toBeNull()
  } finally {
    releaseEntry()
  }

  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
})

test('pre-rendered home sections stay visible while the home page chunk is delayed', async ({ page }) => {
  let markPageChunkRequested!: () => void
  let releasePageChunk!: () => void
  const pageChunkRequested = new Promise<void>((resolve) => { markPageChunkRequested = resolve })
  const pageChunkGate = new Promise<void>((resolve) => { releasePageChunk = resolve })
  await page.route(/\/assets\/vue\/HomePage-[^/]+\.js$/u, async (route) => {
    markPageChunkRequested()
    await pageChunkGate
    await route.continue()
  })

  try {
    await page.goto('/', { waitUntil: 'commit' })
    await pageChunkRequested
    await expect(page.locator('.home-hero-typewriter')).toBeVisible()
    await expect(page.locator('#selected-work')).toBeVisible()
    expect(await page.locator('body').getAttribute('data-hydrated')).toBeNull()
  } finally {
    releasePageChunk()
  }

  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('#selected-work')).toBeVisible()
})

test('a delayed homepage entry leaves the complete fallback visible without replay', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  let markEntryRequested!: () => void
  let releaseEntry!: () => void
  const entryRequested = new Promise<void>((resolve) => { markEntryRequested = resolve })
  const entryGate = new Promise<void>((resolve) => { releaseEntry = resolve })
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, async (route) => {
    markEntryRequested()
    await entryGate
    await route.continue()
  })

  const greeting = page.locator('.home-hero-typewriter')
  let greetingCount: number | undefined
  let statementCount: number | undefined
  try {
    await page.goto('/en/', { waitUntil: 'commit' })
    await entryRequested
    greetingCount = await greeting.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').count()
    statementCount = await greeting.locator('.home-hero-typewriter-line-statement .home-hero-typewriter-glyph').count()
    // Once the startup window expires, the pre-rendered copy stays complete.
    await expect(page.locator('main#main h1')).toContainText('Hi, I’m Yance')
    await expect(greeting).toBeVisible()
    await expect(greeting).toHaveAttribute('data-final-state', 'true')
    await expect(greeting).toHaveAttribute('data-greeting-revealed', String(greetingCount))
    await expect(greeting).toHaveAttribute('data-statement-revealed', String(statementCount))
    await expect(greeting.locator('.home-hero-typewriter-glyph').first()).toHaveCSS('visibility', 'visible')
    await expect(greeting.locator('.home-hero-typewriter-line-statement .home-hero-typewriter-glyph').first())
      .toHaveCSS('visibility', 'visible')
  } finally {
    releaseEntry()
  }

  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(greeting).toHaveAttribute('data-final-state', 'true', { timeout: 6000 })
  expect(greetingCount).toBeGreaterThan(1)
  expect(statementCount).toBeGreaterThan(1)
  // Hydration must not reset the readable copy into a replay.
  await expect(greeting).toHaveAttribute('data-greeting-revealed', String(greetingCount))
  await expect(greeting).toHaveAttribute('data-statement-revealed', String(statementCount))
  await expect(greeting).toContainText('Hi, I’m Yance')
  await expect(greeting).toContainText('Welcome to my world')
})

test('reduced motion reveals the finished greeting before hydration', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' })
  const page = await context.newPage()
  // Block the entry bundle entirely so only CSS applies.
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, (route) => route.abort())

  await page.goto('/en/')
  await expect(page.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').first())
    .toHaveCSS('visibility', 'visible')
  await expect(page.locator('.home-hero-cursor')).toHaveCount(0)
  await expect(page.locator('main#main h1')).toContainText('Hi, I’m Yance')
  await context.close()
})

test('reduced motion settles the hydrated greeting immediately', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/en/')
  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')

  const greeting = page.locator('.home-hero-typewriter')
  await expect(greeting).toHaveAttribute('data-final-state', 'true')
  const greetingCount = await greeting.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').count()
  await expect(greeting).toHaveAttribute('data-greeting-revealed', String(greetingCount))
  await expect(page.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').first())
    .toHaveCSS('visibility', 'visible')
  await expect(page.locator('main#main h1')).toContainText('Hi, I’m Yance')
})

for (const { prefix, key, greeting: greetingText } of [
  { prefix: '', key: 'zh-CN', greeting: '你好，我是 Yance' },
  { prefix: '/zh-hk', key: 'zh-HK', greeting: '你好，我是 Yance' },
  { prefix: '/en', key: 'en', greeting: 'Hi, I’m Yance' }
]) {
  test(`${key} home renders the full copy and settles without losing it`, async ({ page }) => {
    await page.goto(prefix ? `${prefix}/` : '/')

    const greeting = page.locator('.home-hero-typewriter')
    await expect(greeting.locator('.home-hero-typewriter-line-greeting')).toContainText(greetingText)
    await expect(greeting).toHaveAttribute('data-final-state', 'true', { timeout: 6000 })
    const greetingCount = await greeting.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').count()
    await expect(greeting).toHaveAttribute('data-greeting-revealed', String(greetingCount))
    await expect(greeting.locator('.home-hero-typewriter-glyph').first()).toHaveCSS('visibility', 'visible')
    await expect(page.locator('html')).not.toHaveAttribute('data-home-typewriter-pending', /./)
    await expect(page.locator('main#main h1')).toContainText(greetingText)
  })
}

test('entry-script failure reveals the full home greeting instead of a blank hero', async ({ page }) => {
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, (route) => route.abort())
  await page.goto('/en/')

  await expect(page.locator('main#main h1')).toContainText('Hi, I’m Yance')
  const glyph = page.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').first()
  await expect(glyph).toHaveCSS('visibility', 'visible', { timeout: 5000 })
  await expect(page.locator('.home-hero-typewriter')).toContainText('Hi, I’m Yance')
})

test('pre-rendered greeting stays visible while its font request is pending through hydration', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await deferGreetingFontFallback(page)

  let markEntryRequested!: () => void
  let releaseEntry!: () => void
  let markGreetingFontRequested!: () => void
  let releaseGreetingFont!: () => void
  const entryRequested = new Promise<void>((resolve) => { markEntryRequested = resolve })
  const entryGate = new Promise<void>((resolve) => { releaseEntry = resolve })
  const greetingFontRequested = new Promise<void>((resolve) => { markGreetingFontRequested = resolve })
  const greetingFontGate = new Promise<void>((resolve) => { releaseGreetingFont = resolve })
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, async (route) => {
    markEntryRequested()
    await entryGate
    await route.continue()
  })
  await page.route('**/hero-greeting-wenkai-tc-regular-*.woff2', async (route) => {
    markGreetingFontRequested()
    await greetingFontGate
    await route.continue()
  })

  const greeting = page.locator('.home-hero-typewriter')
  try {
    await page.goto('/en/', { waitUntil: 'commit' })
    await entryRequested
    await expect(greeting).toHaveAttribute('data-font-state', 'loading')
    await expect(greeting).toHaveCSS('visibility', 'visible')

    releaseEntry()
    await greetingFontRequested
    await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
    await expect(greeting).toHaveAttribute('data-font-state', 'loading')
    const hydratedGreeting = await greeting.evaluate((element) => ({
      enhanced: document.documentElement.dataset.vueEnhanced,
      visibility: getComputedStyle(element).visibility,
      fontState: (element as HTMLElement).dataset.fontState,
      matchingEnhancedState: document.documentElement.matches('html[data-vue-enhanced="true"]')
    }))
    expect(hydratedGreeting).toEqual({
      enhanced: 'true',
      visibility: 'visible',
      fontState: 'loading',
      matchingEnhancedState: true
    })
  } finally {
    releaseEntry()
    releaseGreetingFont()
  }
})

for (const route of ['/', '/zh-hk/']) {
  test(`Chinese ${route} keeps the hero geometry stable while the greeting font loads`, async ({ page }) => {
    let markGreetingFontRequested!: () => void
    let releaseGreetingFont!: () => void
    const greetingFontRequested = new Promise<void>((resolve) => { markGreetingFontRequested = resolve })
    const greetingFontGate = new Promise<void>((resolve) => { releaseGreetingFont = resolve })
    const widths = [320, 390, 427, 428]
    await deferGreetingFontFallback(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.route('**/hero-greeting-wenkai-tc-regular-*.woff2', async (route) => {
      markGreetingFontRequested()
      await greetingFontGate
      await route.continue()
    })

    const greeting = page.locator('.home-hero-typewriter')
    const measureWidths = async () => {
      const result = []
      for (const width of widths) {
        await page.setViewportSize({ width, height: 844 })
        result.push(await page.evaluate(() => {
          const greeting = document.querySelector('.home-hero-typewriter-line-greeting')!.getBoundingClientRect()
          const statement = document.querySelector('.home-hero-typewriter-line-statement')!.getBoundingClientRect()
          return {
            width: window.innerWidth,
            greetingHeight: greeting.height,
            statementOffset: statement.top - greeting.top
          }
        }))
      }
      return result
    }

    try {
      await page.goto(route, { waitUntil: 'domcontentloaded' })
      await greetingFontRequested
      await expect(greeting).toHaveAttribute('data-font-state', 'loading')
      const beforeFont = await measureWidths()

      releaseGreetingFont()
      await expect(greeting).toHaveAttribute('data-font-state', 'ready')
      const afterFont = await measureWidths()

      expect(afterFont.map((measurement) => measurement.width)).toEqual(widths)
      afterFont.forEach((measurement, index) => {
        const initial = beforeFont[index]
        if (!initial) throw new Error(`Missing pre-font geometry at viewport index ${index}`)
        expect(Math.abs(measurement.greetingHeight - initial.greetingHeight)).toBeLessThanOrEqual(1)
        expect(Math.abs(measurement.statementOffset - initial.statementOffset)).toBeLessThanOrEqual(1)
      })
    } finally {
      releaseGreetingFont()
    }
  })
}

test('incoming home hashes preserve the static particle tree through hydration', async ({ page }) => {
  const hydrationDiagnostics: string[] = []
  page.on('console', (message) => {
    if (!['error', 'warning'].includes(message.type())) return
    if (/hydration|mismatch|server-rendered/i.test(message.text())) hydrationDiagnostics.push(message.text())
  })
  page.on('pageerror', (error) => {
    if (/hydration|mismatch|server-rendered/i.test(error.message)) hydrationDiagnostics.push(error.message)
  })

  let markEntryRequested!: () => void
  let releaseEntry!: () => void
  const entryRequested = new Promise<void>((resolve) => { markEntryRequested = resolve })
  const entryGate = new Promise<void>((resolve) => { releaseEntry = resolve })
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, async (route) => {
    markEntryRequested()
    await entryGate
    await route.continue()
  })

  try {
    await page.goto('/en/#selected-work', { waitUntil: 'commit' })
    await entryRequested
    const prerenderedParticles = await page.locator('.home-hero-particles').evaluate((element) => ({
      renderMode: (element as HTMLElement).dataset.renderMode,
      canvasCount: element.querySelectorAll('canvas').length
    }))
    expect(prerenderedParticles).toEqual({ renderMode: 'static', canvasCount: 0 })

    releaseEntry()
    await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
    await expect(page).toHaveURL('/en/#selected-work')
    expect(hydrationDiagnostics).toEqual([])
  } finally {
    releaseEntry()
  }
})

const entryFailureCases = [
  {
    locale: 'zh-CN',
    path: '/research/',
    notice: '动态交互暂未加载；本页内容和链接仍可使用。刷新页面可再次尝试。'
  },
  {
    locale: 'zh-HK',
    path: '/zh-hk/research/',
    notice: '動態互動暫未載入；本頁內容和連結仍可使用。重新整理頁面可再試一次。'
  },
  {
    locale: 'en',
    path: '/en/research/',
    notice: 'Interactive features could not load; the page content and links remain available. Refresh to try again.'
  }
]

for (const { locale, path, notice } of entryFailureCases) {
  test(`pre-rendered ${locale} content remains available when the entry script fails`, async ({ page }) => {
    await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, (route) => route.abort('failed'))
    const response = await page.goto(path)

    expect(response?.status()).toBe(200)
    await expect(page.locator('main#main h1')).toBeVisible()
    await expect(page.locator('.site-footer')).toBeVisible()
    await expect(page.locator('.site-footer a[href="mailto:yc@yance.me"]')).toHaveCount(1)
    await expect(page.locator('.enhancement-notice')).toBeVisible()
    await expect(page.locator('.enhancement-notice')).toContainText(notice)
    expect(await page.locator('body').getAttribute('data-hydrated')).toBeNull()
  })
}

test('pre-rendered entry-script failure preserves and follows an incoming section link', async ({ page }) => {
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, (route) => route.abort('failed'))
  await page.goto('/en/works/#project-trusted-garden')

  await expect(page.locator('main#main h1')).toBeVisible()
  await expect(page).toHaveURL(/\/en\/works\/#project-trusted-garden$/u)
  await expect(page.locator('#project-trusted-garden')).toBeInViewport()
})

test('pre-rendered content remains available when its page chunk fails', async ({ page }) => {
  await page.route(/\/assets\/vue\/WorksPage-[^/]+\.js$/u, (route) => route.abort('failed'))
  const response = await page.goto('/en/works/')

  expect(response?.status()).toBe(200)
  await expect(page.locator('main#main h1')).toBeVisible()
  await expect(page.locator('main#main .showcase-list')).toBeVisible()
  await expect(page.locator('.enhancement-notice')).toBeVisible()
  await expect(page.locator('.site-footer')).toBeVisible()
  expect(await page.locator('body').getAttribute('data-hydrated')).toBeNull()
})

for (const { path, values } of [
  { path: '/en/academics/', values: ['4.0', '1560', '108', '8.0'] },
  { path: '/en/honors/', values: ['13', '5', '4', '2'] }
]) {
  test(`${path} metrics retain their final accessible values when the entry script fails`, async ({ page }) => {
    await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, route => route.abort('failed'))
    await page.goto(path)

    await expect(page.locator('.enhancement-notice')).toBeVisible()
    const metrics = page.getByRole('main').locator('.metric-card')
    await expect(metrics.locator('b[aria-hidden="true"]')).toHaveText(values)
    await expect(metrics.locator('.sr-only')).toHaveText(values)
  })
}

test('academic SSR metrics keep their final values while the page chunk is delayed and after hydration', async ({ page }) => {
  const finalValues = ['4.0', '1560', '108', '8.0']
  await page.addInitScript(() => {
    const state = window as Window & { __metricValueSnapshots?: string[][] }
    state.__metricValueSnapshots = []
    new MutationObserver(() => {
      const values = [...document.querySelectorAll('.metric-card b')].map(element => element.textContent ?? '')
      if (values.length) state.__metricValueSnapshots?.push(values)
    }).observe(document, { subtree: true, childList: true, characterData: true })
  })

  let markPageChunkRequested!: () => void
  let releasePageChunk!: () => void
  const pageChunkRequested = new Promise<void>((resolve) => { markPageChunkRequested = resolve })
  const pageChunkGate = new Promise<void>((resolve) => { releasePageChunk = resolve })
  await page.route(/\/assets\/vue\/AcademicsPage-[^/]+\.js$/u, async (route) => {
    markPageChunkRequested()
    await pageChunkGate
    await route.continue()
  })

  try {
    await page.goto('/en/academics/', { waitUntil: 'commit' })
    await pageChunkRequested
    await expect(page.locator('.metric-card b')).toHaveText(finalValues)
    await page.locator('.metric-strip').scrollIntoViewIfNeeded()
    await expect(page.locator('.metric-strip')).toBeInViewport()
  } finally {
    releasePageChunk()
  }

  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('.metric-strip')).toHaveAttribute('data-metrics-ready', 'true')
  await expect(page.locator('.metric-card b')).toHaveText(finalValues)
  const snapshots = await page.evaluate(() => (window as Window & { __metricValueSnapshots?: string[][] }).__metricValueSnapshots ?? [])
  expect(snapshots.length).toBeGreaterThan(0)
  expect(snapshots.every(values => values.every((value, index) => value === finalValues[index]))).toBe(true)
})

test('a delayed Works chunk preserves the URL and localized links retain its query and fragment', async ({ page }, testInfo) => {
  const destination = '/en/works/?source=a#project-trusted-garden'
  const localeSwitcher = testInfo.project.use.isMobile ? '.locale-switcher-mobile' : '.locale-switcher-desktop'
  const showLocaleLinks = async () => {
    if (!testInfo.project.use.isMobile) return
    const details = page.locator(localeSwitcher)
    if (!await details.evaluate(element => (element as HTMLDetailsElement).open)) {
      await details.locator('summary').click()
    }
  }

  let markPageChunkRequested!: () => void
  let releasePageChunk!: () => void
  const pageChunkRequested = new Promise<void>((resolve) => { markPageChunkRequested = resolve })
  const pageChunkGate = new Promise<void>((resolve) => { releasePageChunk = resolve })
  await page.route(/\/assets\/vue\/WorksPage-[^/]+\.js$/u, async (route) => {
    markPageChunkRequested()
    await pageChunkGate
    await route.continue()
  })

  let localeClick: Promise<void> | undefined
  try {
    await page.goto(destination, { waitUntil: 'commit' })
    await pageChunkRequested
    await expect(page).toHaveURL(/\/en\/works\/\?source=a#project-trusted-garden$/u)
    await showLocaleLinks()
    const simplifiedChinese = page.locator(`${localeSwitcher} a[hreflang="zh-CN"]`)
    await expect(simplifiedChinese).toBeVisible()
    await expect(simplifiedChinese).toHaveAttribute('href', '/works/?source=a#project-trusted-garden')
    await expect(page.locator('#project-trusted-garden')).toBeVisible()
    const localizedNavigation = page.waitForURL((url) => (
      url.pathname === '/works/'
      && url.search === '?source=a'
      && url.hash === '#project-trusted-garden'
    ), { waitUntil: 'commit' })
    localeClick = simplifiedChinese.click()
    await localizedNavigation
    await expect(page.locator('main#main h1')).toBeVisible()
    expect(await page.locator('body').getAttribute('data-hydrated')).toBeNull()
  } finally {
    releasePageChunk()
  }

  await localeClick
  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  const simplifiedChinese = page.locator(`${localeSwitcher} a[hreflang="zh-CN"]`)
  await expect(simplifiedChinese).toHaveAttribute('href', '/works/?source=a#project-trusted-garden')
  await expect(page.locator('#project-trusted-garden')).toBeInViewport()
})

test('pre-rendered locale links preserve an incoming hash before Vue hydration', async ({ page }, testInfo) => {
  const localeSwitcher = testInfo.project.use.isMobile ? '.locale-switcher-mobile' : '.locale-switcher-desktop'
  let markEntryRequested!: () => void
  const entryRequested = new Promise<void>((resolve) => { markEntryRequested = resolve })
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, (route) => {
    markEntryRequested()
    return route.abort('failed')
  })

  await page.goto('/en/research/#sec-toolchain', { waitUntil: 'commit' })
  await entryRequested
  await expect(page.locator('body')).not.toHaveAttribute('data-hydrated', 'true')

  if (testInfo.project.use.isMobile) {
    await page.locator(localeSwitcher).locator('summary').click()
  }
  const simplifiedChinese = page.locator(`${localeSwitcher} a[hreflang="zh-CN"]`)
  await expect(simplifiedChinese).toHaveAttribute('href', '/research/#sec-toolchain')
  const localizedNavigation = page.waitForURL((url) => (
    url.pathname === '/research/' && url.hash === '#sec-toolchain'
  ), { waitUntil: 'commit' })
  await simplifiedChinese.click()
  await localizedNavigation
  await expect(page.locator('main#main h1')).toBeVisible()
  await expect(page).toHaveURL(/\/research\/#sec-toolchain$/u)
  await expect(page.locator('body')).not.toHaveAttribute('data-hydrated', 'true')
})

test('pre-rendered page-chunk failure preserves and follows an incoming section link', async ({ page }) => {
  await page.route(/\/assets\/vue\/WorksPage-[^/]+\.js$/u, (route) => route.abort('failed'))
  await page.goto('/en/works/?source=a#project-trusted-garden')

  await expect(page.locator('.enhancement-notice')).toBeVisible()
  await expect(page).toHaveURL(/\/en\/works\/\?source=a#project-trusted-garden$/u)
  await expect(page.locator('#project-trusted-garden')).toBeInViewport()
  await expect(page.locator('.locale-switcher-desktop a[hreflang="zh-CN"]'))
    .toHaveAttribute('href', '/works/?source=a#project-trusted-garden')
})

test('WebKit retries a transient page-chunk failure after reloading the same tab', async ({ page }, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('webkit-'), 'WebKit modulepreload cache regression')
  const chunk = /\/assets\/vue\/WorksPage-[^/]+\.js$/u
  let failChunk = true
  await page.route(chunk, (route) => failChunk ? route.abort('failed') : route.continue())

  await page.goto('/en/works/')
  await expect(page.locator('.enhancement-notice')).toBeVisible()

  failChunk = false
  await page.reload()
  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('.page-works')).toBeVisible()
})

test('pre-rendered content hydrates with a failed locale font stylesheet', async ({ page }) => {
  const hydrationWarnings: string[] = []
  page.on('console', (message) => {
    if (/hydration|mismatch|server-rendered/i.test(message.text())) hydrationWarnings.push(message.text())
  })
  await page.route(/\/assets\/vue\/fonts-route-en-[^/]+\.css$/u, (route) => route.abort('failed'))
  await page.goto('/en/research/')

  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/u)
  await expect(page.locator('main#main h1')).toBeVisible()
  expect(hydrationWarnings).toEqual([])
})

test('pre-rendered pages hydrate when local storage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() { throw new DOMException('Storage is unavailable', 'SecurityError') }
    })
  })
  await page.goto('/en/research/')

  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('main#main h1')).toBeVisible()
  await expect(page.locator('.site-footer')).toBeVisible()
})

test('pre-rendered home hydrates for users who prefer reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/en/')

  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  await expect(page.locator('main#main h1')).toBeVisible()
  expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true)
})

test('pre-rendered home hydrates without a forced-colors mismatch', async ({ page }, testInfo) => {
  const hydrationErrors: string[] = []
  const homeHeroImageRequests: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && /hydration|mismatch/i.test(message.text())) {
      hydrationErrors.push(message.text())
    }
  })
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.includes('/assets/images/home-hero/')) {
      homeHeroImageRequests.push(request.url())
    }
  })
  await page.emulateMedia({ forcedColors: 'active' })
  await page.goto('/')

  await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
  expect(hydrationErrors).toEqual([])
  await expect(page.locator('.home-hero-slideshow__image')).toHaveCount(0)
  await expect(page.locator('.home-hero-particles-word')).toBeVisible()
  // WebKit's forced-colors emulation still downloads picture fallback sources.
  if (!testInfo.project.name.startsWith('webkit')) expect(homeHeroImageRequests).toEqual([])
})

for (const { path, locale } of [
  { path: '/', locale: 'zh-CN' },
  { path: '/zh-hk/', locale: 'zh-HK' },
  { path: '/en/', locale: 'en' }
]) {
  test(`${locale} pre-rendered home resolves locale fonts`, async ({ page }) => {
    await page.goto(path)

    await expect(page.locator('body')).toHaveAttribute('data-hydrated', 'true')
    await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready', { timeout: 10000 })
  })
}
