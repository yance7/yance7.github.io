import { expect, test, type Page } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

const contacts = [
  { key: 'email', href: 'mailto:yc@yance.me', value: 'yc@yance.me', external: false },
  { key: 'github', href: 'https://github.com/yance7', value: '@yance7', external: true }
] as const

const locales = [
  { name: 'Simplified Chinese', path: '/', contactLabel: '联系方式', labels: { email: '邮箱', github: 'GitHub' } },
  { name: 'Traditional Chinese', path: '/zh-hk/', contactLabel: '聯絡方式', labels: { email: '電郵', github: 'GitHub' } },
  { name: 'English', path: '/en/', contactLabel: 'Contact', labels: { email: 'Email', github: 'GitHub' } }
] as const
const copyrightNotice = 'Yance © 2026'
const useProductionPreview = process.env.PLAYWRIGHT_USE_PREVIEW === '1'

async function holdScript(page: Page, path: string) {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route(path, async route => {
    await gate
    await route.continue()
  })
  return release
}

async function waitForFooterTypography(page: Page) {
  await waitForHydration(page)
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/)
  await page.evaluate(() => document.fonts.ready)
}

async function hasFinePointer(page: Page) {
  return page.evaluate(() => (
    window.matchMedia('(hover: hover) and (pointer: fine)').matches
    && !window.matchMedia('(hover: none), (pointer: coarse)').matches
  ))
}

for (const locale of locales) {
  test(`footer shows the copyright and localized contact links: ${locale.name}`, async ({ page }) => {
    await page.goto(locale.path)
    const footer = page.locator('footer.site-footer')
    await footer.scrollIntoViewIfNeeded()
    await waitForFooterTypography(page)
    await expect(footer.getByText(copyrightNotice, { exact: true })).toBeVisible()

    const contactGrid = footer.locator('.foot-contacts')
    const links = contactGrid.locator('.foot-contact')
    await expect(contactGrid).toHaveAttribute('aria-label', locale.contactLabel)
    await expect(links).toHaveCount(2)
    await expect(contactGrid.locator('.foot-contact-value, .foot-contact-arrow')).toHaveCount(0)

    for (const [index, contact] of contacts.entries()) {
      const link = links.nth(index)
      await expect(link).toHaveAttribute('href', contact.href)
      // Icons only: no visible address/username, but the full localized name is exposed.
      expect((await link.textContent())?.trim()).toBe('')
      await expect(link).toHaveAttribute('aria-label', `${locale.labels[contact.key]}: ${contact.value}`)
      await expect(link.locator('svg')).toHaveAttribute('aria-hidden', 'true')
      await expect(link.locator('svg')).toHaveAttribute('viewBox', '0 0 24 24')
      if (contact.external) {
        await expect(link).toHaveAttribute('target', '_blank')
        await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
      } else {
        await expect(link).not.toHaveAttribute('target')
        await expect(link).not.toHaveAttribute('rel')
      }
    }
  })
}

test.describe('footer without JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  for (const { path, home } of [
    { path: '/', home: '/' },
    { path: '/en/concerts/', home: '/en/' },
    { path: '/zh-hk/404.html', home: '/zh-hk/' }
  ]) {
    test(`shows a single readable copyright and contact footer on ${path}`, async ({ page }) => {
      test.skip(!useProductionPreview, 'The built pages contain the no-script footers')
      await page.goto(path)
      const footer = page.getByRole('contentinfo')
      await expect(footer).toHaveCount(1)
      await expect(footer.getByText(copyrightNotice, { exact: true })).toBeVisible()
      await expect(footer.locator('.foot-mark')).toHaveAttribute('href', home)
      await expect(footer.locator('.foot-contact')).toHaveCount(2)
    })
  }
})

