import { devices, expect, test, type Page } from '@playwright/test'

const sourceCoordinates = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13']

const allArchiveLocales = [
  {
    path: '/honors/',
    titles: ['北京朝阳青少年金鹏科技论坛 · 二等奖', '北京朝阳青少年科技创新大赛 · 一等奖'],
    regional: '省市级'
  },
  {
    path: '/zh-hk/honors/',
    titles: ['北京朝陽青少年金鵬科技論壇 · 二等獎', '北京朝陽青少年科技創新大賽 · 一等獎'],
    regional: '省市級'
  },
  {
    path: '/en/honors/',
    titles: [
      'Chaoyang Youth “Jinpeng” Science and Technology Forum · Second Prize',
      'Chaoyang Youth Science and Technology Innovation Competition · First Prize'
    ],
    regional: 'Provincial & municipal'
  }
] as const

for (const locale of allArchiveLocales) {
  test(`${locale.path} lists each district-level honor once in All`, async ({ page }) => {
    await page.goto(locale.path)
    const archive = page.getByRole('main')
    const honors = locale.titles.map(name => archive.getByRole('heading', { name, exact: true }))
    await expect(archive.locator('.honor-card')).toHaveCount(13)
    await expect(archive.locator('.honor-pending')).toHaveCount(0)
    await expect(archive).not.toContainText(/待核[验驗]|to verify|for verification/iu)
    for (const honor of honors) await expect(honor).toHaveCount(1)

    await archive.getByRole('button', { name: `${locale.regional} 2`, exact: true }).click()
    await expect(archive.locator('.honor-card')).toHaveCount(2)
    for (const honor of honors) await expect(honor).toHaveCount(0)
  })
}

async function settleHonorAnimations(page: Page) {
  await page.evaluate(async () => {
    const animations = [...document.querySelectorAll<HTMLElement>('.honor-card')]
      .flatMap((element) => element.getAnimations())
    await Promise.all(animations.map((animation) => animation.finished.catch(() => undefined)))
  })
}

async function settleHonorsPage(page: Page) {
  await page.goto('/honors/')
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')
  await page.evaluate(async () => {
    await document.fonts?.ready
    await document.fonts?.load('560 11.52px "IBM Plex Mono"', '13')
  })
  await expect(page.locator('.honor-card')).toHaveCount(13)
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  }))
  await settleHonorAnimations(page)
}

test('honors archive keeps source coordinates when filtered', async ({ page }) => {
  await page.goto('/honors/')

  await expect(page.locator('.honor-card')).toHaveCount(13)
  await expect(page.locator('.honor-coordinate')).toHaveText(sourceCoordinates)
  await expect(page.locator('[data-honor-filter="international"]')).toHaveAttribute('aria-pressed', 'false')

  await page.locator('[data-honor-filter="international"]').click()

  await expect(page.locator('[data-honor-filter="international"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.honor-card')).toHaveCount(5)
  await expect(page.locator('.honor-coordinate')).toHaveText(['02', '03', '06', '07', '10'])
})

test('honors category filter works from the keyboard', async ({ page }) => {
  await page.goto('/honors/')
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect(page.locator('.honor-card')).toHaveCount(13)

  let focusedKey: string | null = null
  for (let step = 0; step < 80 && !focusedKey; step += 1) {
    await page.keyboard.press('Tab')
    focusedKey = await page.evaluate(() => {
      const key = document.activeElement?.getAttribute('data-honor-filter')
      return key && key !== 'all' ? key : null
    })
  }
  expect(focusedKey, 'a category filter receives keyboard focus').toBeTruthy()

  await page.keyboard.press('Enter')
  await expect(page.locator(`[data-honor-filter="${focusedKey}"]`)).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-honor-filter="all"]')).toHaveAttribute('aria-pressed', 'false')
  await expect.poll(() => page.locator('.honor-card').count()).toBeLessThan(13)
})

