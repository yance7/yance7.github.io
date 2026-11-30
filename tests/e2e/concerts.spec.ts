import { expect, test } from '@playwright/test'

for (const [id, ratio, crop] of [
  ['jd-summer-2026-05-31', 'tall', '50% 68%'],
  ['dengziqi-2024-08-25', 'portrait', '50% 50%'],
  ['kpl-2025-11-08', 'landscape', '62% 50%']
]) {
  test('keeps the original thumbnail composition for ' + id, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/concerts/#concert-' + id)
    const center = page.locator('[data-centered="true"][data-concert-id="' + id + '"] .concert-poster')
    await expect(center).toHaveAttribute('data-poster-ratio', ratio!)
    await expect(center).toHaveAttribute('data-poster-state', 'ready')
    const foreground = center.locator('.poster-foreground')
    await expect(foreground).toHaveCSS('object-fit', 'cover')
    await expect(foreground).toHaveCSS('object-position', crop!)
    const size = (await center.boundingBox())!
    expect(size.width / size.height).toBeCloseTo(3 / 4, 2)
    expect(await foreground.evaluate(image => (image as HTMLImageElement).currentSrc)).toContain('/concerts/thumbs/')
  })
}

test('the curved rail shows seven desktop posters with taller outer edges', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/concerts/#concert-fforever-2026-10-06')
  const stage = page.locator('.concert-archive-rail')
  await expect(page.locator('.concert-archive-shell')).toHaveAttribute('data-rail-ready', 'true')
  const readings = await stage.evaluate(element => {
    const viewport = element.getBoundingClientRect()
    return [...element.querySelectorAll<HTMLElement>('.concert-rail-card')].flatMap(poster => {
      const area = poster.getBoundingClientRect()
      if (area.right <= viewport.left || area.left >= viewport.right) return []
      // The curve control points mark the unconstrained upper-left and upper-right edges.
      const top = [...getComputedStyle(poster).clipPath.matchAll(/Q\s+([\d.]+)[ ,]+([\d.]+)/g)]
      const heightAt = (inset: number) => area.height * (1 - 2 * inset / poster.offsetHeight)
      return [{ width: area.width, height: area.height,
        left: heightAt(Number(top.at(-1)?.[2])), right: heightAt(Number(top[0]?.[2]))
      }]
    })
  })
  expect(readings).toHaveLength(7)
  const [outerLeft, , , center, , , outerRight] = readings
  expect(center!.width / center!.height).toBeCloseTo(.75, 2)
  expect(center!.left).toBeCloseTo(center!.right, 2)
  expect(outerLeft!.width).toBeGreaterThan(center!.width)
  expect(outerRight!.width).toBeGreaterThan(center!.width)
  expect(outerLeft!.left).toBeGreaterThan(outerLeft!.right)
  expect(outerRight!.right).toBeGreaterThan(outerRight!.left)
  expect(outerLeft!.left / center!.left).toBeGreaterThanOrEqual(1.2)
  expect(outerRight!.right / center!.right).toBeLessThanOrEqual(1.35)
})

test('the narrow concert view keeps the center and both neighbors visible and separates the archive labels', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/en/concerts/#concert-fforever-2026-10-06')
  const stage = page.locator('.concert-archive-rail')
  await expect(page.locator('.concert-archive-shell')).toHaveAttribute('data-rail-ready', 'true')
  const widths = await stage.evaluate(element => {
    const clip = element.getBoundingClientRect()
    return [...element.querySelectorAll('.concert-rail-card')].flatMap(poster => {
      const rect = poster.getBoundingClientRect()
      const visible = Math.min(rect.right, clip.right) - Math.max(rect.left, clip.left)
      return visible > 0 ? [visible] : []
    })
  })
  expect(widths).toHaveLength(3)
  expect(widths[0]).toBeGreaterThan(20)
  expect(widths[2]).toBeGreaterThan(20)
  expect(widths[1]!).toBeGreaterThan(Math.max(widths[0]!, widths[2]!))
  const tools = page.locator('.concert-archive-tools')
  const label = (await tools.locator('.group-mood').boundingBox())!
  const count = (await tools.locator('.group-count').boundingBox())!
  expect(label.x + label.width).toBeLessThan(count.x)
  await expect(page.locator('.concert-current')).toContainText('National Stadium')
})

test('concert overview metrics count up from zero with the + suffix intact and settle at the final values', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.addInitScript(() => {
    const state = window as Window & { __metricSnapshots?: Array<{ values: string[]; onScreen: boolean }> }
    state.__metricSnapshots = []
    const record = () => {
      const strip = document.querySelector('#concerts-overview .metric-strip')
      const values = [...document.querySelectorAll('#concerts-overview .metric-card b')].map((element) => element.textContent ?? '')
      if (!strip || !values.length) return
      const rect = strip.getBoundingClientRect()
      state.__metricSnapshots?.push({ values, onScreen: rect.bottom > 0 && rect.top < window.innerHeight })
    }
    new MutationObserver(record).observe(document, { subtree: true, childList: true, characterData: true })
  })

  await page.goto('/concerts/')
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  const strip = page.locator('#concerts-overview .metric-strip')
  const concertFinalValues = await page.locator('#concerts-overview .metric-card .sr-only').allTextContents()
  const concertFinalNumbers = concertFinalValues.map((value) => Number.parseFloat(value))
  expect(concertFinalValues[2]).toMatch(/^\d+\+$/)

  await strip.scrollIntoViewIfNeeded()
  await expect(strip).toHaveAttribute('data-metrics-ready', 'true')
  await expect(page.locator('#concerts-overview .metric-card b')).toHaveText(concertFinalValues)

  const snapshots = await page.evaluate(() => (
    (window as Window & { __metricSnapshots?: Array<{ values: string[]; onScreen: boolean }> }).__metricSnapshots ?? []
  ))
  expect(snapshots.some((snapshot) => snapshot.onScreen && snapshot.values[2] === '0+')).toBe(true)
  const parsed = snapshots
    .map((snapshot) => ({
      onScreen: snapshot.onScreen,
      values: snapshot.values,
      numbers: snapshot.values.map((value) => Number.parseFloat(value))
    }))
    .filter((snapshot) => snapshot.numbers.length === concertFinalValues.length && snapshot.numbers.every(Number.isFinite))
  for (let index = 0; index < concertFinalNumbers.length; index += 1) {
    if (concertFinalNumbers[index]! < 2) continue
    expect(parsed.some((snapshot) => (
      snapshot.onScreen && snapshot.numbers[index]! > 0 && snapshot.numbers[index]! < concertFinalNumbers[index]!
    )), `concert metric ${index} should show an on-screen intermediate value`).toBe(true)
  }
  expect(parsed.every((snapshot) => snapshot.values[2]!.endsWith('+'))).toBe(true)
})