test('keeps the readable footer when the concert entry script fails', async ({ page }) => {
  test.skip(!useProductionPreview, 'The built concert page contains the startup footer')
  await page.route('**/assets/vue/main-*.js', route => route.abort('failed'))
  await page.goto('/en/concerts/')
  await expect(page.locator('.startup-shell')).toBeVisible()
  const footer = page.getByRole('contentinfo')
  await expect(footer).toHaveCount(1)
  await expect(footer.getByText(copyrightNotice, { exact: true })).toBeVisible()
  await expect(footer.locator('.foot-mark')).toHaveAttribute('href', '/en/')
})

test('keeps the concert footer below the first viewport while the archive loads', async ({ page }) => {
  test.skip(!useProductionPreview, 'The built concert page loads its own page chunk')
  await page.setViewportSize({ width: 1350, height: 940 })
  const releaseConcerts = await holdScript(page, '**/assets/vue/ConcertsPage-*.js')
  try {
    await page.goto('/concerts/', { waitUntil: 'commit' })
    await waitForHydration(page)
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'loading')
    const footer = page.getByRole('contentinfo')
    await expect(footer).toHaveCount(1)
    const { top, viewport, scroll } = await footer.evaluate(element => ({
      top: element.getBoundingClientRect().top,
      viewport: window.innerHeight,
      scroll: window.scrollY
    }))
    expect(scroll).toBe(0)
    // WebKit can compute a viewport unit to the nearest 1/64 CSS pixel.
    expect(Math.round(top)).toBeGreaterThanOrEqual(viewport)
  } finally {
    releaseConcerts()
  }
})

test('reveals the concert archive at the bottom after the loading footer has appeared', async ({ page }) => {
  test.skip(!useProductionPreview, 'The built concert page loads its own page chunk')
  await page.setViewportSize({ width: 1280, height: 568 })
  const releaseConcerts = await holdScript(page, '**/assets/vue/ConcertsPage-*.js')
  const footer = page.getByRole('contentinfo')
  const shell = page.locator('.site-shell')
  try {
    await page.goto('/concerts/', { waitUntil: 'commit' })
    await waitForHydration(page)
    await expect(shell).toHaveAttribute('data-page-load-state', 'loading')
    await expect(footer.locator('.reveal.revealed')).toHaveCount(2)

    releaseConcerts()
    await expect(shell).toHaveAttribute('data-page-load-state', 'ready')
    await expect(page.locator('.concert-rail-card').first()).toBeAttached()
    await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }))
    await expect(footer).toBeInViewport()
    await expect(page.locator('.concert-rail-card.reveal:not(.revealed)')).toHaveCount(0)
  } finally {
    releaseConcerts()
  }
})

test('keeps a focused concert footer link through a delayed page load', async ({ page }) => {
  test.skip(!useProductionPreview, 'The built concert page contains the startup footer and separate page chunk')
  const releaseEntry = await holdScript(page, '**/assets/vue/main-*.js')
  const releaseConcerts = await holdScript(page, '**/assets/vue/ConcertsPage-*.js')

  const footer = page.getByRole('contentinfo')
  const contact = footer.getByRole('link', { name: /^Email:/u })
  try {
    await page.goto('/en/concerts/', { waitUntil: 'commit' })
    await expect(page.locator('.startup-shell')).toBeVisible()
    await expect(footer).toHaveCount(1)
    await contact.focus()
    await expect(contact).toBeFocused()

    releaseEntry()
    await waitForHydration(page)
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'loading')
    await expect(footer).toHaveCount(1)
    await expect(contact).toBeFocused()
    await expect(page.locator('.page-content-skeleton')).toBeVisible()
    await expect(contact).toBeInViewport()

    // Exercise the final layout change without relying on native scroll anchoring.
    await page.addStyleTag({ content: `
      html { overflow-anchor: none; }
      .site-shell[data-page-load-state='ready'] > main { min-block-size: 240vh; }
    ` })
    releaseConcerts()
    await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
    await expect(contact).toBeFocused()
    // WebKit can place a fractional pixel of the link beyond the viewport edge.
    await expect(contact).toBeInViewport({ ratio: .98 })
  } finally {
    releaseEntry()
    releaseConcerts()
  }
})

