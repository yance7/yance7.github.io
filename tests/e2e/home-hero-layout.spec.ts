import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

const locales = [
  {
    route: '/',
    semanticTitle: '你好，我是 Yance 欢迎来到我的世界',
    displayFont: 'Yance Hero WenKai'
  },
  {
    route: '/zh-hk/',
    semanticTitle: '你好，我是 Yance 歡迎來到我的世界',
    displayFont: 'Yance Hero WenKai'
  },
  {
    route: '/en/',
    semanticTitle: 'Hi, I’m Yance Welcome to my world',
    displayFont: 'Yance Hero WenKai'
  }
] as const

const viewports = [
  { width: 1440, height: 844 },
  { width: 1024, height: 844 },
  { width: 834, height: 1194 },
  { width: 768, height: 844 },
  { width: 390, height: 844 },
  { width: 320, height: 844 },
  { width: 844, height: 390 }
] as const

for (const locale of locales) for (const viewport of [{ width: 1440, height: 900 }, { width: 1366, height: 768 }]) {
  test(`${locale.route} fits the photo, particles, and carousel dots in the first desktop viewport at ${viewport.width}×${viewport.height}`, async ({ page, isMobile }) => {
    test.skip(isMobile)
    await page.setViewportSize(viewport)
    await page.goto(locale.route)
    await waitForHydration(page)
    await expect(page.locator('.home-hero-typewriter')).toHaveAttribute('data-font-state', /^(ready|fallback)$/)

    const frame = page.locator('.home-hero-visual')
    const particles = frame.locator('.home-hero-particles')
    const dots = frame.locator('.home-hero-slideshow__dots')
    await expect(dots.getByRole('button').first()).toBeVisible()
    await expect(frame.locator('.home-hero-slideshow__image--current')).toBeVisible()

    const layout = await page.evaluate(() => {
      const frame = document.querySelector('.home-hero-particles')!.getBoundingClientRect()
      const dots = document.querySelector('.home-hero-slideshow__dots')!.getBoundingClientRect()
      const cards = Array.from(document.querySelectorAll('.home-project-video'), card => card.getBoundingClientRect())
      return {
        scrollY: window.scrollY,
        frameTop: frame.top,
        frameBottom: frame.bottom,
        dotsTop: dots.top,
        dotsBottom: dots.bottom,
        centerOffset: Math.abs((frame.left + frame.right - dots.left - dots.right) / 2),
        cardSpacing: cards[0]!.top - frame.bottom,
        cardGaps: cards.slice(1).map((card, index) => card.left - cards[index]!.right)
      }
    })

    expect(layout.scrollY).toBe(0)
    expect(layout.frameTop).toBeGreaterThanOrEqual(0)
    expect(layout.frameBottom, 'full photo frame is above the fold').toBeLessThanOrEqual(viewport.height)
    expect(layout.dotsTop).toBeGreaterThanOrEqual(layout.frameTop)
    expect(layout.frameBottom - layout.dotsBottom).toBeGreaterThanOrEqual(6)
    expect(layout.frameBottom - layout.dotsBottom).toBeLessThanOrEqual(8)
    expect(layout.centerOffset).toBeLessThanOrEqual(1)
    expect(layout.cardGaps).toHaveLength(2)
    for (const horizontalGap of layout.cardGaps) {
      expect(Math.abs(layout.cardSpacing - horizontalGap)).toBeLessThanOrEqual(1)
    }
    await expect(particles).toBeInViewport({ ratio: 1 })
  })
}

test.describe('wide touch-capable home viewport', () => {
  test.use({ hasTouch: true, viewport: { width: 1440, height: 900 } })

  test('fits the 44px carousel controls in the first viewport', async ({ page, browserName, isMobile }) => {
    test.skip(browserName !== 'chromium' || isMobile, 'Chromium desktop supports explicit touch capability emulation')
    await page.goto('/')
    await waitForHydration(page)
    await expect(page.locator('.home-hero-typewriter')).toHaveAttribute('data-font-state', /^(ready|fallback)$/u)
    expect(await page.evaluate(() => matchMedia('(any-pointer: coarse)').matches)).toBe(true)
    const dots = page.locator('.home-hero-slideshow__dots')
    const button = dots.getByRole('button').first()
    await expect(button).toHaveCSS('height', '44px')
    await expect(button).toHaveCSS('width', '44px')
    await expect(dots).toBeInViewport({ ratio: 1 })
    const inset = await dots.evaluate(element => element.closest('.home-hero-visual')!.getBoundingClientRect().bottom
      - element.getBoundingClientRect().bottom)
    expect(inset).toBeGreaterThanOrEqual(6)
    expect(inset).toBeLessThanOrEqual(8)
    expect(await page.evaluate(() => scrollY)).toBe(0)
  })
})