test('honors filter counts keep fixed circles and centered numerals', async ({ page }) => {
  await settleHonorsPage(page)
  await page.mouse.move(0, 0)

  const counts = page.locator('.filter-count')
  await expect(counts).toHaveCount(4)
  const geometry = await counts.evaluateAll((elements) => elements.map((element) => {
    const circle = element.getBoundingClientRect()
    const textNode = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()
    const button = element.closest('button')
    if (!textNode || !button) throw new Error('Honor filter count is missing its text node or button')

    const range = document.createRange()
    range.selectNodeContents(textNode)
    const text = range.getBoundingClientRect()
    const buttonRect = button.getBoundingClientRect()

    return {
      value: element.textContent?.trim() ?? '',
      width: circle.width,
      height: circle.height,
      centerDeltaX: Math.abs(text.left + text.width / 2 - (circle.left + circle.width / 2)),
      centerDeltaY: Math.abs(text.top + text.height / 2 - (circle.top + circle.height / 2)),
      paddingDelta: Math.abs((text.top - circle.top) - (circle.bottom - text.bottom)),
      buttonRightGap: buttonRect.right - circle.right
    }
  }))

  expect(geometry.map(({ value }) => value)).toEqual(['13', '5', '4', '2'])
  expect(geometry.every(({ width, height }) => (
    Math.abs(width - 24) <= .5
    && Math.abs(height - 24) <= .5
    && Math.abs(width - height) <= 1
  ))).toBe(true)
  expect(geometry.every(({ centerDeltaX, centerDeltaY }) => centerDeltaX <= 1 && centerDeltaY <= 1)).toBe(true)
  expect(Math.max(...geometry.map(({ paddingDelta }) => paddingDelta))).toBeLessThanOrEqual(1)

  const buttonGaps = geometry.map(({ buttonRightGap }) => buttonRightGap)
  expect(Math.max(...buttonGaps) - Math.min(...buttonGaps)).toBeLessThanOrEqual(1)
})

test('honors cards stay presentational and use the default cursor', async ({ page }) => {
  await page.goto('/honors/')

  const cardSemantics = await page.locator('.honor-card').evaluateAll((cards) => cards.map((card) => ({
    descendants: card.querySelectorAll('a, button, [tabindex]').length,
    cursor: getComputedStyle(card).cursor
  })))

  expect(cardSemantics.every(({ descendants, cursor }) => descendants === 0 && cursor === 'default'), JSON.stringify(cardSemantics)).toBe(true)
})

test('honors cards emphasize on hover without moving their rows', async ({ page }) => {
  await settleHonorsPage(page)
  const finePointer = await page.evaluate(() => window.matchMedia('(hover: hover) and (pointer: fine)').matches)
  test.skip(!finePointer, 'Hover emphasis is only observable on fine-pointer projects')

  const cards = page.locator('.honor-card')
  const card = cards.first()
  await card.scrollIntoViewIfNeeded()
  await expect(card).toHaveClass(/revealed/)
  await settleHonorAnimations(page)
  await page.mouse.move(0, 0)
  const before = await card.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return {
      top: rect.top,
      transform: getComputedStyle(element).transform,
      background: getComputedStyle(element).backgroundColor,
      accentWidth: getComputedStyle(element, '::before').width
    }
  })
  const rowTopsBefore = await cards.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().top))

  expect(before.transform).toBe('none')
  expect(before.accentWidth).toBe('2px')
  await card.hover()

  await expect.poll(() => card.evaluate((element) => getComputedStyle(element).transform)).toBe('none')
  await expect.poll(() => card.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(before.background)
  await expect.poll(() => card.evaluate((element) => getComputedStyle(element, '::before').width)).toBe('3px')

  const after = await card.evaluate((element) => ({
    top: element.getBoundingClientRect().top,
    transform: getComputedStyle(element).transform
  }))
  const rowTopsAfter = await cards.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().top))

  expect(after.transform).toBe('none')
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(.1)
  expect(rowTopsAfter.every((top, index) => {
    const beforeTop = rowTopsBefore[index]
    return beforeTop !== undefined && Math.abs(top - beforeTop) <= .1
  })).toBe(true)
})

