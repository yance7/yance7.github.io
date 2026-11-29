import { expect, test, type Page } from '@playwright/test'
import { waitForHydration } from './helpers/hydration'

test.use({ locale: 'zh-CN', launchOptions: { ignoreDefaultArgs: ['--disable-back-forward-cache'] } })

type TypedSample = {
  greeting: number
  statement: number
  cursorLine: string | null
  top: number
  height: number
}

async function observeTyping(page: Page) {
  await page.addInitScript(() => {
    const samples: TypedSample[] = []
    Object.assign(window, { typewriterSamples: samples })
    window.addEventListener('pagehide', () => { samples.length = 0 })
    const observer = new MutationObserver(() => {
      const text = document.querySelector<HTMLElement>('.home-hero-typewriter')
      const photo = document.querySelector<HTMLElement>('.home-hero-visual')
      if (!text || !photo || text.dataset.finalState !== 'false') return

      const cursor = text.querySelector('.home-hero-cursor')
      const photoBox = photo.getBoundingClientRect()
      const sample: TypedSample = {
        greeting: text.querySelectorAll('.home-hero-typewriter-line-greeting .is-revealed').length,
        statement: text.querySelectorAll('.home-hero-typewriter-line-statement .is-revealed').length,
        cursorLine: cursor?.closest('.home-hero-typewriter-line-greeting') ? 'greeting'
          : cursor?.closest('.home-hero-typewriter-line-statement') ? 'statement' : null,
        top: photoBox.top,
        height: photoBox.height
      }
      const previous = samples.at(-1)
      if (previous?.greeting !== sample.greeting || previous?.statement !== sample.statement) samples.push(sample)
    })
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-greeting-revealed', 'data-statement-revealed'] })
  })
}

function typingSamples(page: Page) {
  return page.evaluate(() => (
    window as Window & { typewriterSamples?: TypedSample[] }
  ).typewriterSamples ?? [])
}

test('reveals the greeting before the statement and keeps the photo in place', async ({ page }) => {
  await observeTyping(page)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const text = page.locator('.home-hero-typewriter')
  await expect(text).toHaveAttribute('data-font-state', /^(ready|fallback)$/)
  await expect(text).toHaveAttribute('data-final-state', 'true')
  const totalGreeting = await text.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').count()
  const totalStatement = await text.locator('.home-hero-typewriter-line-statement .home-hero-typewriter-glyph').count()
  const samples = await typingSamples(page)
  expect(samples.some(sample => sample.greeting > 0 && sample.greeting < totalGreeting && sample.statement === 0 && sample.cursorLine === 'greeting')).toBe(true)
  expect(samples.some(sample => sample.greeting === totalGreeting && sample.statement > 0 && sample.statement < totalStatement && sample.cursorLine === 'statement')).toBe(true)
  expect(samples.every(sample => sample.statement === 0 || sample.greeting === totalGreeting)).toBe(true)
  expect(Math.max(...samples.map(sample => sample.top)) - Math.min(...samples.map(sample => sample.top))).toBeLessThanOrEqual(1)
  expect(Math.max(...samples.map(sample => sample.height)) - Math.min(...samples.map(sample => sample.height))).toBeLessThanOrEqual(1)
})

