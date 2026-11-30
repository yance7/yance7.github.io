import { expect, test, type Page } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

async function openLocaleNav(page: Page) {
  const desktop = page.locator('.locale-switcher-desktop')
  if ((page.viewportSize()?.width ?? 1280) > 820) {
    await expect(desktop).toBeVisible()
    return desktop
  }

  const mobile = page.locator('.locale-switcher-mobile')
  await expect(mobile).toBeVisible()
  if (await mobile.getAttribute('open') === null) await mobile.locator('summary').click()
  return mobile.locator('nav')
}

test('Simplified Chinese chrome is single-language and exposes the current locale', async ({ page }) => {
  await page.goto('/')

  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
  await expect(page.locator('html')).toHaveAttribute('data-locale', 'zh-CN')
  await expect(page.locator('.nav-rail .nav-label')).toHaveText(['首页', '学业', '荣誉', '研究', '作品', '演唱会', '其他'])
  await expect(page.locator('.nav-en')).toHaveCount(0)
  await expect((await openLocaleNav(page)).locator('a[aria-current="page"]')).toHaveAttribute('hreflang', 'zh-CN')
  await expect(page.locator('.theme-orbit')).toHaveAttribute('aria-label', '切换到暗色主题: 亮色')
})

test('Hong Kong Traditional Chinese localizes the core chrome', async ({ page }) => {
  await page.goto('/zh-hk/')

  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-HK')
  await expect(page.locator('html')).toHaveAttribute('data-locale', 'zh-HK')
  await expect(page.locator('.nav-rail .nav-label')).toHaveText(['首頁', '學業', '榮譽', '研究', '作品', '演唱會', '其他'])
  await expect(page.locator('.nav-en')).toHaveCount(0)
  await expect((await openLocaleNav(page)).locator('a[aria-current="page"]')).toHaveAttribute('hreflang', 'zh-HK')
  await expect(page.locator('.home-worlds')).toContainText('小世界')
})

test('English chrome is localized without Chinese navigation fallbacks', async ({ page }) => {
  await page.goto('/en/')

  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('html')).toHaveAttribute('data-locale', 'en')
  await expect(page.locator('.nav-rail .nav-label')).toHaveText(['Home', 'Academics', 'Honors', 'Research', 'Works', 'Concerts', 'Others'])
  await expect(page.locator('.nav-en')).toHaveCount(0)
  await expect(page.locator('.nav-rail')).not.toContainText('首页')
  await expect((await openLocaleNav(page)).locator('a[aria-current="page"]')).toHaveAttribute('hreflang', 'en')
  await expect(page.locator('.theme-orbit')).toHaveAttribute('aria-label', 'Switch to dark theme: Light')
})

test('language switching preserves the current page and section hash', async ({ page }) => {
  await page.goto('/research/#sec-toolchain')
  await (await openLocaleNav(page)).locator('a[hreflang="en"]').click()
  await expect(page).toHaveURL(/\/en\/research\/#sec-toolchain$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('.scroll-progress')).toHaveRole('progressbar')
  await expect(page.locator('.scroll-progress')).toHaveAttribute('aria-label', 'Reading progress')

  await (await openLocaleNav(page)).locator('a[hreflang="zh-HK"]').click()
  await expect(page).toHaveURL(/\/zh-hk\/research\/#sec-toolchain$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-HK')

  await (await openLocaleNav(page)).locator('a[hreflang="zh-CN"]').click()
  await expect(page).toHaveURL(/\/research\/#sec-toolchain$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
})

test('theme preference survives a full locale navigation', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('yance-theme', 'dark'))
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await (await openLocaleNav(page)).locator('a[hreflang="en"]').click()
  await expect(page).toHaveURL(/\/en\/$/)
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
})

test('desktop locale orbit exposes three real language anchors and one active segment', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/en/research/?tab=tools#sec-toolchain')
  const control = page.locator('.locale-switcher-desktop')

  await expect(control).toBeVisible()
  await expect(control.locator('a')).toHaveCount(3)
  await expect(control).toHaveAttribute('data-current-locale', 'en')
  await expect(control.locator('a[aria-current="page"]')).toHaveAttribute('hreflang', 'en')
  await expect(control.locator('a[hreflang="zh-CN"]')).toHaveAttribute('href', '/research/?tab=tools#sec-toolchain')
  await expect(control.locator('a[hreflang="zh-HK"]')).toHaveAttribute('href', '/zh-hk/research/?tab=tools#sec-toolchain')
})

test('the locale links follow a new fragment within the same document', async ({ page }) => {
  await page.goto('/en/research/?tab=tools')
  await waitForHydration(page)
  const locale = await openLocaleNav(page)
  const target = locale.locator('a[hreflang="zh-HK"]')

  await page.evaluate(() => { window.location.hash = '#sec-toolchain' })
  await expect(target).toHaveAttribute('href', '/zh-hk/research/?tab=tools#sec-toolchain')
  await target.click()
  await expect(page).toHaveURL(/\/zh-hk\/research\/\?tab=tools#sec-toolchain$/u)
  await expect(page.locator('.locale-switcher-desktop')).toHaveAttribute('data-current-locale', 'zh-HK')
})

test.describe('static desktop language navigation', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, isMobile: false })

  test('the target locale is selected in the static document', async ({ page }) => {
    await page.goto('/en/research/')
    const locale = await openLocaleNav(page)
    await expect(locale.locator('a[aria-current="page"]')).toHaveAttribute('hreflang', 'en')

    await locale.getByRole('link', { name: /Switch to Traditional Chinese/u }).click()
    await expect(page).toHaveURL(/\/zh-hk\/research\/$/u)
    await expect(page.locator('html')).toHaveAttribute('lang', 'zh-HK')
    await expect(locale.locator('a[aria-current="page"]')).toHaveAttribute('hreflang', 'zh-HK')
    await expect(page.locator('body')).not.toHaveAttribute('data-hydrated', 'true')
  })
})

