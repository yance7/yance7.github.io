import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { getLocalizedConcertSection, getLocalizedConcertState, getLocalizedNavItems, getLocalizedPageMeta } from '../src/data/locales'
import { isConcertUpcoming } from '../src/data/concerts'
import { buildLocalizedPageHref, localeRegistry } from '../src/i18n/locales'
import { uiMessages } from '../src/i18n/messages'
import type { Locale } from '../src/i18n/types'
import { quoteSongTitle } from '../src/utils/typography'
import { thumbnailFallbackUrl, thumbnailUrl } from '../src/utils/concertMedia'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const dist = join(root, 'dist')
const serverEntry = join(root, '.ssg-build', 'entry-server.js')
const locales = Object.keys(localeRegistry) as Locale[]
const fallbackNote: Record<Locale, string> = {
  'zh-CN': '当前显示静态演出档案，按日期由近及远排列。',
  'zh-HK': '目前顯示靜態演出檔案，按日期由近至遠排列。',
  en: 'The concert archive below is ordered from newest to oldest.'
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

function localeSwitcher(locale: Locale, pathFor: (code: Locale) => string) {
  const label = escapeHtml(uiMessages[locale].locale.selector)
  const links = locales.map((code) => {
    const definition = localeRegistry[code]
    const current = code === locale ? ' aria-current="page"' : ''
    return `<a href="${pathFor(code)}" hreflang="${definition.htmlLang}" lang="${definition.htmlLang}"${current}>${escapeHtml(definition.nativeName)}</a>`
  }).join('')
  return `<nav class="noscript-fallback-locales" aria-label="${label}">${links}</nav>`
}

function renderConcerts(locale: Locale) {
  const messages = uiMessages[locale]
  const page = getLocalizedPageMeta(locale, 'concerts')
  const nav = getLocalizedNavItems(locale)
    .map((item) => `<a href="${escapeHtml(item.href)}"${item.key === 'concerts' ? ' aria-current="page"' : ''}>${escapeHtml(item.label)}</a>`)
    .join('')
  const { archive, now } = getLocalizedConcertState(locale)
  const section = getLocalizedConcertSection(locale)
  const items = archive.map((concert) => `<li id="concert-${escapeHtml(concert.id)}">
      <picture>
        <source srcset="${escapeHtml(thumbnailUrl(concert.poster.file))}" type="image/webp">
        <img src="${escapeHtml(thumbnailFallbackUrl(concert.poster.file))}" alt="" width="${concert.poster.width}" height="${concert.poster.height}"${concert.poster.cropPosition ? ` style="object-position: ${escapeHtml(concert.poster.cropPosition)}"` : ''} loading="lazy" decoding="async">
      </picture>
      <time datetime="${concert.date}">${concert.date}</time>
      <strong>${escapeHtml(concert.artist)} — ${escapeHtml(concert.tour)}</strong>
      <span>${escapeHtml(concert.venue)} · ${escapeHtml(isConcertUpcoming(concert, now) ? section.upcoming : section.attended)}</span>
    </li>`).join('')
  const switcher = localeSwitcher(locale, (code) => `${localeRegistry[code].pathPrefix}/concerts/`)
  return `<main tabindex="-1" class="noscript-fallback" data-noscript-fallback="concerts">
    <nav class="noscript-fallback-nav" aria-label="${escapeHtml(messages.navigation.main)}">${nav}</nav>
    <p class="noscript-fallback-kicker">${escapeHtml(page.kicker)}</p>
    <h1 aria-label="${escapeHtml(`${page.kicker} · ${page.title}`)}">${escapeHtml(page.title)}</h1>
    ${page.credit ? `<p class="noscript-fallback-credit"><b>${escapeHtml(page.credit.artist)}</b><span><i aria-hidden="true">/</i> ${escapeHtml(quoteSongTitle(page.credit.song, locale))}</span><cite><i aria-hidden="true">/</i> ${escapeHtml(page.credit.release)}</cite></p>` : ''}
    <p>${escapeHtml(page.copy)}</p>
    <p class="noscript-notice">${escapeHtml(fallbackNote[locale])}</p>
    <ol class="noscript-concert-list" role="list">${items}</ol>
    ${switcher}
  </main>`
}

function render404(locale: Locale) {
  const messages = uiMessages[locale]
  const error = messages.error404
  const homeLinks = [locale, ...locales.filter((code) => code !== locale)].map((code) => {
    const { htmlLang, nativeName } = localeRegistry[code]
    const home = uiMessages[code].navigation.home
    return `<a href="${buildLocalizedPageHref('home', code)}" hreflang="${htmlLang}" lang="${htmlLang}">${escapeHtml(`${home} · ${nativeName}`)}</a>`
  }).join('\n      ')
  return `<main tabindex="-1" class="noscript-fallback" data-noscript-fallback="404">
    <p class="noscript-fallback-kicker">${escapeHtml(error.kicker)}</p>
    <h1>${escapeHtml(error.title)}</h1>
    <p>${escapeHtml(error.copy)}</p>
    <nav class="noscript-fallback-nav" aria-label="${escapeHtml(messages.navigation.main)}">
      ${homeLinks}
      <a href="${buildLocalizedPageHref('research', locale)}">${escapeHtml(error.research)}</a>
    </nav>
  </main>`
}

function injectNoScript(path: string, content: string) {
  if (!existsSync(path)) throw new Error(`缺少降级目标：${path}`)
  const html = readFileSync(path, 'utf8')
  const pattern = /<noscript\b[^>]*>[\s\S]*?<\/noscript>/i
  if (!pattern.test(html)) throw new Error(`${path} 缺少 noscript 容器`)
  writeFileSync(path, html.replace(pattern, () => `<noscript>${content}</noscript>`), 'utf8')
}

if (!existsSync(dist)) throw new Error('dist/ 不存在，请先运行构建')
if (!existsSync(serverEntry)) throw new Error('缺少 SSG 入口，请先运行 build:ssg')
const { renderFooter } = await import(pathToFileURL(serverEntry).href) as {
  renderFooter: (locale: Locale) => Promise<string>
}

for (const locale of locales) {
  const prefix = localeRegistry[locale].pathPrefix.slice(1)
  const footer = await renderFooter(locale)
  injectNoScript(join(dist, prefix, 'concerts/index.html'), `${renderConcerts(locale)}\n${footer}`)
  injectNoScript(join(dist, prefix, '404.html'), `${render404(locale)}\n${footer}`)
}

console.log(`noscript-fallbacks: generated concerts and 404 fallbacks for ${locales.length} locales`)
