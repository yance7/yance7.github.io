import { expect, test } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

const useOverlayScrollbars = process.env.PLAYWRIGHT_OVERLAY_SCROLLBARS === '1'
test.use({
  launchOptions: {
    ignoreDefaultArgs: ['--hide-scrollbars'],
    args: useOverlayScrollbars ? ['--enable-features=OverlayScrollbar'] : []
  }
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
