import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

const useOverlayScrollbars = process.env.PLAYWRIGHT_OVERLAY_SCROLLBARS === '1'
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: useOverlayScrollbars ? ['--enable-features=OverlayScrollbar'] : []
  }
})

test('hides the custom cursor while the scrollbar owns a drag and restores it on reentry', async ({ page }) => {
  await page.goto('/concerts/')
  await waitForHydration(page)
  const rail = page.getByRole('region', { name: '演唱会档案' })
  await expect(rail).toHaveAttribute('data-rail-ready', 'true')
  // The locale fonts can still be scheduled after hydration and move the native track.
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/)
  await page.evaluate(() => document.fonts.ready)
  await rail.evaluate(element => element.scrollIntoView({ block: 'end', behavior: 'instant' }))
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const cursor = page.locator('.sitewide-cursor')

  // Native scrollbars have no DOM locator, so drag the browser-owned track directly.
  const track = await rail.evaluate(element => {
    if (!(element instanceof HTMLElement)) throw new Error('Expected an HTML scroll region')
    const rect = element.getBoundingClientRect()
    const scrollbarHeight = element.offsetHeight - element.clientHeight
    return { x: rect.left + 40, y: rect.bottom - Math.max(3, scrollbarHeight / 2), scrollbarHeight }
  })
  if (useOverlayScrollbars) expect(track.scrollbarHeight).toBe(0)
  await page.mouse.move(track.x, track.y - 50)
  await expect(cursor).toBeVisible()
  await page.mouse.move(track.x, track.y)
  await expect(cursor).toBeHidden()
  await page.mouse.down()
  await page.mouse.move(track.x + 180, track.y, { steps: 8 })
  await expect(cursor).toBeHidden()
  await page.mouse.up()
  await expect.poll(() => rail.evaluate(element => element.scrollLeft)).toBeGreaterThan(0)
  await expect(cursor).toBeHidden()
  await page.mouse.move(track.x, track.y - 50)
  await expect(cursor).toBeVisible()
})

test('hides the custom cursor while the page scrollbar owns a drag', async ({ page }) => {
  await page.goto('/concerts/')
  await waitForHydration(page)
  const track = await page.evaluate(() => ({
    x: innerWidth - Math.max(3, (innerWidth - document.documentElement.clientWidth) / 2),
    y: innerHeight / 8
  }))
  const cursor = page.locator('.sitewide-cursor')

  await page.mouse.move(track.x - 45, track.y)
  await expect(cursor).toBeVisible()
  await page.mouse.move(track.x, track.y)
  await expect(cursor).toBeHidden()
  await page.mouse.down()
  await page.mouse.move(track.x, track.y + 130, { steps: 8 })
  await expect(cursor).toBeHidden()
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0)
  await expect(cursor).toBeHidden()
})
