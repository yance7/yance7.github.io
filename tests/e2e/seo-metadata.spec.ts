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
    const title = '404 · Yance'
    const description = uiMessages[locale].error404.copy
    const image = `${SITE_ORIGIN}/assets/images/social/og-home.png`
    const alt = expectedHomeImageAlt[locale]

    expect(html).toContain(`<html lang="${definition.htmlLang}"`)
    expect(html).toContain(`<title>${title}</title>`)
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).not.toContain('rel="canonical"')
    expect(html).not.toContain('hreflang=')
    for (const [attribute, key, value] of [
      ['name', 'description', description],
      ['property', 'og:title', title],
      ['property', 'og:description', description],
      ['property', 'og:locale', definition.ogLocale],
      ['property', 'og:url', SITE_ORIGIN + path],
      ['property', 'og:image', image],
      ['property', 'og:image:alt', alt],
      ['name', 'twitter:card', 'summary_large_image'],
      ['name', 'twitter:title', title],
      ['name', 'twitter:description', description],
      ['name', 'twitter:image', image],
      ['name', 'twitter:image:alt', alt]
    ]) {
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