test.describe('honors cards on touch pointers', () => {
  test.use({
    viewport: devices['iPhone 13'].viewport,
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: devices['iPhone 13'].deviceScaleFactor,
    userAgent: devices['iPhone 13'].userAgent
  })

  test('do not gain hover movement or emphasis on touch', async ({ page }) => {
    await settleHonorsPage(page)
    expect(await page.evaluate(() => window.matchMedia('(hover: none), (pointer: coarse)').matches)).toBe(true)

    const card = page.locator('.honor-card').first()
    await card.scrollIntoViewIfNeeded()
    await expect(card).toHaveClass(/revealed/)
    await settleHonorAnimations(page)
    await page.mouse.move(0, 0)
    const before = await card.evaluate((element) => ({
      top: element.getBoundingClientRect().top,
      transform: getComputedStyle(element).transform,
      background: getComputedStyle(element).backgroundColor,
      accentWidth: getComputedStyle(element, '::before').width
    }))

    await card.tap()

    const after = await card.evaluate((element) => ({
      top: element.getBoundingClientRect().top,
      transform: getComputedStyle(element).transform,
      background: getComputedStyle(element).backgroundColor,
      accentWidth: getComputedStyle(element, '::before').width
    }))

    expect(before.transform).toBe('none')
    expect(after.transform).toBe('none')
    expect(after.background).toBe(before.background)
    expect(after.accentWidth).toBe('2px')
    expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(.1)
  })
})

test.describe('honors cards with reduced motion', () => {
  test('do not move when hovered', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await settleHonorsPage(page)

    const card = page.locator('.honor-card').first()
    await card.scrollIntoViewIfNeeded()
    await expect(card).toHaveClass(/revealed/)
    await settleHonorAnimations(page)
    await page.mouse.move(0, 0)
    const before = await card.evaluate((element) => ({
      top: element.getBoundingClientRect().top,
      transform: getComputedStyle(element).transform
    }))

    await card.hover()
    await expect.poll(() => card.evaluate((element) => getComputedStyle(element).transform)).toBe('none')

    const after = await card.evaluate((element) => ({
      top: element.getBoundingClientRect().top,
      transform: getComputedStyle(element).transform
    }))

    expect(before.transform).toBe('none')
    expect(after.transform).toBe('none')
    expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(.1)
  })

  test('pressed filter controls stay still under reduced motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/honors/')

    const filter = page.locator('[data-honor-filter="international"]')
    await expect(filter).toBeVisible()
    await filter.focus()
    await page.keyboard.down(' ')
    try {
      await expect.poll(() => filter.evaluate((element) => getComputedStyle(element).transform)).toBe('none')
    } finally {
      await page.keyboard.up(' ')
    }
  })
})

test('honors archive fits the required viewport and theme matrix', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })

  for (const theme of ['light', 'dark']) {
    await page.addInitScript((value) => localStorage.setItem('yance-theme', value), theme)

    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: width < 640 ? 844 : 900 })
      await page.goto('/honors/')
      await expect(page.locator('.honor-card')).toHaveCount(13)

      const geometry = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        cardWidths: [...document.querySelectorAll<HTMLElement>('.honor-card')].map((card) => card.scrollWidth <= card.clientWidth + 1),
        transforms: [...document.querySelectorAll<HTMLElement>('.honor-card')].map((card) => getComputedStyle(card).transform)
      }))

      expect(geometry.documentWidth, `${theme} honors overflow at ${width}px`).toBeLessThanOrEqual(geometry.viewportWidth)
      expect(geometry.cardWidths.every(Boolean), `${theme} honors card overflow at ${width}px`).toBe(true)
      expect(geometry.transforms.every((transform) => transform === 'none' || transform === 'matrix(1, 0, 0, 1, 0, 0)')).toBe(true)
    }
  }
})

const honorFinalValues = ['13', '5', '4', '2']