test.describe('static homepage media layout', () => {
  test.use({ javaScriptEnabled: false })

  for (const locale of locales) {
    test(`${locale.route} keeps one card gap and working video links without scripts`, async ({ page, isMobile }) => {
      const viewport = isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }
      await page.setViewportSize(viewport)
      await page.goto(locale.route)
      const hero = page.locator('.home-hero-media')
      const image = hero.locator('.home-hero-slideshow__image--current')
      await expect(image).toBeVisible()
      await expect.poll(() => image.evaluate(photo => (photo as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
      await expect(hero.locator('.home-hero-slideshow__controls')).toBeHidden()

      const cards = hero.locator('.home-project-video')
      await expect(cards).toHaveCount(3)
      const destinations = await cards.getByRole('link').evaluateAll(links => links.map(link => (link as HTMLAnchorElement).href))
      expect(destinations).toHaveLength(3)
      expect(destinations.map(destination => {
        const url = new URL(destination)
        return url.pathname + url.hash
      })).toEqual([
        locale.route + 'research/#corn-growth',
        locale.route + 'research/#fishfreshnet-v1',
        locale.route + 'works/#project-fresheye'
      ])
      const gaps = await hero.evaluate(media => {
        const frame = media.querySelector('.home-hero-particles')!.getBoundingClientRect()
        const cards = Array.from(media.querySelectorAll('.home-project-video'), card => card.getBoundingClientRect())
        return cards.slice(1).map((card, index) => Math.abs(cards[0]!.top - frame.bottom - (card.left - cards[index]!.right)))
      })
      for (const delta of gaps) expect(delta).toBeLessThanOrEqual(1)
    })
  }
})

test('home hero text is readable before the entry bundle loads', async ({ page }) => {
  await page.route(/\/assets\/vue\/main-[^/]+\.js$/u, (route) => route.abort())
  await page.goto('/en/', { waitUntil: 'domcontentloaded' })

  const greeting = page.locator('.home-hero-typewriter')
  await expect(greeting).toContainText('Hi, I’m Yance')
  await expect(greeting).toContainText('Welcome to my world')
  await expect(greeting.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').first())
    .toHaveCSS('visibility', 'visible')
  await expect(greeting.locator('.home-hero-typewriter-line-statement .home-hero-typewriter-glyph').first())
    .toHaveCSS('visibility', 'visible')
  const greetingRevealed = Number(await greeting.getAttribute('data-greeting-revealed'))
  const statementRevealed = Number(await greeting.getAttribute('data-statement-revealed'))
  expect(greetingRevealed).toBeGreaterThan(1)
  expect(statementRevealed).toBeGreaterThan(1)
  await expect(page.locator('main#main h1')).toContainText('Hi, I’m Yance')
})

for (const fallback of [false, true]) for (const locale of locales) {
  test(`${locale.route} Home hero preserves centered vertical geometry${fallback ? ' with unavailable greeting font' : ''}`, async ({ page }) => {
    if (fallback) {
      // Inspect the readable fallback geometry while the typewriter suite measures frame delivery.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.route('**/hero-greeting-wenkai-*.woff2', route => route.abort('failed'))
    }
    await page.setViewportSize(viewports[0])
    await page.goto(locale.route)
    // The static home shell may wait for its hero photo before Vue mounts.
    await waitForHydration(page, { timeout: 10_000 })

    const greeting = page.locator('.home-hero-typewriter')
    await expect(greeting).toHaveAttribute('data-font-state', /^(ready|fallback)$/)
    if (fallback) await expect(greeting).toHaveAttribute('data-font-state', 'fallback')
    if (await greeting.getAttribute('data-font-state') === 'fallback') {
      await expect(greeting).toHaveAttribute('data-final-state', 'true')
      await expect(greeting).toBeVisible()
      await expect(greeting.locator('.home-hero-typewriter-glyph').first()).toHaveCSS('visibility', 'visible')
    }

    for (const viewport of viewports) {
      await page.setViewportSize(viewport)
      const context = `${locale.route} at ${viewport.width}×${viewport.height}`
      const minimumStageHeight = viewport.width > 760 ? 340 : 300
      await expect.poll(() => page.locator('.home-hero-particles').evaluate(element => element.getBoundingClientRect().height),
        { message: `${context} stage height` }).toBeGreaterThanOrEqual(minimumStageHeight)

      const semanticTitle = page.locator('h1.home-hero-title')
      await expect(semanticTitle).toHaveAccessibleName(locale.semanticTitle)
      await expect(semanticTitle).toHaveText(locale.semanticTitle)
      expect(await semanticTitle.textContent()).toBe(locale.semanticTitle)
      await expect(semanticTitle).not.toContainText('_')
      await expect(page.locator('.home-hero-typewriter')).toHaveAttribute('aria-hidden', 'true')

      const layout = await page.evaluate(() => {
        const bounds = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
        const inner = document.querySelector('.home-hero-inner') as HTMLElement
        const innerBounds = inner.getBoundingClientRect()
        const innerStyle = getComputedStyle(inner)
        const contentCenter = (
          innerBounds.left + parseFloat(innerStyle.paddingLeft) + innerBounds.right - parseFloat(innerStyle.paddingRight)
        ) / 2
        const title = document.querySelector('.home-hero-typewriter') as HTMLElement
        const titleBounds = title.getBoundingClientRect()
        const stage = bounds('.home-hero-particles')

        return {
          documentWidth: document.documentElement.scrollWidth,
          viewportWidth: window.innerWidth,
          viewportHeight: window.innerHeight,
          titleOverflow: title.scrollWidth > title.clientWidth + 1,
          contentCenter,
          titleCenter: (titleBounds.left + titleBounds.right) / 2,
          stageCenter: (stage.left + stage.right) / 2
        }
      })

      expect(layout.viewportWidth, `${context} viewport width`).toBe(viewport.width)
      expect(layout.viewportHeight, `${context} viewport height`).toBe(viewport.height)
      expect(layout.documentWidth, `${context} horizontal overflow`).toBeLessThanOrEqual(layout.viewportWidth)
      expect(layout.titleOverflow, `${context} title overflow`).toBe(false)
      expect(Math.abs(layout.titleCenter - layout.contentCenter), `${context} title center`).toBeLessThanOrEqual(16)
      expect(Math.abs(layout.stageCenter - layout.contentCenter), `${context} visual center`).toBeLessThanOrEqual(16)
    }
  })
}

const desktopViewports = [
  ...viewports.filter((viewport) => viewport.width > 760),
  { width: 1280, height: 680 },
  { width: 1366, height: 640 }
]

for (const locale of locales) {
  test(`${locale.route} Home hero preserves desktop spacing and frame proportions`, async ({ page }) => {
    await page.goto(locale.route)
    await waitForHydration(page)
    await expect(page.locator('.home-hero-typewriter')).toHaveAttribute('data-font-state', /^(ready|fallback)$/)

    for (const viewport of desktopViewports) {
      await page.setViewportSize(viewport)

      const context = `${locale.route} at ${viewport.width}×${viewport.height}`
      await expect(page.locator('.home-hero-inner'), `${context} content container`).toHaveCount(1)

      const layout = await page.evaluate(() => {
        const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
        const inner = document.querySelector<HTMLElement>('.home-hero-inner')!
        const innerStyle = getComputedStyle(inner)
        const greeting = rect('.home-hero-typewriter-line-greeting')
        const statement = rect('.home-hero-typewriter-line-statement')
        const stage = document.querySelector('.home-hero-particles')!

        return {
          titleLineGap: statement.top - greeting.bottom,
          contentWidth: inner.clientWidth - parseFloat(innerStyle.paddingLeft) - parseFloat(innerStyle.paddingRight),
          stageWidth: stage.getBoundingClientRect().width,
          topPadding: parseFloat(innerStyle.paddingTop),
          stageRadius: parseFloat(getComputedStyle(stage).borderTopLeftRadius),
          documentWidth: document.documentElement.scrollWidth
        }
      })

      expect(layout.titleLineGap, `${context} title line spacing`).toBeGreaterThanOrEqual(17)
      expect(layout.titleLineGap, `${context} title line spacing`).toBeLessThanOrEqual(29)
      expect(layout.contentWidth, `${context} maximum content width`).toBeLessThanOrEqual(1262)
      expect(Math.abs(layout.stageWidth - layout.contentWidth), `${context} stage fills content width`).toBeLessThanOrEqual(2)
      expect(layout.topPadding, `${context} hero top padding`).toBeGreaterThanOrEqual(16)
      expect(layout.topPadding, `${context} hero top padding`).toBeLessThanOrEqual(48)
      expect(Math.abs(layout.stageRadius - 14), `${context} stage corner radius`).toBeLessThanOrEqual(2)
      expect(layout.documentWidth, `${context} horizontal overflow`).toBeLessThanOrEqual(viewport.width)
    }
  })
}
