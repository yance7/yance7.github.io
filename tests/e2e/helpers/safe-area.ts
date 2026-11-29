import { expect, type Locator, type Page } from '@playwright/test'

interface SafeInsets {
  top: number
  right: number
  bottom: number
  left: number
}

export async function setSafeInsets(page: Page, insets: SafeInsets) {
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets })
}

export async function expectInSafeArea(locator: Locator, insets: SafeInsets) {
  await expect.poll(() => locator.evaluate((element, expectedInsets) => {
    const { top, right, bottom, left } = element.getBoundingClientRect()
    return Math.min(top - expectedInsets.top, innerWidth - expectedInsets.right - right,
      innerHeight - expectedInsets.bottom - bottom, left - expectedInsets.left)
  }, insets), { message: `${locator} fits within the safe area` }).toBeGreaterThanOrEqual(-.1)
}

export async function expectTouchTarget(locator: Locator) {
  await expect.poll(() => locator.evaluate(element => {
    const { width, height } = element.getBoundingClientRect()
    return Math.min(width, height)
  }), { message: `${locator} is at least 44×44 CSS pixels` }).toBeGreaterThanOrEqual(44)

  await expect.poll(() => locator.evaluate(element => {
    const { x, y, width, height } = element.getBoundingClientRect()
    const centerX = x + width / 2
    const centerY = y + height / 2
    // Sample one pixel inside each corner of the centered 44px square.
    const offsets = [[0, 0], [-21, -21], [21, -21], [-21, 21], [21, 21]] as const
    return offsets.map(([dx, dy]) => element.contains(document.elementFromPoint(centerX + dx, centerY + dy)))
  }), { message: `${locator} receives hits at the center and near four corners` })
    .toEqual([true, true, true, true, true])
}
