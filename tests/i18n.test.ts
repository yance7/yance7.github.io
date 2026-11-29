import { describe, expect, it } from 'vitest'
import {
  buildLocalizedPageHref,
  getLocalePrefix,
  localeRegistry,
  resolveLocaleFromPath,
  resolvePageFromPath,
  stripLocalePrefix,
  uiMessages
} from '../src/i18n'
import { getLocalizedConcerts, getLocalizedHonors, getLocalizedNavItems, getLocalizedPageMeta, getLocalizedProjects, getLocalizedResearch } from '../src/data/locales'
import { pageRegistry } from '../src/data/pageRegistry'
import { buildLocalizedCanonicalUrl, getLocalizedSeo, localizedSitemapEntries } from '../src/data/seo'

function nestedKeys(value: unknown, prefix = ''): string[] {
  if (!value || typeof value !== 'object') return prefix ? [prefix] : []
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    nestedKeys(child, prefix ? `${prefix}.${key}` : key)
  )
}

describe('locale path resolution', () => {
  it.each([
    ['/', 'zh-CN'],
    ['/research/', 'zh-CN'],
    ['/zh-hk/', 'zh-HK'],
    ['/zh-hk/research/', 'zh-HK'],
    ['/en/', 'en'],
    ['/en/research/', 'en'],
    ['/en/does-not-exist', 'en']
  ] as const)('resolves %s to %s', (pathname, expected) => {
    expect(resolveLocaleFromPath(pathname)).toBe(expected)
  })

  it('strips only an explicit locale prefix', () => {
    expect(stripLocalePrefix('/')).toBe('/')
    expect(stripLocalePrefix('/research/')).toBe('/research/')
    expect(stripLocalePrefix('/zh-hk/')).toBe('/')
    expect(stripLocalePrefix('/zh-hk/research/')).toBe('/research/')
    expect(stripLocalePrefix('/en/research/')).toBe('/research/')
  })
})

describe('canonical page path resolution', () => {
  it.each([
    ['/', 'home'],
    ['/academics/', 'academics'],
    ['/honors/', 'honors'],
    ['/research/', 'research'],
    ['/works/', 'works'],
    ['/concerts/', 'concerts'],
    ['/zh-hk/research/', 'research'],
    ['/en/concerts/', 'concerts']
  ] as const)('resolves %s to %s', (pathname, expected) => {
    expect(resolvePageFromPath(pathname)).toBe(expected)
  })
})
describe('localized page hrefs', () => {
  it('uses locale home paths without index.html', () => {
    expect(getLocalePrefix('zh-CN')).toBe('')
    expect(getLocalePrefix('zh-HK')).toBe('/zh-hk')
    expect(getLocalePrefix('en')).toBe('/en')
    expect(buildLocalizedPageHref('home', 'zh-CN')).toBe('/')
    expect(buildLocalizedPageHref('home', 'zh-HK')).toBe('/zh-hk/')
    expect(buildLocalizedPageHref('home', 'en')).toBe('/en/')
  })

  it('preserves the current page, search, and stable section hash', () => {
    expect(buildLocalizedPageHref('research', 'en', {
      search: '?from=nav',
      hash: '#sec-toolchain'
    })).toBe('/en/research/?from=nav#sec-toolchain')
    expect(buildLocalizedPageHref('honors', 'zh-HK', { hash: '#sec-honors-archive' }))
      .toBe('/zh-hk/honors/#sec-honors-archive')
  })
})

describe('typed UI dictionaries', () => {
  it('contain the same complete schema for every locale', () => {
    const expected = nestedKeys(uiMessages['zh-CN']).sort()
    expect(nestedKeys(uiMessages['zh-HK']).sort()).toEqual(expected)
    expect(nestedKeys(uiMessages.en).sort()).toEqual(expected)
    expect(Object.keys(localeRegistry)).toEqual(['zh-CN', 'zh-HK', 'en'])
  })
})

