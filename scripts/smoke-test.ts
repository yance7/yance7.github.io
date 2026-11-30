import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { localeRegistry } from '../src/i18n/locales'
import type { Locale } from '../src/i18n/types'
import { getLocalizedConcerts } from '../src/data/locales'
import { getLocalizedSeo, localizedSitemapEntries } from '../src/data/seo'
import { pageEntries } from '../src/data/pageRegistry'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const dist = join(root, 'dist')
const locales = ['zh-CN', 'zh-HK', 'en'] as const

function read(path: string) {
  return readFileSync(join(dist, path), 'utf8')
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function routeDirectory(routePath: string) {
  return routePath === '/' ? '' : routePath.slice(1, -1)
}

function outputPagePath(locale: Locale, routePath: string) {
  const prefix = localeRegistry[locale].pathPrefix.slice(1)
  return [...[prefix, routeDirectory(routePath)].filter(Boolean), 'index.html'].join('/')
}

assert(existsSync(dist), 'dist/ 不存在，请先运行 npm run build')
const manifestPath = join(dist, '.vite/manifest.json')
assert(existsSync(manifestPath), 'dist 缺少 Vite manifest')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, { css?: string[] }>
const auditedPageSources = [
  '../src/pages/HomePage.vue',
  '../src/pages/ResearchPage.vue',
  '../src/pages/ConcertsPage.vue'
] as const
const pageManifest = Object.fromEntries(
  auditedPageSources.map((source) => {
    const page = source.split('/').at(-1)?.replace(/\.vue$/, '') ?? source
    const entry = manifest[source]
    assert(entry, `Vite manifest 缺少 ${source}`)
    assert(entry.css?.length, `${source} 缺少页面 CSS chunk`)
    return [page, entry.css]
  })
) as Record<string, string[]>

for (const [page, cssFiles] of Object.entries(pageManifest)) {
  for (const [otherPage, otherCssFiles] of Object.entries(pageManifest)) {
    if (page === otherPage) continue
    assert(
      !cssFiles.some((cssFile) => otherCssFiles.includes(cssFile)),
      `${page} 错误包含 ${otherPage} 页面 CSS chunk`
    )
  }
}

function assertHtmlContract(path: string, locale: Locale, pageKey?: (typeof pageEntries)[number]['key']) {
  const html = read(path)
  const noScript = html.match(/<noscript\b[^>]*>([\s\S]*?)<\/noscript>/i)?.[1] ?? ''
  const localePrefixes = Object.values(localeRegistry).map((definition) => definition.pathPrefix)
  const isPrerendered = Boolean(pageKey && pageKey !== 'concerts')
  assert((html.match(/<meta\b[^>]*\bname="theme-color"/g) ?? []).length === 1, `${path} 必须只有一个 theme-color 标签`)
  assert(/Content-Security-Policy/.test(html), `${path} 缺少 CSP`)
  assert(/script-src 'self' 'sha256-[^']+'/.test(html), `${path} CSP 缺少 theme bootstrap hash`)
  assert((html.match(/<div id="app">/g) ?? []).length === 1, `${path} 必须只有一个 Vue 挂载点`)
  if (isPrerendered) {
    assert(html.includes('<div id="app"><div class="site-shell"'), `${path} 缺少静态渲染页面内容`)
    assert(html.includes('data-rendered="ssg"'), `${path} 缺少静态渲染标记`)
    assert(/data-render-date="\d{4}-\d{2}-\d{2}"/.test(html), `${path} 缺少有效渲染日期`)
    assert((html.match(/<h1\b/g) ?? []).length === 1, `${path} 必须只有一个主标题`)
    assert(html.includes('<main id="main" tabindex="-1">'), `${path} 缺少可聚焦主内容入口`)
    assert(html.includes('<footer class="site-footer'), `${path} 缺少静态页脚`)
    const noScriptNotice = {
      'zh-CN': '核心内容与链接可直接浏览',
      'zh-HK': '核心內容與連結可直接瀏覽',
      en: 'Core content and links remain available without JavaScript'
    }[locale]
    assert(html.includes(noScriptNotice), `${path} 缺少 ${locale} 无 JavaScript 说明`)
  } else if (pageKey === 'concerts') {
    assert(html.includes('<div id="app"><div class="site-shell startup-shell"'), `${path} 缺少演唱会启动外壳`)
    assert(html.includes('data-rendered="shell"'), `${path} 缺少启动外壳标记`)
    assert(noScript.includes('data-noscript-fallback="concerts"'), `${path} 缺少演唱会无 JavaScript 降级正文`)
    const concerts = getLocalizedConcerts(locale)
    assert(concerts.length > 0, `${path} 演唱会数据为空`)
    assert(noScript.includes(concerts[0]!.date), `${path} 降级正文缺少演出日期`)
    assert(noScript.includes(concerts[0]!.venue), `${path} 降级正文缺少演出场馆`)
    assert(noScript.includes('/assets/images/concerts/thumbs/') && !noScript.includes('/assets/images/concerts/originals/'), `${path} 降级正文应使用缩略图`)
    for (const prefix of localePrefixes) {
      assert(noScript.includes(`href="${prefix}/concerts/"`), `${path} 降级正文缺少 ${prefix || '/'} 演唱会语言链接`)
    }
  } else {
    assert(html.includes('<div id="app"><div class="site-shell startup-shell"'), `${path} 缺少 404 启动外壳`)
    assert(html.includes('data-rendered="shell"'), `${path} 缺少启动外壳标记`)
    assert(noScript.includes('data-noscript-fallback="404"'), `${path} 缺少 404 无 JavaScript 降级正文`)
    for (const prefix of localePrefixes) {
      assert(noScript.includes(`href="${prefix}/"`), `${path} 降级正文缺少 ${prefix || '/'} 语言导航`)
    }
    assert(noScript.includes('/research/'), `${path} 降级正文缺少研究链接`)
  }
  assert(/assets\/vue\/main-[^"']+\.js/.test(html), `${path} 缺少 hash 入口资源`)
  assert(!html.includes('../src/'), `${path} 仍引用源码资源`)
  assert(!html.includes('fonts.googleapis.com'), `${path} 仍阻塞加载 Google Fonts`)
  assert(!html.includes('fonts.gstatic.com'), `${path} 仍依赖 Google Fonts 字体文件`)
  assert(html.includes(`data-locale="${locale}"`), `${path} 缺少 data-locale=${locale}`)
  assert(html.includes(`<html lang="${localeRegistry[locale].htmlLang}"`), `${path} lang 属性不正确`)
  assert(!html.includes('data-locale-font-preload'), `${path} 不应在主脚本前预加载字体样式表`)
  assert(html.includes('href="/assets/images/brand/favicon-32.png" sizes="32x32" type="image/png"'), `${path} 缺少 32px favicon`)
  assert(html.includes('href="/assets/images/brand/favicon-16.png" sizes="16x16" type="image/png"'), `${path} 缺少 16px favicon`)
  assert(html.includes('rel="apple-touch-icon" href="/assets/images/brand/yance-icon-180.png" sizes="180x180"'), `${path} 缺少 Apple Touch Icon`)
  assert(html.includes('rel="manifest" href="/assets/site.webmanifest"'), `${path} 缺少 web manifest`)

  if (!pageKey) return
  const seo = getLocalizedSeo(locale, pageKey)
  assert(html.includes(`<title>${seo.title}</title>`), `${path} title 不正确`)
  assert(html.includes(`<link rel="canonical" href="${seo.canonical}">`), `${path} canonical 不正确`)
  assert(html.includes(`og:url" content="${seo.canonical}"`), `${path} og:url 不正确`)
  assert(html.includes(`og:locale" content="${seo.ogLocale}"`), `${path} og:locale 不正确`)
  assert(html.includes(`og:image" content="${seo.ogImage}"`), `${path} OG image 不正确`)
  assert(html.includes(`og:image:alt" content="${seo.ogImageAlt}`), `${path} OG image alt 不正确`)
  assert(html.includes('og:site_name" content="Yance · 个人主页"'), `${path} og:site_name 不应随页面标题变化`)
  assert(html.includes(`name="twitter:card" content="${seo.twitterCard}"`), `${path} Twitter card 不正确`)
  assert((html.match(/name="twitter:card"/g) ?? []).length === 1, `${path} 必须只有一个 Twitter card 标签`)
  assert(html.includes(`name="twitter:title" content="${seo.twitterTitle}"`), `${path} Twitter title 不正确`)
  assert(html.includes(`name="twitter:description" content="${seo.twitterDescription}"`), `${path} Twitter description 不正确`)
  assert(html.includes(`name="twitter:image" content="${seo.twitterImage}"`), `${path} Twitter image 不正确`)
  assert(html.includes(`name="twitter:image:alt" content="${seo.twitterImageAlt}"`), `${path} Twitter image alt 不正确`)
  for (const alternate of seo.alternates) {
    assert(html.includes(`rel="alternate" hreflang="${alternate.hreflang}" href="${alternate.href}"`), `${path} 缺少 ${alternate.hreflang} hreflang`)
  }
  if (pageKey === 'home') {
    const jsonLd = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
      .map((match) => JSON.parse(match[1]!) as Record<string, unknown>)
    const website = jsonLd.find((entry) => entry['@type'] === 'WebSite')
    const person = jsonLd.find((entry) => entry['@type'] === 'Person')
    assert(website, `${path} 缺少 WebSite 结构化数据`)
    assert(website.url === 'https://yance.me/', `${path} WebSite url 必须保持站点域名`)
    assert(typeof website.name === 'string' && website.name.includes('Yance'), `${path} WebSite name 不正确`)
    assert(person, `${path} 缺少 Person 结构化数据`)
    assert(person.url === 'https://yance.me/', `${path} Person url 不应被改写成语言子路径`)
    assert(!JSON.stringify([website, person]).includes('/en/') && !JSON.stringify([website, person]).includes('/zh-hk'), `${path} 站点级结构化数据不应包含语言子路径`)
  }
}

for (const entry of pageEntries) {
  assertHtmlContract(outputPagePath('zh-CN', entry.routePath), 'zh-CN', entry.key)
}
assertHtmlContract('404.html', 'zh-CN')
assert(read('404.html').includes('<title>404 · Yance</title>'), '404 title 不正确')
assert(read('404.html').includes('name="robots" content="noindex"'), '404 缺少 noindex')

for (const locale of locales.slice(1)) {
  for (const entry of pageEntries) {
    assertHtmlContract(outputPagePath(locale, entry.routePath), locale, entry.key)
  }
  const prefix = localeRegistry[locale].pathPrefix.slice(1)
  assertHtmlContract(`${prefix}/404.html`, locale)
  const notFound = read(`${prefix}/404.html`)
  assert(notFound.includes('<title>404 · Yance</title>'), `${prefix}/404.html title 不正确`)
  assert(notFound.includes('name="robots" content="noindex"'), `${prefix}/404.html 缺少 noindex`)
  assert(notFound.includes('data-page="404"'), `${prefix}/404.html 缺少有效导航页面入口`)
}

for (const locale of locales) {
  const prefix = localeRegistry[locale].pathPrefix.slice(1)
  for (const entry of pageEntries) {
    if (entry.key === 'home') continue
    const legacyPath = [...[prefix].filter(Boolean), `${entry.htmlName}.html`].join('/')
    const redirect = read(legacyPath)
    const target = `${localeRegistry[locale].pathPrefix}${entry.routePath}`
    const seo = getLocalizedSeo(locale, entry.key)
    assert(redirect.includes(`<title>${seo.title}</title>`), `${legacyPath} title 不正确`)
    assert(redirect.includes('name="robots" content="noindex,follow"'), `${legacyPath} 缺少 noindex,follow`)
    assert(redirect.includes("script-src 'self'"), `${legacyPath} CSP 不允许同源跳转脚本`)
    assert(redirect.includes(`<link rel="canonical" href="${seo.canonical}">`), `${legacyPath} canonical 不正确`)
    assert(redirect.includes(`http-equiv="refresh" content="1;url=${target}"`), `${legacyPath} 缺少 meta refresh`)
    assert(redirect.includes(`data-target="${target}"`), `${legacyPath} 跳转脚本目标不正确`)
    assert(redirect.includes(`href="${target}"`), `${legacyPath} 缺少人工跳转链接`)
    assert(redirect.includes('src="/assets/legacy-redirect.js"'), `${legacyPath} 缺少同源跳转脚本`)
    assert(!redirect.includes('<div id="app"></div>'), `${legacyPath} 不应复制页面正文`)
    assert(target !== `/${legacyPath}`, `${legacyPath} 会形成跳转循环`)
  }
}

for (const asset of [
  'assets/images/social/og-card.png',
  'assets/images/social/og-home.png',
  'assets/images/social/og-academics.png',
  'assets/images/social/og-honors.png',
  'assets/images/social/og-research.png',
  'assets/images/social/og-works.png',
  'assets/images/social/og-concerts.png',
  'assets/images/brand/favicon-16.png',
  'assets/images/brand/favicon-32.png',
  'assets/images/brand/yance-icon-180.png',
  'assets/images/brand/yance-icon-192.png',
  'assets/images/brand/yance-icon-512.png',
  'assets/images/brand/yance-mark-48.webp',
  'assets/images/brand/yance-mark-64.webp',
  'assets/images/brand/yance-mark-96.webp',
  'assets/images/brand/yance-mark-128.webp',
  'assets/images/brand/yance-mark-256.webp',
  'assets/images/brand/yance-mark-fallback.png',
  'assets/site.webmanifest',
  'assets/legacy-redirect.js',
  'assets/images/case-studies/fresheye-og-cover.png',
  'assets/images/concerts/originals',
  'assets/images/concerts/thumbs',
  'CNAME',
  'robots.txt',
  'sitemap.xml'
]) {
  assert(existsSync(join(dist, asset)), `缺少静态资源：${asset}`)
}

const index = read('index.html')
assert(!index.includes('og-card.svg'), 'OG image 仍引用 SVG')
for (const entry of pageEntries) {
  const html = read(outputPagePath('zh-CN', entry.routePath))
  assert(html.includes(entry.ogImage), `${entry.htmlName} 页面未使用专属 OG image`)
}

const sitemap = read('sitemap.xml')
assert((sitemap.match(/<url>/g) ?? []).length === localizedSitemapEntries.length, `sitemap URL 数量不是 ${localizedSitemapEntries.length}`)
assert((sitemap.match(/<xhtml:link/g) ?? []).length === localizedSitemapEntries.length * 4, 'sitemap hreflang 数量不正确')
assert(!sitemap.includes('/404.html'), 'sitemap 不应包含 404')
assert(!sitemap.includes('.html'), 'sitemap 只应包含正式目录 URL')

const concertOriginals = readdirSync(join(dist, 'assets/images/concerts/originals')).filter((file) => /\.(?:jpe?g|png|webp)$/i.test(file))
const concertThumbs = readdirSync(join(dist, 'assets/images/concerts/thumbs')).filter((file) => /\.(?:webp|avif)$/i.test(file))
assert(concertOriginals.length > 0, 'Concert 原图产物为空')
assert(concertThumbs.length > 0, 'Concert 缩略图产物为空')
assert(read('CNAME').trim() === 'yance.me', 'CNAME 产物不正确')
console.log(`smoke: ${pageEntries.length} root routes, ${localizedSitemapEntries.length} localized sitemap URLs, and static assets verified`)
