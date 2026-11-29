import { expect, test } from '@playwright/test'
import { pageEntries } from '../../src/data/pageRegistry'
import { waitForHydration } from './helpers/hydration'

const contentRoutes = pageEntries.map(({ routePath }) => routePath)
const lyricArchiveRoutes = pageEntries
  .filter(({ key }) => key !== 'home' && key !== 'others')
  .map(({ routePath }) => routePath)

test('lyric archive titles keep balanced Chinese lines at narrow widths', async ({ page }) => {
  test.setTimeout(60000)
  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const width of [320, 360, 390, 414]) {
    await page.setViewportSize({ width, height: 844 })
    for (const route of lyricArchiveRoutes) {
      await page.goto(route)
      await page.evaluate(() => document.fonts.ready)
      const lineSizes = await page.locator('.hero-title .lyric-char').evaluateAll((characters) => {
        const lines = new Map<number, number>()
        characters.forEach((character) => {
          const top = Math.round(character.getBoundingClientRect().top)
          lines.set(top, (lines.get(top) ?? 0) + 1)
        })
        return [...lines.values()]
      })
      const heroMetrics = await page.locator('.hero-title').evaluate((element) => {
        const style = getComputedStyle(element)
        const rect = element.getBoundingClientRect()
        return {
          width: Math.round(rect.width),
          fontSize: style.fontSize,
          textWrap: style.textWrap,
          wordBreak: style.wordBreak,
          whiteSpace: style.whiteSpace
        }
      })
      expect(lineSizes.length, `${route} hero line count at ${width}px`).toBeGreaterThan(0)
      expect(
        lineSizes.every((count) => count >= 2),
        `${route} hero orphan at ${width}px: ${lineSizes.join('/')} ${JSON.stringify(heroMetrics)}`
      ).toBe(true)

      const accents = await page.locator('.section-head .accent').evaluateAll((elements) =>
        elements.map((element) => {
          const rect = element.getBoundingClientRect()
          return {
            rects: element.getClientRects().length,
            inside: rect.left >= 0 && rect.right <= window.innerWidth + 1
          }
        })
      )
      expect(accents.every(({ rects, inside }) => rects === 1 && inside), `${route} accents at ${width}px`).toBe(true)
    }
  }
})

test('honors filtering renders compact cards without detail controls', async ({ page }) => {
  await page.goto('/honors/')
  const filter = page.locator('.filter-btn').filter({ hasText: '国际' })
  await filter.scrollIntoViewIfNeeded()
  await filter.click()
  await expect(page.locator('.honor-card')).toHaveCount(5)
  await expect(page.locator('.honor-card').first()).toHaveClass(/revealed/)
  await expect(page.locator('.honor-expand, .honor-detail')).toHaveCount(0)
})

test('honor cards finish the shared reveal without replaying metadata on hover', async ({ page }) => {
  await page.goto('/honors/')
  const card = page.locator('.honor-card').first()
  await card.scrollIntoViewIfNeeded()
  await expect(card).toHaveClass(/revealed/)
  await expect(card).toHaveCSS('opacity', '1')
  await expect(card).toHaveCSS('transform', 'none')
  await card.hover()
  await expect(card).toHaveCSS('animation-name', 'none')
  await expect(card.locator('.honor-date')).toHaveCSS('animation-name', 'none')
})

test('research methodology disclosure and proof links are reachable', async ({ page }) => {
  await page.goto('/research/')
  await waitForHydration(page)
  const toggle = page.locator('.method-toggle').first()
  const disclosureContainer = page.locator('.tl-method').first()
  await toggle.click()
  await expect(disclosureContainer).toHaveAttribute('open', '')
  await expect.poll(() => toggle.locator('.disclosure-mark').evaluate((element) => (
    getComputedStyle(element, '::before').content
  ))).toBe('"−"')
  const disclosure = page.locator(`#${await toggle.getAttribute('aria-controls')}`)
  await expect(disclosure).toHaveClass(/open/)
  await expect(disclosure.locator('.method-grid')).toHaveCSS('max-height', 'none')
  await expect(page.locator('.tl-proof a').first()).toHaveAttribute('href', /https?:\/\//)
})

test('copy citation uses one explicit control system in both themes', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    const state = window as Window & { __copyWrites?: number }
    state.__copyWrites = 0
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => { state.__copyWrites = (state.__copyWrites || 0) + 1 }
      }
    })
  })

  for (const theme of ['light', 'dark']) {
    await page.goto('/research/')
    await page.evaluate((value) => localStorage.setItem('yance-theme', value), theme)
    await page.reload()
    const paper = page.locator('#fishfreshnet-v1')
    const button = paper.getByRole('button', { name: '复制引用' })
    await expect(button).toBeVisible()
    await expect(button).toBeEnabled()
    const appearance = await button.evaluate((element) => {
      const style = getComputedStyle(element)
      return { background: style.backgroundColor, border: style.borderStyle, radius: style.borderRadius }
    })
    expect(appearance.background).not.toBe('rgba(0, 0, 0, 0)')
    expect(appearance.border).toBe('solid')
    expect(parseFloat(appearance.radius)).toBeGreaterThan(10)
    await button.click()
    await paper.getByRole('group', { name: '复制引用' }).getByRole('button', { name: 'BibTeX' }).click()
    await expect(paper.getByRole('status')).toHaveText('已复制')
    await expect(button).toBeFocused()
    expect(await page.evaluate(() => (window as Window & { __copyWrites?: number }).__copyWrites)).toBe(1)
  }
})

