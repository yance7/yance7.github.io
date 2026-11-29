import { buildLocalizedPageHref, localeRegistry } from '../i18n/locales.ts'
import { uiMessages } from '../i18n/messages.ts'
import type { Locale } from '../i18n/types.ts'
import { getLocalizedPageMeta } from './locales/index.ts'
import { pageEntries, pageRegistry, type PageKey } from './pageRegistry.ts'

export const SITE_ORIGIN = 'https://yance.me'

interface SeoAlternate {
  hreflang: string
  href: string
}

export interface LocalizedShareMetadata {
  locale: Locale
  htmlLang: string
  ogLocale: string
  title: string
  description: string
  ogTitle: string
  ogDescription: string
  ogUrl: string
  ogImage: string
  ogImageAlt: string
  twitterCard: 'summary_large_image'
  twitterTitle: string
  twitterDescription: string
  twitterImage: string
  twitterImageAlt: string
}

export interface LocalizedSeo extends LocalizedShareMetadata {
  canonical: string
  alternates: SeoAlternate[]
  jsonLdLanguage: string
}

export interface LocalizedSitemapEntry {
  locale: Locale
  key: PageKey
  path: string
  changefreq: (typeof pageEntries)[number]['changefreq']
  priority: (typeof pageEntries)[number]['priority']
}

function localizedPath(locale: Locale, page: PageKey) {
  const href = buildLocalizedPageHref(page, locale)
  return href === '/' ? '' : href.slice(1)
}

export function buildLocalizedCanonicalUrl(locale: Locale, page: PageKey) {
  const href = buildLocalizedPageHref(page, locale)
  return `${SITE_ORIGIN}${href}`
}

function buildLocalizedShareMetadata(
  locale: Locale,
  fields: Pick<LocalizedShareMetadata, 'title' | 'description' | 'ogUrl' | 'ogImage' | 'ogImageAlt'>
): LocalizedShareMetadata {
  const { htmlLang, ogLocale } = localeRegistry[locale]
  return {
    ...fields,
    locale,
    htmlLang,
    ogLocale,
    ogTitle: fields.title,
    ogDescription: fields.description,
    twitterCard: 'summary_large_image',
    twitterTitle: fields.title,
    twitterDescription: fields.description,
    twitterImage: fields.ogImage,
    twitterImageAlt: fields.ogImageAlt
  }
}

export function getLocalizedSeo(locale: Locale, page: PageKey): LocalizedSeo {
  const meta = getLocalizedPageMeta(locale, page)
  const canonical = buildLocalizedCanonicalUrl(locale, page)
  const alternates = (Object.keys(localeRegistry) as Locale[]).map((target) => ({
    hreflang: localeRegistry[target].htmlLang,
    href: buildLocalizedCanonicalUrl(target, page)
  }))
  alternates.push({
    hreflang: 'x-default',
    href: buildLocalizedCanonicalUrl('zh-CN', page)
  })
  return {
    ...buildLocalizedShareMetadata(locale, {
      title: meta.documentTitle,
      description: meta.copy,
      ogUrl: canonical,
      ogImage: `${SITE_ORIGIN}/${pageRegistry[page].ogImage}`,
      ogImageAlt: meta.imageAlt ?? meta.documentTitle
    }),
    canonical,
    alternates,
    jsonLdLanguage: localeRegistry[locale].htmlLang
  }
}

export function getLocalizedNotFoundSeo(locale: Locale): LocalizedShareMetadata {
  const { ogImage, ogImageAlt } = getLocalizedSeo(locale, 'home')
  return buildLocalizedShareMetadata(locale, {
    title: '404 · Yance',
    description: uiMessages[locale].error404.copy,
    ogUrl: `${SITE_ORIGIN}${localeRegistry[locale].pathPrefix}/404.html`,
    ogImage,
    ogImageAlt
  })
}

export const localizedSitemapEntries: LocalizedSitemapEntry[] = (Object.keys(localeRegistry) as Locale[]).flatMap((locale) => (
  pageEntries.map(({ key, changefreq, priority }) => ({
    locale,
    key,
    path: localizedPath(locale, key),
    changefreq,
    priority
  }))
))