for (const point of ['during the greeting', 'at the line break'] as const) {
  test(`a long frame ${point} keeps the two line entrances distinct`, async ({ page }) => {
    await observeTyping(page)
    await page.addInitScript((point) => {
      const requestFrame = window.requestAnimationFrame.bind(window)
      let frameGap = 0
      let previousFrameTime = 0
      let deliveredFrames = 0
      window.requestAnimationFrame = callback => requestFrame(time => {
        if (frameGap && time !== previousFrameTime && document.querySelector('.home-hero-typewriter[data-final-state="false"]')) {
          previousFrameTime = time
          Object.assign(window, { typewriterFramesAfterGap: ++deliveredFrames })
        }
        callback(time + frameGap)
      })

      const observer = new MutationObserver(() => {
        const text = document.querySelector<HTMLElement>('.home-hero-typewriter[data-final-state="false"]')
        if (!text || text.dataset.statementRevealed !== '0') return
        const total = text.querySelectorAll('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').length
        const greeting = Number(text.dataset.greetingRevealed)
        const atBreak = greeting === total
        if (greeting === 0 || atBreak !== (point === 'at the line break')) return

        // A lost frame may cross one line boundary or the whole original timeline.
        frameGap = atBreak ? 1350 : 5000
        Object.assign(window, { typewriterFrameGap: frameGap })
        observer.disconnect()
      })
      observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-greeting-revealed'] })
    }, point)
    await page.goto('/', { waitUntil: 'domcontentloaded' })
    const text = page.locator('.home-hero-typewriter')
    await expect.poll(() => page.evaluate(() => Object.hasOwn(window, 'typewriterFrameGap'))).toBe(true)
    await expect(text).toHaveAttribute('data-final-state', 'true')
    const totalGreeting = await text.locator('.home-hero-typewriter-line-greeting .home-hero-typewriter-glyph').count()
    const totalStatement = await text.locator('.home-hero-typewriter-line-statement .home-hero-typewriter-glyph').count()
    const samples = await typingSamples(page)
    const statementStart = samples.findIndex(sample => sample.statement > 0)
    expect(statementStart).toBeGreaterThan(0)
    expect(samples.slice(0, statementStart).some(sample => sample.greeting === totalGreeting)).toBe(true)
    expect(samples.some(sample => sample.statement > 0 && sample.statement < totalStatement && sample.cursorLine === 'statement')).toBe(true)
    if (point === 'during the greeting') {
      const frameCount = await page.evaluate(() => (window as Window & { typewriterFramesAfterGap?: number }).typewriterFramesAfterGap)
      expect(frameCount).toBeLessThanOrEqual(4)
    }
    await expect(page.locator('.home-hero')).toHaveAttribute('data-intro-state', 'complete')
  })
}

test('an active typewriter settles as soon as reduced motion is requested', async ({ page }) => {
  await page.goto('/en/', { waitUntil: 'domcontentloaded' })
  const text = page.locator('.home-hero-typewriter')
  await expect(text.locator('.home-hero-cursor')).toBeVisible()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(text).toHaveAttribute('data-final-state', 'true')
  await expect(text.locator('.home-hero-cursor')).toHaveCount(0)
  await expect(text.locator('.home-hero-typewriter-glyph').last()).toBeVisible()
})

test('going back to the home page restores the complete greeting', async ({ page }) => {
  await observeTyping(page)
  await page.goto('/', { waitUntil: 'domcontentloaded' })
  const text = page.locator('.home-hero-typewriter')
  await expect(text.locator('.home-hero-cursor')).toBeVisible()
  await page.goto('/research/')
  await page.goBack()
  await waitForHydration(page)
  await expect(text).toHaveAttribute('data-font-state', /^(ready|fallback)$/)
  await expect(text).toHaveAttribute('data-final-state', 'true')
  await expect(text.locator('.home-hero-cursor')).toHaveCount(0)
  expect(await typingSamples(page)).toEqual([])
})

test('a slow greeting font uses the fallback for the full entrance', async ({ page }) => {
  await observeTyping(page)
  let releaseFont!: () => void
  const fontGate = new Promise<void>(resolve => { releaseFont = resolve })
  await page.route('**/hero-greeting-wenkai-tc-regular-*.woff2', async (route) => {
    await fontGate
    await route.continue()
  })
  const text = page.locator('.home-hero-typewriter')
  try {
    await page.goto('/en/', { waitUntil: 'domcontentloaded' })
    await expect(text).toHaveAttribute('data-font-state', 'fallback')
  } finally {
    releaseFont()
  }
  await expect(text).toHaveAttribute('data-final-state', 'true')
  await expect(text).toHaveAttribute('data-font-state', 'fallback')
  expect((await typingSamples(page)).some(sample => sample.cursorLine === 'greeting')).toBe(true)
})
