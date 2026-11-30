import { expect, test } from '@playwright/test'
import { buildLocalizedPageHref, buildLocalizedLegacyHref, localeRegistry } from '../../src/i18n/locales'
import type { Locale } from '../../src/i18n/types'
import { uiMessages } from '../../src/i18n/messages'
import { getLocalizedSeo, SITE_ORIGIN } from '../../src/data/seo'
import { pageEntries, type PageKey } from '../../src/data/pageRegistry'

const locales = Object.keys(localeRegistry) as Locale[]
const sectionNames: Record<Locale, Record<PageKey, string>> = {
  'zh-CN': { home: '首页', academics: '学业', honors: '荣誉', research: '研究', works: '作品', concerts: '演唱会', others: '其他' },
  'zh-HK': { home: '首頁', academics: '學業', honors: '榮譽', research: '研究', works: '作品', concerts: '演唱會', others: '其他' },
  en: { home: 'Home', academics: 'Academics', honors: 'Honors', research: 'Research', works: 'Works', concerts: 'Concerts', others: 'Others' }
}

const expectedHomeImageAlt: Record<Locale, string> = {
  'zh-CN': 'Yance 个人档案首页卡片：研究者、构建者、音乐聆听者；在线，2026。',
  'zh-HK': 'Yance 個人檔案首頁卡片：研究者、建構者、音樂聆聽者；線上，2026。',
  en: 'Yance personal archive home card — researcher, builder, and music listener; online, 2026.'
}

function notFoundMetadata(locale: Locale) {
  const { ogLocale, pathPrefix } = localeRegistry[locale]
  const title = '404 · Yance'
  const description = uiMessages[locale].error404.copy
  const image = `${SITE_ORIGIN}/assets/images/social/og-home.png`
  const alt = expectedHomeImageAlt[locale]
  return [
    ['name', 'description', description],
    ['property', 'og:title', title],
    ['property', 'og:description', description],
    ['property', 'og:locale', ogLocale],
    ['property', 'og:url', `${SITE_ORIGIN}${pathPrefix}/404.html`],
    ['property', 'og:image', image],
    ['property', 'og:image:alt', alt],
    ['name', 'twitter:card', 'summary_large_image'],
    ['name', 'twitter:title', title],
    ['name', 'twitter:description', description],
    ['name', 'twitter:image', image],
    ['name', 'twitter:image:alt', alt]
  ] as const
}

for (const locale of locales) {
  for (const entry of pageEntries) {
    test(`${locale} ${entry.key} route renders complete localized SEO metadata`, async ({ page }) => {
      await page.addInitScript(() => {
        if (localStorage.getItem('yance-theme') === null) localStorage.setItem('yance-theme', 'light')
      })
      const seo = getLocalizedSeo(locale, entry.key)
      const href = buildLocalizedPageHref(entry.key, locale)
      const response = await page.goto(href)

      expect(response?.status()).toBe(200)
      await expect(page).toHaveURL(href)
      await expect(page).toHaveTitle(`${sectionNames[locale][entry.key]} · Yance`)
      await expect(page.locator('html')).toHaveAttribute('lang', seo.htmlLang)
      await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', seo.description)
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', seo.ogTitle)
      await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', seo.ogDescription)
      await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', seo.ogImage)
      await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', seo.ogImageAlt)
      await expect(page.locator('meta[property="og:site_name"]')).toHaveAttribute('content', 'Yance · 个人主页')
      await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', seo.twitterCard)
      await expect(page.locator('meta[name="twitter:title"]')).toHaveAttribute('content', seo.twitterTitle)
      await expect(page.locator('meta[name="twitter:description"]')).toHaveAttribute('content', seo.twitterDescription)
      await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute('content', seo.twitterImage)
      await expect(page.locator('meta[name="twitter:image:alt"]')).toHaveAttribute('content', seo.twitterImageAlt)
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', seo.canonical)
      await expect(page.locator('link[rel="alternate"]')).toHaveCount(4)
      await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1)

      const alternates = await page.locator('link[rel="alternate"]').evaluateAll((links) => (
        links.map((link) => ({
          hreflang: link.getAttribute('hreflang'),
          href: link.getAttribute('href')
        }))
      ))
      expect(alternates).toEqual(seo.alternates)
    })
  }

  test(`${locale} not-found page keeps noindex, title, and working navigation`, async ({ page }) => {
    const prefix = localeRegistry[locale].pathPrefix
    const homeHref = prefix ? `${prefix}/` : '/'
    await page.goto(`${prefix}/404.html`)

    await expect(page).toHaveTitle('404 · Yance')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    await expect(page.locator('html')).toHaveAttribute('lang', localeRegistry[locale].htmlLang)
    await expect(page.locator('nav a').first()).toHaveAttribute('href', homeHref)
  })

  test(`${locale} explicit not-found HTML includes localized share metadata`, async ({ request }) => {
    const definition = localeRegistry[locale]
    const path = `${definition.pathPrefix}/404.html`
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status()).toBe(200)
    const html = (await response.text()).split('</head>')[0]!
    expect(html).toContain(`<html lang="${definition.htmlLang}"`)
    expect(html).toContain('<title>404 · Yance</title>')
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).not.toContain('rel="canonical"')
    expect(html).not.toContain('hreflang=')
    for (const [attribute, key, value] of notFoundMetadata(locale)) {
      expect(html, key).toContain(`<meta ${attribute}="${key}" content="${value}">`)
    }
  })

  for (const entry of pageEntries) {
    if (entry.key === 'home') continue
    test(`${locale} ${entry.key} legacy page canonicalizes without indexing`, async ({ request }) => {
      const response = await request.get(buildLocalizedLegacyHref(entry.key, locale))
      const html = await response.text()
      const seo = getLocalizedSeo(locale, entry.key)

      expect(response.ok()).toBe(true)
      expect(html).toContain(`<title>${seo.title}</title>`)
      expect(html).toContain(`<link rel="canonical" href="${seo.canonical}">`)
      expect(html).toContain('name="robots" content="noindex,follow"')
    })
  }
}