test('research workbench groups tools without a trailing empty cell', async ({ page }) => {
  await page.goto('/research/')
  await expect(page.locator('.toolchain-group')).toHaveCount(3)
  await expect(page.locator('.toolchain-group').nth(0).locator('.tc-tool')).toHaveCount(4)
  await expect(page.locator('.toolchain-group').nth(1).locator('.tc-tool')).toHaveCount(3)
  await expect(page.locator('.toolchain-group').nth(2).locator('.tc-tool')).toHaveCount(2)
})

test('research deployment link lands on the FreshEye case study', async ({ page }) => {
  await page.goto('/research/')
  await page.locator('a[href="/works/#project-fresheye"]').first().click()
  await expect(page).toHaveURL(/works\/#project-fresheye/)
  await expect(page.locator('#project-fresheye')).toBeInViewport()
})

test('research project dates and statuses render the current records', async ({ page }) => {
  await page.goto('/research/')
  await expect(page.locator('#fresheye .tl-date')).toHaveText('2026.05 — 2026.09')
  await expect(page.locator('#fresheye .status-badge')).toContainText('已完成')
  await expect(page.locator('#fishfreshnet-v2 .tl-date')).toHaveText('2026.04 — 2026.06')
  await expect(page.locator('#fishfreshnet-v2 .status-badge')).toContainText('已完成')
  await expect(page.locator('#fishfreshnet-v2 .tl-tag')).not.toContainText('PUBLISHED')
  await expect(page.locator('#fishfreshnet-v2 .tl-doi')).toHaveCount(0)
})

test('works uses typographic project dossiers without legacy icons', async ({ page }) => {
  await page.goto('/works/')
  const lyric = page.locator('.hero-works-title')
  await expect(lyric).toHaveAccessibleName('作品 · 因为我已慢慢懂，努力就能成功')
  if ((page.viewportSize()?.width ?? 0) > 640) {
    await expect(lyric).toHaveCSS('white-space', 'nowrap')
  } else {
    await expect(lyric).toHaveCSS('white-space', 'normal')
  }
  await expect(lyric.locator('br')).toHaveCount(0)
  await expect(page.locator('.hero-copy')).toHaveText('三个持续构建的小世界，记录想法如何离开纸面，成为可以使用或继续生长的成果。')
  await expect(page.locator('.showcase')).toHaveCount(3)
  await expect(page.locator('.page-works img')).toHaveCount(0)
  await expect(page.locator('[class*="project-mark"], [class*="mark-fish"], [class*="mark-spotlight"]')).toHaveCount(0)
  await expect(page.locator('.sc-dossier-main')).toHaveCount(3)
  await expect(page.locator('.sc-chapter')).toHaveCount(9)
  await expect(page.locator('.sc-proof-links a')).toHaveCount(3)
  await expect(page.locator('#project-fresheye .sc-identity h3')).toContainText('FreshEye')
  await expect(page.locator('#project-ap-microeconomics-notes .sc-index')).toHaveText('03')
  await expect(page.locator('#project-ap-microeconomics-notes .sc-chapter')).toHaveCount(3)
  await expect(page.locator('#project-ap-microeconomics-notes .sc-actions .y-button')).toHaveCount(1)
  await expect(page.locator('#project-encore')).toHaveCount(0)
  await expect(page.locator('.page-works')).not.toContainText('Encore')
  await expect(page.locator('.page-works')).not.toContainText('余响')

  await expect(page.locator('.sc-story-head')).toHaveCount(3)
  await expect(page.locator('.sc-story-head h4')).toHaveCount(0)
  await expect(page.locator('.page-works')).not.toContainText('FROM RESEARCH TO PRODUCT')
  await expect(page.locator('.page-works')).not.toContainText('FROM LIVE TO MEMORY')

  for (const width of [1440, 1100, 1024, 901, 900, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    const layouts = await page.locator('.sc-wordmark').evaluateAll((elements) => elements.map((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const lineTops = [...range.getClientRects()].map((rect) => Math.round(rect.top))
      const rect = element.getBoundingClientRect()
      const container = element.closest('.sc-identity')?.getBoundingClientRect()
      return {
        lines: new Set(lineTops).size,
        inside: !!container && rect.left >= container.left - 1 && rect.right <= container.right + 1,
        overflow: element.scrollWidth > element.clientWidth + 1
      }
    }))
    expect(layouts, `project wordmarks at ${width}px`).toHaveLength(2)
    expect(layouts.every(({ inside, overflow }) => inside && !overflow), `project wordmarks at ${width}px`).toBe(true)

    const sequenceFits = await page.locator('.sc-sequence li span').evaluateAll((elements) =>
      elements.every((element) => element.scrollWidth <= element.clientWidth + 1)
    )
    expect(sequenceFits, `project flow labels at ${width}px`).toBe(true)
  }

  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  const mobileLyric = page.locator('.hero-works-title')
  const mobileLyricSize = await mobileLyric.evaluate((element) => ({
    clientWidth: element.clientWidth,
    scrollWidth: element.scrollWidth
  }))
  expect(mobileLyricSize.scrollWidth).toBeLessThanOrEqual(mobileLyricSize.clientWidth + 1)

  await page.setViewportSize({ width: 320, height: 700 })
  await page.reload()
  const narrowLayout = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
    lyricWidth: document.querySelector('.hero-works-title')?.scrollWidth || 0,
    lyricBox: document.querySelector('.hero-works-title')?.clientWidth || 0
  }))
  expect(narrowLayout.documentWidth).toBeLessThanOrEqual(narrowLayout.viewportWidth)
  expect(narrowLayout.lyricWidth).toBeLessThanOrEqual(narrowLayout.lyricBox + 1)
})