describe('stable registry and localized content contracts', () => {
  it('keeps route facts separate from localized navigation and section copy', () => {
    expect(pageRegistry.research).toMatchObject({
      routePath: '/research/',
      sectionIds: ['sec-research-timeline', 'sec-toolchain']
    })
    expect(pageRegistry.works.sectionIds).toEqual([
      'works-overview',
      'project-fresheye',
      'project-trusted-garden',
      'project-ap-microeconomics-notes'
    ])
    expect('nav' in pageRegistry.research).toBe(false)
    expect('sections' in pageRegistry.research).toBe(false)
  })

  it('keeps entity IDs identical in every locale', () => {
    type TestLocale = 'zh-CN' | 'zh-HK' | 'en'
    const ids = (locale: TestLocale) => ({
      research: getLocalizedResearch(locale).map((item) => item.id),
      projects: getLocalizedProjects(locale).map((item) => item.id),
      honors: getLocalizedHonors(locale).map((item) => item.id),
      concerts: getLocalizedConcerts(locale).map((item) => item.id)
    })
    expect(ids('zh-HK')).toEqual(ids('zh-CN'))
    expect(ids('en')).toEqual(ids('zh-CN'))
    const englishDeployment = getLocalizedResearch('en')
      .find((item) => item.id === 'fresheye')
      ?.proof?.find((proof) => proof.type === 'deployment')
    expect(englishDeployment?.href).toBe('/en/works/#project-fresheye')

    const englishProjectLink = getLocalizedProjects('en')
      .flatMap((project) => project.story.chapters)
      .find((chapter) => chapter.href?.includes('fishfreshnet-v2'))
    expect(englishProjectLink?.href).toBe('/en/research/#fishfreshnet-v2')
  })

  it('provides one-language navigation and stable section IDs', () => {
    expect(getLocalizedNavItems('zh-CN').map((item) => item.label)).toEqual(['首页', '学业', '荣誉', '研究', '作品', '演唱会', '其他'])
    expect(getLocalizedNavItems('zh-HK').map((item) => item.label)).toEqual(['首頁', '學業', '榮譽', '研究', '作品', '演唱會', '其他'])
    expect(getLocalizedNavItems('en').map((item) => item.label)).toEqual(['Home', 'Academics', 'Honors', 'Research', 'Works', 'Concerts', 'Others'])

    expect(pageRegistry.research.sectionIds).toEqual(['sec-research-timeline', 'sec-toolchain'])
  })

  it('mirrors English archive lyric titles in the UI dictionary', () => {
    for (const page of ['academics', 'honors', 'research', 'works', 'concerts'] as const) {
      expect(uiMessages.en.page[page].title).toBe(getLocalizedPageMeta('en', page).title)
    }
  })

  it('mirrors localized Works page copy in the UI dictionary', () => {
    for (const locale of ['zh-CN', 'zh-HK', 'en'] as const) {
      expect(uiMessages[locale].page.works.copy).toBe(getLocalizedPageMeta(locale, 'works').copy)
    }
  })
})