test.describe('GitHub Pages 404 response', () => {
  test.skip(process.env.PLAYWRIGHT_USE_PREVIEW !== '1', 'Requires the built root 404 document')

  test.beforeEach(async ({ request, page }) => {
    const root404 = await request.get('/404.html', { maxRedirects: 0 })
    expect(root404.status()).toBe(200)
    // GitHub Pages uses the root document for misses below every locale prefix.
    await page.route(/\/does-not-exist\/$/, route => route.fulfill({ response: root404, status: 404 }))
  })

  for (const locale of locales) {
    test(`${locale} enhances the missing URL with localized content and metadata`, async ({ page }) => {
      const { htmlLang, pathPrefix } = localeRegistry[locale]
      const href = `${pathPrefix}/does-not-exist/`
      const response = await page.goto(href)
      expect(response?.status()).toBe(404)
      expect(response?.request().redirectedFrom()).toBeNull()

      await expect(page.locator('html')).toHaveAttribute('data-vue-enhanced', 'true')
      await expect(page).toHaveURL(href)
      await expect(page.locator('html')).toHaveAttribute('lang', htmlLang)
      await expect(page.locator('body')).toHaveAttribute('data-page', '404')
      await expect(page).toHaveTitle('404 · Yance')

      const error = uiMessages[locale].error404
      const main = page.getByRole('main')
      await expect(main.getByRole('heading', { level: 1, name: error.title })).toBeVisible()
      await expect(main.locator('.hero-copy')).toHaveText(error.copy)
      await expect(main.getByRole('link', { name: error.home, exact: true }))
        .toHaveAttribute('href', buildLocalizedPageHref('home', locale))

      await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
      await expect(page.locator('link[rel="canonical"], link[rel="alternate"]')).toHaveCount(0)
      for (const [attribute, key, value] of notFoundMetadata(locale)) {
        await expect(page.locator(`meta[${attribute}="${key}"]`)).toHaveAttribute('content', value)
      }
      await expect(page.locator('body')).toHaveAttribute('data-locale', locale)
    })
  }

  test.describe('with JavaScript disabled', () => {
    test.use({ javaScriptEnabled: false })

    const homeLabels = { 'zh-CN': '首页 · 简体中文', 'zh-HK': '首頁 · 繁體中文', en: 'Home · English' }
    for (const locale of locales) {
      test(`${locale} missing URL offers all three home destinations`, async ({ page }) => {
        const href = `${localeRegistry[locale].pathPrefix}/does-not-exist/`
        const response = await page.goto(href)
        expect(response?.status()).toBe(404)
        expect(response?.request().redirectedFrom()).toBeNull()

        await expect(page).toHaveURL(href)
        await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN')
        await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
        await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', 'zh_CN')
        const main = page.getByRole('main')
        await expect(main.getByRole('heading', { level: 1, name: uiMessages['zh-CN'].error404.title })).toBeVisible()
        for (const target of locales) {
          const { htmlLang } = localeRegistry[target]
          const link = main.getByRole('link', { name: homeLabels[target], exact: true })
          await expect(link).toBeVisible()
          await expect(link).toHaveAttribute('href', buildLocalizedPageHref('home', target))
          await expect(link).toHaveAttribute('lang', htmlLang)
          await expect(link).toHaveAttribute('hreflang', htmlLang)
          await expect(link).not.toHaveAttribute('aria-current', 'page')
        }
        await main.getByRole('link', { name: homeLabels[locale], exact: true }).click()
        await expect(page).toHaveURL(buildLocalizedPageHref('home', locale))
      })
    }
  })
})

for (const locale of locales) {
  test(`${locale} home share image alt describes the card, not the decorative title`, async ({ page }) => {
    await page.goto(buildLocalizedPageHref('home', locale))
    const alt = expectedHomeImageAlt[locale]
    await expect(page.locator('meta[property="og:image:alt"]')).toHaveAttribute('content', alt)
    await expect(page.locator('meta[name="twitter:image:alt"]')).toHaveAttribute('content', alt)
    expect(alt).not.toContain('SONG NOTES')
  })
}

test('theme-color tracks the toggled and persisted runtime theme', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('yance-theme') === null) localStorage.setItem('yance-theme', 'light')
  })
  await page.goto('/en/concerts/')

  const themeColor = page.locator('meta[name="theme-color"]')
  await expect(themeColor).toHaveCount(1)
  await expect(themeColor).toHaveAttribute('content', '#F7F8F6')

  await page.locator('.theme-orbit').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(themeColor).toHaveAttribute('content', '#0A1014')

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(themeColor).toHaveAttribute('content', '#0A1014')
})
