import { expect, test, type Page } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { htmlPageEntries, pageEntries } from '../../src/data/pageRegistry'

const routeForEntry = (entry: (typeof htmlPageEntries)[number]) => entry.routePath ?? '/404.html'
const viewports = [
  { width: 320, height: 568 },
  { width: 360, height: 800 },
  { width: 375, height: 812 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
  { width: 844, height: 390 },
  { width: 768, height: 1024 },
  { width: 820, height: 1180 },
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
  { width: 1440, height: 900 },
  { width: 1440, height: 1000 },
  { width: 1920, height: 1080 }
] as const

const criticalTouchTargetSelector = [
  '.menu-trigger',
  '.theme-orbit',
  '.concert-rail-controls button'
].join(', ')

async function waitForA11yReady(page: Page) {
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect.poll(() => page.evaluate(() => {
    const stylesLoaded = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')]
      .every((link) => link.sheet !== null)
    const revealsSettled = [...document.querySelectorAll<HTMLElement>('.reveal')]
      .every((element) => {
        const opacity = Number.parseFloat(getComputedStyle(element).opacity)
        return opacity === 0 || opacity === 1
      })
    return document.documentElement.dataset.fontsReady === 'ready' && stylesLoaded && revealsSettled
  })).toBe(true)
  await page.evaluate(async () => {
    const animations = document.getAnimations().filter((animation) => {
      const timing = animation.effect?.getTiming()
      return animation.playState === 'running' && timing?.iterations !== Number.POSITIVE_INFINITY
    })
    await Promise.all(animations.map((animation) => animation.finished.catch(() => {})))
  })
}

async function expectAccessible(page: Page) {
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations).toEqual([])
}

for (const viewport of viewports) {
  for (const entry of htmlPageEntries) {
    test(`${entry.htmlName} preserves geometry and runtime integrity at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport)
      const consoleErrors: string[] = []
      const pageErrors: string[] = []
      const onConsole = (message: { type(): string; text(): string }) => {
        if (message.type() === 'error') consoleErrors.push(message.text())
      }
      const onPageError = (error: Error) => pageErrors.push(error.message)
      page.on('console', onConsole)
      page.on('pageerror', onPageError)

      await page.goto(routeForEntry(entry))
      await expect(page.locator('main#main')).toBeVisible()
      const footer = page.locator('.site-footer')
      await expect(footer).toHaveCount(1)
      await footer.scrollIntoViewIfNeeded()
      await expect(footer).toBeVisible()

      const geometry = await page.evaluate(() => ({
        bodyWidth: document.body.scrollWidth,
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth
      }))
      expect(geometry.documentWidth, `${entry.htmlName} document`).toBeLessThanOrEqual(geometry.viewportWidth)
      expect(geometry.bodyWidth, `${entry.htmlName} body`).toBeLessThanOrEqual(geometry.viewportWidth)

      const readingProgress = page.locator('.scroll-progress')
      if (entry.htmlName === '404') await expect(readingProgress).toHaveCount(0)
      else await expect(readingProgress).toHaveRole('progressbar')

      if (viewport.width <= 844) {
        const undersizedTargets = await page.locator(criticalTouchTargetSelector).evaluateAll((elements) => elements
          .filter((element) => {
            const style = getComputedStyle(element)
            const rect = element.getBoundingClientRect()
            return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
          })
          .map((element) => {
            const rect = element.getBoundingClientRect()
            return {
              height: Math.round(rect.height * 10) / 10,
              label: element.getAttribute('aria-label') || element.textContent?.trim().slice(0, 24) || element.className,
              width: Math.round(rect.width * 10) / 10
            }
          })
          .filter(({ width, height }) => width < 44 || height < 44))
        expect(undersizedTargets, `${entry.htmlName} touch targets`).toEqual([])
      }

      expect(consoleErrors, `${entry.htmlName} console errors`).toEqual([])
      expect(pageErrors, `${entry.htmlName} page errors`).toEqual([])
      page.off('console', onConsole)
      page.off('pageerror', onPageError)    })
  }
}

for (const viewport of [viewports[2], viewports[4], viewports[9]]) {
  for (const entry of pageEntries) {
    test(`${entry.htmlName} section hash clears sticky navigation at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport)
      const sectionId = entry.sectionIds.at(-1)!
      await page.goto(`${entry.routePath}#${sectionId}`, { waitUntil: 'domcontentloaded' })
      const target = page.locator(`#${sectionId}`)
      await target.waitFor({ state: 'attached' })
      const placement = await target.evaluate((element) => {
        const header = document.querySelector<HTMLElement>('.site-nav')
        return {
          headerBottom: header?.getBoundingClientRect().bottom ?? 0,
          targetTop: element.getBoundingClientRect().top
        }
      })
      expect(placement.targetTop, `${entry.htmlName} at ${viewport.width}x${viewport.height}`)
        .toBeGreaterThanOrEqual(placement.headerBottom - 1)
    })
  }
}

test('dark theme and reduced motion preserve readable static content', async ({ page }) => {
  await page.setViewportSize(viewports[2])
  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const entry of htmlPageEntries) {
    await page.goto(routeForEntry(entry))
    if (documentTheme(await page.locator('html').getAttribute('data-theme')) !== 'dark') {
      await page.locator('.theme-orbit').click()
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

    const animatedContent = await page.locator('.reveal, .lyric-char').evaluateAll((elements) => elements.map((element) => {
      const style = getComputedStyle(element)
      return {
        animationName: style.animationName,
        opacity: Number.parseFloat(style.opacity),
        transform: style.transform
      }
    }))
    expect(animatedContent.every(({ animationName, opacity, transform }) => (
      animationName === 'none' && opacity === 1 && transform === 'none'
    )), entry.htmlName).toBe(true)
  }
})

for (const theme of ['light', 'dark'] as const) {
  for (const entry of htmlPageEntries) {
    test(`representative ${theme} ${entry.htmlName} remains axe-clean`, async ({ page }) => {
      await page.setViewportSize(theme === 'light' ? viewports[9] : viewports[2])
      await page.addInitScript((nextTheme) => localStorage.setItem('yance-theme', nextTheme), theme)
      await page.goto(routeForEntry(entry))
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
      await waitForA11yReady(page)
      await expectAccessible(page)
    })
  }
}

test('forced colors preserve the concert rail control boundaries on keyboard focus', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Forced-colors emulation is provided by Chromium in this matrix')
  await page.emulateMedia({ forcedColors: 'active' })
  await page.goto('/concerts/')

  const focusTarget = page.locator('[data-rail-direction="next"]')
  await focusTarget.focus()
  const boundary = await focusTarget.locator('span').evaluate((element) => {
    const style = getComputedStyle(element)
    return {
      borderWidth: Number.parseFloat(style.borderWidth),
      outlineWidth: Number.parseFloat(style.outlineWidth)
    }
  })
  expect(boundary.borderWidth > 0 || boundary.outlineWidth > 0).toBe(true)
})

function documentTheme(theme: string | null): 'light' | 'dark' | null {
  return theme === 'light' || theme === 'dark' ? theme : null
}