async function measureHonorMetricCards(page: Page) {
  return page.locator('#sec-milestones .metric-card').evaluateAll((cards) => cards.map((card) => {
    const label = card.querySelector<HTMLElement>('.metric-label')!
    const range = document.createRange()
    range.selectNodeContents(label)
    const text = range.getBoundingClientRect()
    const rect = card.getBoundingClientRect()
    return {
      label: label.textContent?.trim() ?? '',
      value: card.querySelector('b')?.textContent?.trim() ?? '',
      width: rect.width,
      height: rect.height,
      textLeft: text.left,
      textRight: text.right,
      cardLeft: rect.left,
      cardRight: rect.right
    }
  }))
}

test('narrow English metric labels stay inside their cards while counts settle', async ({ browser }) => {
  const matrix = [
    { theme: 'light', reducedMotion: 'no-preference' as const },
    { theme: 'dark', reducedMotion: 'no-preference' as const },
    { theme: 'light', reducedMotion: 'reduce' as const }
  ]

  for (const mode of matrix) {
    const context = await browser.newContext({ viewport: { width: 320, height: 600 }, reducedMotion: mode.reducedMotion })
    await context.addInitScript((theme) => localStorage.setItem('yance-theme', theme), mode.theme)
    const page = await context.newPage()

    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 600 })
      await page.goto('/en/honors/')
      await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
      await page.evaluate(async () => {
        await document.fonts.ready
        const label = document.querySelector<HTMLElement>('#sec-milestones .metric-label')
        if (label) {
          const style = getComputedStyle(label)
          await document.fonts.load(`${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`, label.textContent ?? '')
        }
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      })

      const before = await measureHonorMetricCards(page)
      const strip = page.locator('#sec-milestones .metric-strip')
      await strip.scrollIntoViewIfNeeded()
      // Let the post-scroll frame deliver IntersectionObserver before checking metrics-ready.
      await page.evaluate(() => new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      }))
      await expect(strip).toHaveAttribute('data-metrics-ready', 'true')
      await expect(page.locator('#sec-milestones .metric-card b')).toHaveText(honorFinalValues)
      const after = await measureHonorMetricCards(page)

      const geometry = await page.evaluate(() => ({
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth
      }))
      expect(geometry.documentWidth, `${mode.theme} ${width}px page overflow`).toBeLessThanOrEqual(geometry.viewportWidth)

      after.forEach((card, index) => {
        const label = `${mode.theme} ${mode.reducedMotion} ${width}px ${card.label}`
        expect(card.value, label).toBe(honorFinalValues[index])
        expect(card.textLeft, `${label} left edge`).toBeGreaterThanOrEqual(card.cardLeft - 0.5)
        expect(card.textRight, `${label} right edge`).toBeLessThanOrEqual(card.cardRight + 0.5)
        expect(Math.abs(card.width - before[index]!.width), `${label} card width drift`).toBeLessThan(0.5)
        expect(Math.abs(card.height - before[index]!.height), `${label} card height drift`).toBeLessThan(0.5)
      })
    }

    await context.close()
  }
})

test('honors metrics count up on first entry and settle at the scope totals', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 })
  await page.addInitScript(() => {
    const state = window as Window & { __metricSnapshots?: Array<{ values: string[]; onScreen: boolean }> }
    state.__metricSnapshots = []
    const record = () => {
      const strip = document.querySelector('#sec-milestones .metric-strip')
      const values = [...document.querySelectorAll('#sec-milestones .metric-card b')]
        .map((element) => element.textContent ?? '')
      if (!strip || !values.length) return
      const rect = strip.getBoundingClientRect()
      state.__metricSnapshots?.push({ values, onScreen: rect.bottom > 0 && rect.top < window.innerHeight })
    }
    new MutationObserver(record).observe(document, { subtree: true, childList: true, characterData: true })
  })
  await page.goto('/honors/')
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  const strip = page.locator('#sec-milestones .metric-strip')
  await expect(strip).toHaveAttribute('data-metrics-ready', 'true')

  await strip.scrollIntoViewIfNeeded()
  await expect(strip).toHaveAttribute('data-metrics-ready', 'false')
  await expect(strip).toHaveAttribute('data-metrics-ready', 'true')
  await expect(page.locator('#sec-milestones .metric-card b')).toHaveText(honorFinalValues)
  await expect(page.locator('#sec-milestones .metric-card .sr-only')).toHaveText(honorFinalValues)

  const snapshots = await page.evaluate(() => (
    (window as Window & { __metricSnapshots?: Array<{ values: string[]; onScreen: boolean }> }).__metricSnapshots ?? []
  ))
  const parsed = snapshots
    .map((snapshot) => ({
      onScreen: snapshot.onScreen,
      numbers: snapshot.values.map((value) => Number.parseFloat(value))
    }))
    .filter((snapshot) => snapshot.numbers.length === honorFinalValues.length && snapshot.numbers.every(Number.isFinite))
  for (let index = 0; index < honorFinalValues.length; index += 1) {
    // A total of 1 has no integer state between zero and the final value.
    if (Number(honorFinalValues[index]) < 2) continue
    expect(parsed.some((snapshot) => (
      snapshot.onScreen
      && snapshot.numbers[index]! > 0
      && snapshot.numbers[index]! < Number(honorFinalValues[index])
    )), `honor metric ${index} should show an on-screen intermediate value`).toBe(true)
  }
})