test('reduced motion keeps project content immediately available', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/works/')
  const firstProject = page.locator('.showcase').first()
  await expect(firstProject).toHaveClass(/revealed/)
  await expect(firstProject).toHaveCSS('transform', 'none')
})

test('fast page jumps do not leave passed reveal content hidden', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 568 })
  for (const route of contentRoutes) {
    await page.goto(route)
    await expect(page.locator('.content').first()).toBeVisible()
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect.poll(() => page.locator('.reveal').count(), { message: `${route} reveal elements` }).toBeGreaterThan(0)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect.poll(() => page.locator('.reveal:not(.revealed)').count()).toBe(0)
  }
})

test('archive pages omit the visible last updated label', async ({ page }) => {
  for (const route of contentRoutes) {
    await page.goto(route)
    await expect(page.locator('.content-updated')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText('LAST UPDATED')
  }
})

test('academics current AP courses show that no score is available yet', async ({ page }) => {
  await page.goto('/academics/')
  const pendingRow = page.locator('.ap-row.pending').first()
  await expect(pendingRow.locator('.ap-main small')).toContainText('当前课程 · 尚无成绩')
  await expect(pendingRow.locator('.ap-badge')).toHaveText('—')
})

test('copy citation restores focus and retries after both clipboard methods fail', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    let attempts = 0
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async () => { throw new DOMException('Clipboard permission denied', 'NotAllowedError') }
      }
    })
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: (command: string) => {
        if (command !== 'copy') return false
        attempts += 1
        if (attempts === 1) throw new Error('copy unavailable')
        return true
      }
    })
  })
  await page.goto('/en/research/')
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  const paper = page.locator('#fishfreshnet-v1')
  const button = paper.getByRole('button', { name: 'Copy citation' })
  const option = paper.getByRole('group', { name: 'Copy citation' }).getByRole('button', { name: 'BibTeX' })
  const status = paper.getByRole('status')
  await button.click()
  await option.click()
  await expect(status).toHaveText('Copy failed. Retry.')
  await expect(button).toBeFocused()
  await expect(page.locator('textarea')).toHaveCount(0)

  await button.click()
  await option.click()
  await expect(status).toHaveText('Copied')
  await expect(button).toBeFocused()
  await expect(page.locator('textarea')).toHaveCount(0)
})