test('keeps concert footer focus visible after the loading layout has shifted @concert-footer-layout', async ({ page }) => {
  test.skip(!useProductionPreview, 'The built concert page loads a separate page chunk')
  const releaseConcerts = await holdScript(page, '**/assets/vue/ConcertsPage-*.js')
  const contact = page.getByRole('contentinfo').getByRole('link', { name: /^Email:/u })
  const shell = page.locator('.site-shell')
  try {
    await page.goto('/en/concerts/')
    await waitForHydration(page)
    await expect(page.locator('.page-content-skeleton')).toBeVisible()
    await contact.focus()
    await expect(contact).toBeInViewport({ ratio: .98 })

    // Force the kind of reflow a late stylesheet or font can cause before the
    // async page replaces its skeleton. The user has made no scroll input.
    await page.addStyleTag({ content: `
      html { overflow-anchor: none; }
      body[data-page='concerts'] .site-shell:not(.startup-shell)[data-page-load-state='loading'] > main {
        min-block-size: 145vh;
      }
      .site-shell[data-page-load-state='ready'] > main { min-block-size: 240vh; }
    ` })
    await expect(contact).not.toBeInViewport()
    releaseConcerts()
    await expect(shell).toHaveAttribute('data-page-load-state', 'ready')
    await expect(contact).toBeFocused()
    await expect(contact).toBeInViewport({ ratio: .98 })
  } finally {
    releaseConcerts()
  }
})

test('concerts preserves a manual scroll away from the loading footer @concert-footer-layout', async ({ page }) => {
  test.skip(!useProductionPreview, 'The built concert page loads a separate page chunk')
  const releaseConcerts = await holdScript(page, '**/assets/vue/ConcertsPage-*.js')
  const contact = page.getByRole('contentinfo').getByRole('link', { name: /^Email:/u })
  const shell = page.locator('.site-shell')
  try {
    await page.goto('/en/concerts/')
    await waitForHydration(page)
    await expect(page.locator('.page-content-skeleton')).toBeVisible()
    await contact.focus()
    await expect(contact).toBeInViewport({ ratio: .98 })

    await page.keyboard.press('Home')
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
    await expect(contact).toBeFocused()
    await expect(contact).not.toBeInViewport()
    releaseConcerts()
    await expect(shell).toHaveAttribute('data-page-load-state', 'ready')
    await expect(contact).toBeFocused()
    await expect(contact).not.toBeInViewport()
    expect(await page.evaluate(() => window.scrollY)).toBe(0)
  } finally {
    releaseConcerts()
  }
})