test.describe('desktop language touch targets', () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, hasTouch: true, isMobile: false })

  for (const { lang, position } of [
    { lang: 'zh-CN', position: { x: 43, y: 1 } },
    { lang: 'zh-HK', position: { x: 1, y: 43 } },
    { lang: 'en', position: { x: 1, y: 1 } }
  ]) {
    test(`tapping the shared edge opens only the ${lang} language`, async ({ page }) => {
      await page.goto(lang === 'en' ? '/research/' : '/en/research/')
      await waitForHydration(page)
      const locale = await openLocaleNav(page)
      const target = locale.locator(`a[hreflang="${lang}"]`)
      const href = await target.getAttribute('href')
      expect(href).toBeTruthy()
      await target.tap({ position })
      await expect(page).toHaveURL(new URL(href!, page.url()).href)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(locale.locator('a[aria-current="page"]')).toHaveAttribute('hreflang', lang)
    })
  }
})

test('locale intent registers one same-origin prefetch without intercepting the anchor', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/en/research/')
  await waitForHydration(page)
  const target = page.locator('.locale-switcher-desktop a[hreflang="zh-HK"]')
  const documentPrefetchCount = () => page.locator('link[rel="prefetch"]').evaluateAll((links) => links
    .filter((link) => {
      const url = new URL((link as HTMLLinkElement).href)
      return url.origin === window.location.origin && url.pathname === '/zh-hk/research/'
    }).length)

  await target.hover()
  await expect.poll(documentPrefetchCount).toBe(1)
  await target.focus()
  await expect.poll(documentPrefetchCount).toBe(1)
  await page.locator('.locale-switcher-desktop a[hreflang="en"]').focus()
  await expect.poll(documentPrefetchCount).toBe(1)
})

test('mobile locale pill keeps three real links inside narrow viewports', async ({ page }) => {
  for (const width of [320, 390, 640]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/en/research/?tab=tools#sec-toolchain')

    const mobile = page.locator('.locale-switcher-mobile')
    await expect(mobile).toBeVisible()
    const summary = mobile.locator('summary')
    const summaryBox = await summary.boundingBox()
    // Browser layout can expose the 44px CSS hit area as a fractional value just below 44.
    expect(Math.round(summaryBox?.width ?? 0), `${width}px locale summary width`).toBeGreaterThanOrEqual(44)
    expect(Math.round(summaryBox?.height ?? 0), `${width}px locale summary height`).toBeGreaterThanOrEqual(44)
    await expect(summary.locator('span')).toHaveCount(2)
    await expect(summary.locator('span')).toHaveText(['EN', '⌄'])

    if (await mobile.getAttribute('open') === null) await summary.click()
    await expect(mobile.locator('nav')).toBeVisible()
    await expect(mobile.locator('nav a')).toHaveCount(3)
    await expect(mobile.locator('nav a[aria-current="page"]')).toHaveAttribute('hreflang', 'en')

    const popoverRect = await mobile.locator('nav').evaluate((element) => {
      const { left, right } = element.getBoundingClientRect()
      return { left, right }
    })
    const geometry = await page.evaluate(() => ({
      bodyWidth: document.body.getBoundingClientRect().width,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: document.documentElement.clientWidth
    }))
    expect(popoverRect.left, `${width}px locale popover left edge`).toBeGreaterThanOrEqual(0)
    expect(popoverRect.right, `${width}px locale popover right edge`).toBeLessThanOrEqual(geometry.viewportWidth)
    expect(geometry.bodyWidth, `${width}px mobile body overflow`).toBeLessThanOrEqual(geometry.viewportWidth)
    expect(geometry.documentWidth, `${width}px mobile document overflow`).toBeLessThanOrEqual(geometry.viewportWidth)
  }
})

test('mobile locale controls keep hover-only styling off coarse pointers', async ({ page }) => {
  const coarsePointer = await page.evaluate(() => window.matchMedia('(hover: none), (pointer: coarse)').matches)
  test.skip(!coarsePointer, 'Hover-only styling is only observable on coarse-pointer projects')

  await page.goto('/en/research/')

  const mobile = page.locator('.locale-switcher-mobile')
  const summary = mobile.locator('summary')
  const summaryBefore = await summary.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      background: style.backgroundColor,
      border: style.borderColor,
      color: style.color
    }
  })

  await summary.hover()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await expect.poll(() => summary.evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      background: style.backgroundColor,
      border: style.borderColor,
      color: style.color
    }
  })).toEqual(summaryBefore)

  await mobile.evaluate((element) => element.setAttribute('open', ''))
  const alternateLocale = mobile.locator('nav a:not([aria-current="page"])').first()
  const alternateBefore = await alternateLocale.evaluate((element) => {
    const style = getComputedStyle(element)
    return { background: style.backgroundColor, color: style.color }
  })

  await alternateLocale.hover()
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await expect.poll(() => alternateLocale.evaluate((element) => {
    const style = getComputedStyle(element)
    return { background: style.backgroundColor, color: style.color }
  })).toEqual(alternateBefore)
})

test('localized not-found pages keep the locale and return to that home', async ({ page }) => {
  await page.goto('/en/does-not-exist')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await expect(page.locator('.page-404')).toContainText('This page wandered off')
  await expect(page.locator('.page-404 a[href="/en/"]')).toHaveCount(1)

  await page.goto('/zh-hk/does-not-exist')
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-HK')
  await expect(page.locator('.page-404')).toContainText('這一頁走失了')
  await expect(page.locator('.page-404 a[href="/zh-hk/"]')).toHaveCount(1)
})