describe('localized SEO contracts', () => {
  const locales = ['zh-CN', 'zh-HK', 'en'] as const
  const pages = ['home', 'academics', 'honors', 'research', 'works', 'concerts', 'others'] as const
  const expectedDocumentTitles = {
    'zh-CN': ['首页 · Yance', '学业 · Yance', '荣誉 · Yance', '研究 · Yance', '作品 · Yance', '演唱会 · Yance', '其他 · Yance'],
    'zh-HK': ['首頁 · Yance', '學業 · Yance', '榮譽 · Yance', '研究 · Yance', '作品 · Yance', '演唱會 · Yance', '其他 · Yance'],
    en: ['Home · Yance', 'Academics · Yance', 'Honors · Yance', 'Research · Yance', 'Works · Yance', 'Concerts · Yance', 'Others · Yance']
  } as const
  const expectedVisibleTitles = {
    'zh-CN': ['SONG NOTES', '明日从此的坐标', '一步一步往上爬', '我不完美的梦，你陪着我想', '因为我已慢慢懂，努力就能成功', '缘分让我们相遇乱世以外', '其他'],
    'zh-HK': ['SONG NOTES', '明日從此的座標', '一步一步往上爬', '我不完美的夢，你陪着我想', '因為我已慢慢懂，努力就能成功', '緣分讓我們相遇亂世以外', '其他'],
    en: ['SONG NOTES', 'From here, tomorrow finds its course', 'Step by step, I keep climbing', 'You share this imperfect dream with me', 'Little by little, I learned that effort can lead to success', 'Fate brought us together beyond this restless world', 'Others']
  } as const

  it('emits seven canonical directory pages per locale', () => {
    expect(localizedSitemapEntries).toHaveLength(21)
    expect(new Set(localizedSitemapEntries.map((entry) => entry.path)).size).toBe(21)
    expect(localizedSitemapEntries.some((entry) => entry.path.includes('.html'))).toBe(false)
    expect(localizedSitemapEntries.map((entry) => entry.path)).toContain('research/')
    for (const path of ['others/', 'zh-hk/others/', 'en/others/']) {
      expect(localizedSitemapEntries.map((entry) => entry.path)).toContain(path)
    }
    expect(localizedSitemapEntries.filter((entry) => entry.path === '' || entry.path === 'zh-hk/' || entry.path === 'en/')).toHaveLength(3)
  })

  it('keeps visible page titles independent from the localized document titles', () => {
    for (const locale of locales) {
      for (const [pageIndex, page] of pages.entries()) {
        expect(getLocalizedPageMeta(locale, page).title).toBe(expectedVisibleTitles[locale][pageIndex])
        expect(getLocalizedPageMeta(locale, page).documentTitle).toBe(expectedDocumentTitles[locale][pageIndex])
      }
    }
  })

  it('derives page and social titles, descriptions, images, and localized alt text from one SEO result', () => {
    for (const locale of locales) {
      for (const page of pages) {
        const meta = getLocalizedPageMeta(locale, page)
        const seo = getLocalizedSeo(locale, page)
        expect(seo.title).toBe(meta.documentTitle)
        expect(seo.ogTitle).toBe(seo.title)
        expect(seo.twitterTitle).toBe(seo.title)
        expect(seo.description).toBe(meta.copy)
        expect(seo.ogDescription).toBe(seo.description)
        expect(seo.twitterDescription).toBe(seo.description)
        expect(seo.twitterCard).toBe('summary_large_image')
        expect(seo.twitterImage).toBe(seo.ogImage)
        expect(seo.twitterImageAlt).toBe(seo.ogImageAlt)
        expect(seo.ogImage).toBe(`https://yance.me/${pageRegistry[page].ogImage}`)
        expect(seo.ogImageAlt).toBe(meta.imageAlt ?? meta.documentTitle)
      }
    }
  })

  it('describes the home social card accurately instead of the decorative title', () => {
    const expectedHomeAlt = {
      'zh-CN': 'Yance 个人档案首页卡片：研究者、构建者、音乐聆听者；在线，2026。',
      'zh-HK': 'Yance 個人檔案首頁卡片：研究者、建構者、音樂聆聽者；線上，2026。',
      en: 'Yance personal archive home card — researcher, builder, and music listener; online, 2026.'
    } as const
    for (const locale of locales) {
      const seo = getLocalizedSeo(locale, 'home')
      expect(seo.ogImageAlt).toBe(expectedHomeAlt[locale])
      expect(seo.twitterImageAlt).toBe(expectedHomeAlt[locale])
      expect(seo.ogImageAlt).not.toContain('SONG NOTES')
    }
  })

  it('keeps self-canonical and reciprocal locale alternates with same-page x-default', () => {
    for (const locale of locales) {
      const seo = getLocalizedSeo(locale, 'research')
      expect(seo.canonical).toBe(buildLocalizedCanonicalUrl(locale, 'research'))
      expect(seo.htmlLang).toBe(locale === 'zh-CN' ? 'zh-CN' : locale === 'zh-HK' ? 'zh-HK' : 'en')
      expect(seo.alternates).toHaveLength(4)
      expect(seo.alternates.map((alternate) => alternate.hreflang)).toEqual(['zh-CN', 'zh-HK', 'en', 'x-default'])
      expect(seo.alternates.map((alternate) => alternate.href)).toContain(seo.canonical)
      expect(seo.alternates.find((alternate) => alternate.hreflang === 'x-default')?.href)
        .toBe(buildLocalizedCanonicalUrl('zh-CN', 'research'))
      expect(seo.ogImage.endsWith('.png')).toBe(true)
    }
  })
})