test('honors metrics already on screen count up visibly from zero and settle at the scope totals', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 2000 })
  await page.addInitScript(() => {
    const state = window as Window & { __metricSnapshots?: Array<{ values: string[]; onScreen: boolean }> }
    state.__metricSnapshots = []
    const record = () => {
      const strip = document.querySelector('#sec-milestones .metric-strip')
      const values = [...document.querySelectorAll('#sec-milestones .metric-card b')]
        .map((element) => element.textContent ?? '')
      if (!strip || !values.length) return
      const rect = strip.getBoundingClientRect()
      state.__metricSnapshots?.push({ values, onScreen: rect.bottom > 0 && rect.top < window.innerHeight })
    }
    new MutationObserver(record).observe(document, { subtree: true, childList: true, characterData: true })
  })
  await page.goto('/honors/')
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')

  const strip = page.locator('#sec-milestones .metric-strip')
  await expect(strip).toHaveAttribute('data-metrics-ready', 'true')
  await expect(page.locator('#sec-milestones .metric-card b')).toHaveText(honorFinalValues)

  const snapshots = await page.evaluate(() => (
    (window as Window & { __metricSnapshots?: Array<{ values: string[]; onScreen: boolean }> }).__metricSnapshots ?? []
  ))
  const parsed = snapshots
    .map((snapshot) => ({
      onScreen: snapshot.onScreen,
      numbers: snapshot.values.map((value) => Number.parseFloat(value))
    }))
    .filter((snapshot) => snapshot.numbers.length === honorFinalValues.length && snapshot.numbers.every(Number.isFinite))
  expect(parsed.some((snapshot) => snapshot.onScreen && snapshot.numbers.every((value) => value === 0))).toBe(true)
  for (let index = 0; index < honorFinalValues.length; index += 1) {
    if (Number(honorFinalValues[index]) < 2) continue
    expect(parsed.some((snapshot) => (
      snapshot.onScreen
      && snapshot.numbers[index]! > 0
      && snapshot.numbers[index]! < Number(honorFinalValues[index])
    )), `initial viewport honor metric ${index} should show an on-screen intermediate value`).toBe(true)
  }
})

test('honors metrics keep the final values with reduced motion and without JavaScript', async ({ browser }) => {
  const reduced = await browser.newContext({ reducedMotion: 'reduce' })
  const reducedPage = await reduced.newPage()
  await reducedPage.goto('/honors/')
  await expect(reducedPage.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect(reducedPage.locator('#sec-milestones .metric-card b')).toHaveText(honorFinalValues)
  await reduced.close()

  const noScript = await browser.newContext({ javaScriptEnabled: false })
  const noScriptPage = await noScript.newPage()
  await noScriptPage.goto('/honors/')
  await expect(noScriptPage.locator('#sec-milestones .metric-card b')).toHaveText(honorFinalValues)
  await noScript.close()
})