test('keeps a focused localized home link when enhancing the English 404 footer', async ({ page }) => {
  test.skip(!useProductionPreview, 'The built 404 page contains the startup footer')
  const releaseEntry = await holdScript(page, '**/assets/vue/main-*.js')
  const footer = page.getByRole('contentinfo')
  const home = footer.getByRole('link', { name: /home/iu })
  try {
    await page.goto('/en/404.html', { waitUntil: 'commit' })
    await expect(page.locator('.startup-shell')).toBeVisible()
    await home.focus()
    await expect(home).toBeFocused()

    releaseEntry()
    await waitForHydration(page)
    await expect(footer).toHaveCount(1)
    await expect(home).toHaveAttribute('href', '/en/')
    await expect(home).toBeFocused()
    await expect(home).toBeInViewport()
  } finally {
    releaseEntry()
  }
})

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`footer contact icons stay parallel and touchable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const footer = page.locator('footer.site-footer')
    await footer.scrollIntoViewIfNeeded()
    await expect(footer).toBeVisible()

    const geometry = await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll<HTMLElement>('.foot-contact'))
      const rects = links.map((link) => link.getBoundingClientRect())
      return {
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        tops: rects.map((rect) => rect.top),
        right: Math.max(...rects.map((rect) => rect.right)),
        gap: rects[1]!.left - rects[0]!.right,
        hitAreas: rects.map((rect) => ({ width: rect.width, height: rect.height }))
      }
    })

    expect(geometry.documentWidth, `${width}px footer overflow`).toBeLessThanOrEqual(geometry.viewportWidth)
    expect(geometry.right, `${width}px contact right edge`).toBeLessThanOrEqual(geometry.viewportWidth)
    expect(geometry.hitAreas).toHaveLength(2)
    expect(geometry.hitAreas.every(({ width: hitWidth, height }) => hitWidth >= 44 && height >= 44)).toBe(true)
    expect(Math.abs(geometry.tops[0]! - geometry.tops[1]!), `${width}px parallel row`).toBeLessThanOrEqual(1)
    expect(geometry.gap, `${width}px contact gap`).toBeGreaterThanOrEqual(8)
  })
}

test('footer contact icons expose keyboard focus and feedback appropriate to the pointer', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const footer = page.locator('footer.site-footer')
  await footer.scrollIntoViewIfNeeded()
  const link = footer.locator('.foot-contact').first()
  const finePointer = await hasFinePointer(page)

  const base = await link.evaluate((element) => {
    const style = getComputedStyle(element)
    return { background: style.backgroundColor, border: style.borderTopColor }
  })

  if (finePointer) {
    // Keyboard Tab from the identity mark moves focus to the first contact with a visible outline.
    await footer.locator('.foot-mark').focus()
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    const focus = await link.evaluate((element) => {
      const style = getComputedStyle(element)
      return { outlineStyle: style.outlineStyle, outlineWidth: style.outlineWidth }
    })
    expect(focus.outlineStyle).toBe('solid')
    expect(Number.parseFloat(focus.outlineWidth)).toBeGreaterThan(0)

    await link.hover()
    await expect.poll(() => link.evaluate((element) => getComputedStyle(element).backgroundColor)).not.toBe(base.background)
    await expect.poll(() => link.evaluate((element) => getComputedStyle(element).borderTopColor)).not.toBe(base.border)
    await expect.poll(() => link.evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).m42)).toBe(-1)

    // Press feedback without coordinate clicks: prevent the navigation on the link itself.
    await link.evaluate((element) => element.addEventListener('click', (event) => event.preventDefault(), { once: true }))
    await link.hover()
    await page.mouse.down()
    await expect.poll(() => link.evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).a)).toBeLessThan(1)
    await page.mouse.up()
  } else {
    // Coarse pointers must keep the static control appearance (no hover lift).
    await expect.poll(() => link.evaluate((element) => getComputedStyle(element).transform)).toBe('none')
  }

  const contrast = await link.evaluate((element) => {
    const parse = (value: string) => (value.match(/rgba?\(([^)]+)\)/)?.[1] ?? '0,0,0')
      .split(',').map((part) => Number.parseFloat(part.trim()))
    const luminance = ([r, g, b]: number[]) => {
      const channel = (value: number) => {
        const unit = value / 255
        return unit <= .03928 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4
      }
      return .2126 * channel(r!) + .7152 * channel(g!) + .0722 * channel(b!)
    }
    const icon = parse(getComputedStyle(element.querySelector('svg')!).color)
    const raw = parse(getComputedStyle(element).backgroundColor)
    const page = parse(getComputedStyle(document.body).backgroundColor || 'rgb(255,255,255)')
    const alpha = raw[3] ?? 1
    const backdrop = [0, 1, 2].map((index) => (raw[index]! * alpha) + (page[index]! * (1 - alpha)))
    const iconL = luminance(icon)
    const backL = luminance(backdrop)
    return (Math.max(iconL, backL) + .05) / (Math.min(iconL, backL) + .05)
  })
  expect(contrast, 'icon contrast against the control background').toBeGreaterThanOrEqual(3)
})

test('footer contact icons stay static under reduced motion', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'zh-CN', reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/')
  const footer = page.locator('footer.site-footer')
  await footer.scrollIntoViewIfNeeded()
  const link = footer.locator('.foot-contact').first()
  if (await hasFinePointer(page)) {
    await link.hover()
    await expect.poll(() => link.evaluate((element) => getComputedStyle(element).transform)).toBe('none')
  }
  await expect(link).toBeVisible()
  await context.close()
})
