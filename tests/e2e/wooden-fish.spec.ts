import { expect, test, type Page } from '@playwright/test'
import { audioEvidence, observeWoodenFishAudio, suspendWoodenFishAudio } from './helpers/wooden-fish-audio'

const route = '/en/others/'

interface BlockedAudioWindow extends Window {
  blockedWoodenFish: { release?: () => void; starts: number }
}

test.afterEach(async ({ page }, testInfo) => {
  const evidence = await audioEvidence(page).catch(() => undefined)
  if (evidence) {
    await testInfo.attach('wooden-fish-audio-observations', {
      body: JSON.stringify(evidence, null, 2), contentType: 'application/json'
    })
  }
})

function instrument(page: Page) {
  const fish = page.getByRole('region', { name: 'Wooden fish' })
  return {
    fish,
    strike: fish.getByRole('button', { name: 'Strike the wooden fish' }),
    mute: fish.getByRole('button', { name: 'Mute' }),
    count: fish.getByRole('status'),
    unavailable: fish.getByText('Audio is unavailable. Strikes still count.')
  }
}

test('a trusted strike starts native audio and resumes after suspension @wooden-fish-input', async ({ page, browserName }, testInfo) => {
  await observeWoodenFishAudio(page)
  await page.goto(route)
  const { strike, count, unavailable } = instrument(page)
  const touch = testInfo.project.use.hasTouch === true
  const hit = () => touch ? strike.tap() : strike.click()
  await hit()
  await expect(count).toHaveText(/Strikes\s*1$/u)

  const first = await audioEvidence(page)
  if (browserName === 'chromium') expect(first.supported).toBe(true)
  expect(first.initialAudio).toEqual({ contexts: 0, starts: 0 })
  expect(first.startupActive).not.toBe(true)
  expect(first.clicks).toHaveLength(1)
  expect(first.clicks[0]).toMatchObject({ trusted: true })
  expect(first.clicks[0]!.active).not.toBe(false)
  expect(first.touchEnds).toBe(touch ? 1 : 0)

  if (!first.supported) {
    await expect(unavailable).toBeVisible()
    expect(first.starts).toEqual([])
    await testInfo.attach('wooden-fish-native-input-fallback', { body: JSON.stringify(first, null, 2), contentType: 'application/json' })
    return
  }

  await expect.poll(async () => (await audioEvidence(page)).starts[0]?.peak ?? 0).toBeGreaterThan(.01)
  const played = await audioEvidence(page)
  expect(played.constructors).toEqual(first.clicks)
  for (const resume of played.resumes) expect(resume).toEqual(first.clicks[0])
  expect(played.starts).toHaveLength(1)
  expect(played.starts[0]).toMatchObject({ state: 'running', duration: .14 })

  await suspendWoodenFishAudio(page)
  await hit()
  await expect(count).toHaveText(/Strikes\s*2$/u)
  await expect.poll(async () => (await audioEvidence(page)).starts.length).toBe(2)
  const recovered = await audioEvidence(page)
  expect(recovered.resumes.slice(played.resumes.length)).toEqual([recovered.clicks[1]])
  expect(recovered.resumeTimings.at(-1)?.settlement).toMatchObject({ outcome: 'resolved', state: 'running' })
  expect(recovered.starts[1]?.state).toBe('running')
  await testInfo.attach('wooden-fish-native-audio', { body: JSON.stringify(recovered, null, 2), contentType: 'application/json' })
})

for (const [key, eventKey] of [['Enter', 'Enter'], ['Space', ' ']] as const) {
  test(`holding ${key} produces one wooden fish strike @wooden-fish-input`, async ({ page }) => {
    await observeWoodenFishAudio(page)
    await page.goto(route)
    const { strike, count } = instrument(page)
    await expect(strike).toBeEnabled()
    await strike.focus()
    for (let repeat = 0; repeat < 3; repeat += 1) await page.keyboard.down(key)
    await page.keyboard.up(key)
    await expect(count).toHaveText(/Strikes\s*1$/u)

    const first = await audioEvidence(page)
    expect(first.repeatKeys).toEqual([eventKey, eventKey])
    if (first.supported) await expect.poll(async () => (await audioEvidence(page)).starts.length).toBe(1)

    for (let index = 0; index < 2; index += 1) await page.keyboard.press(key)
    await expect(count).toHaveText(/Strikes\s*3$/u)
    if (first.supported) await expect.poll(async () => (await audioEvidence(page)).starts.length).toBe(3)
    expect((await audioEvidence(page)).clicks.map(click => click.trusted)).toEqual([true, true, true])
    await expect(strike).toBeFocused()
  })
}

test('independent rapid pointer activations each strike once @wooden-fish-input', async ({ page }, testInfo) => {
  await observeWoodenFishAudio(page)
  await page.goto(route)
  const { strike, count } = instrument(page)
  const hit = () => testInfo.project.use.hasTouch ? strike.tap() : strike.click()
  await hit()
  const { supported } = await audioEvidence(page)
  if (supported) await expect.poll(async () => (await audioEvidence(page)).starts.length).toBe(1)
  for (let index = 0; index < 4; index += 1) await hit()
  await expect(count).toHaveText(/Strikes\s*5$/u)
  const evidence = await audioEvidence(page)
  expect(evidence.clicks).toHaveLength(5)
  expect(evidence.starts).toHaveLength(supported ? 5 : 0)
})

interface FishStrikeSample {
  duration: number
  contactTime: number
  contactHold: number
  activeBefore: number
  transformAtContact: string
  transformAtContactEnd: string
  transformAtRest: string
}

interface FishMotionWindow extends Window {
  fishMotion: FishStrikeSample[]
}

async function observeFishMotion(page: Page) {
  await page.addInitScript(() => {
    const observations: FishStrikeSample[] = []
    const observedWindow = window as unknown as FishMotionWindow
    observedWindow.fishMotion = observations
    const animate = Element.prototype.animate
    Element.prototype.animate = function (frames, options) {
      const mallet = this.classList.contains('wooden-fish-mallet')
      const activeBefore = mallet ? this.getAnimations().length : 0
      const animation = animate.call(this, frames, options)
      if (mallet && animation.effect instanceof KeyframeEffect) {
        const timeline = animation.effect.getKeyframes()
        const duration = Number(animation.effect.getTiming().duration)
        observations.push({
          duration,
          contactTime: duration * timeline[1]!.computedOffset,
          contactHold: duration * (timeline[2]!.computedOffset - timeline[1]!.computedOffset),
          activeBefore,
          transformAtContact: String(timeline[1]!.transform),
          transformAtContactEnd: String(timeline[2]!.transform),
          transformAtRest: String(timeline[0]!.transform)
        })
      }
      return animation
    }
  })
}

test('each activation starts a fresh wooden fish stroke without moving its focus box @wooden-fish-motion', async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await observeFishMotion(page)
  await page.goto(route)
  const { strike, mute, count } = instrument(page)
  await mute.click()
  await strike.focus()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const buttonBox = () => strike.evaluate(button => {
    const { x, y, width, height } = button.getBoundingClientRect()
    return { x: x + scrollX, y: y + scrollY, width, height }
  })
  const originalBox = await buttonBox()
  const touch = testInfo.project.use.hasTouch === true
  if (touch) await strike.tap()
  else await strike.click()
  await strike.focus()
  for (let index = 0; index < 3; index++) await page.keyboard.press(index % 2 ? 'Space' : 'Enter')
  await expect(count).toHaveText(/Strikes\s*4$/u)

  const samples = await page.evaluate(() => (window as unknown as FishMotionWindow).fishMotion)
  expect(samples).toHaveLength(4)
  for (const hit of samples) {
    expect(hit.activeBefore).toBe(0)
    expect(hit.duration).toBeGreaterThanOrEqual(200)
    expect(hit.duration).toBeLessThanOrEqual(280)
    expect(hit.contactTime).toBeGreaterThan(0)
    expect(hit.contactTime).toBeLessThanOrEqual(1000 / 60)
    expect(hit.contactHold).toBeGreaterThanOrEqual(1000 / 60)
    expect(hit.transformAtContactEnd).toBe(hit.transformAtContact)
    expect(hit.transformAtContact).not.toBe(hit.transformAtRest)
  }
  await expect(strike).toBeFocused()
  expect(await buttonBox()).toEqual(originalBox)
  await expect(strike).toHaveAttribute('data-struck', 'false')
})

test('reduced motion settles the wooden fish and keeps muted activations usable @wooden-fish-motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await observeFishMotion(page)
  await page.goto(route)
  const { strike, mute, count } = instrument(page)
  await mute.click()
  await strike.click()
  await expect(count).toHaveText(/Strikes\s*1$/u)
  expect(await page.evaluate(() => (window as unknown as FishMotionWindow).fishMotion)).toHaveLength(1)

  await page.emulateMedia({ reducedMotion: 'reduce' })
  const art = strike.locator('.wooden-fish-art')
  await expect.poll(() => art.evaluate(element => element.getAnimations({ subtree: true }).length)).toBe(0)
  await expect(strike).toHaveAttribute('data-struck', 'false')
  await strike.click()
  await expect(count).toHaveText(/Strikes\s*2$/u)
  expect(await page.evaluate(() => (window as unknown as FishMotionWindow).fishMotion)).toHaveLength(1)
})

for (const localePath of ['/others/', '/zh-hk/others/', '/en/others/']) {
  test(localePath + ' keeps the fish body centered in its single column @wooden-fish-motion', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(localePath)
    const section = page.locator('#wooden-fish')
    await expect(section.locator('.wooden-fish-strike')).toBeEnabled()
    for (const size of [{ width: 1440, height: 900 }, { width: 1366, height: 640 }, { width: 390, height: 844 }, { width: 320, height: 720 }]) {
      await page.setViewportSize(size)
      const layout = await section.evaluate((root) => {
        const rect = (selector: string) => root.querySelector(selector)!.getBoundingClientRect()
        const region = root.getBoundingClientRect()
        const card = rect('.wooden-fish-card')
        const body = rect('.wooden-fish-body')
        const title = rect('.wooden-fish-title')
        const strike = rect('.wooden-fish-strike')
        const controls = rect('.wooden-fish-controls')
        const notice = rect('.wooden-fish-notice')
        const centre = (bounds: DOMRect) => (bounds.left + bounds.right) / 2
        return {
          cardOffset: Math.abs(centre(card) - centre(region)),
          bodyOffset: Math.abs(centre(body) - centre(region)),
          column: title.bottom <= strike.top && strike.bottom <= controls.top && controls.bottom <= notice.top,
          documentWidth: document.documentElement.scrollWidth
        }
      })
      expect(layout.cardOffset).toBeLessThanOrEqual(1)
      expect(layout.bodyOffset).toBeLessThanOrEqual(4)
      expect(layout.column).toBe(true)
      expect(layout.documentWidth).toBeLessThanOrEqual(size.width)
    }
  })
}

test('three-digit counts keep the fish in the same place on a narrow screen @wooden-fish-motion', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(route + '#wooden-fish')
  const { strike, mute, count } = instrument(page)
  const body = strike.locator('.wooden-fish-body')
  await mute.click()
  await strike.focus()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const originalBox = await body.boundingBox()
  for (let hit = 0; hit < 100; hit++) await page.keyboard.press('Enter')
  await expect(count).toHaveText(/Strikes\s*100$/u)
  expect(await body.boundingBox()).toEqual(originalBox)
  await expect(strike).toBeFocused()
})

test('mute keeps the count and suppresses sound until the next unmuted hit @wooden-fish-input', async ({ page }) => {
  await observeWoodenFishAudio(page)
  await page.goto(route)
  const { strike, count, mute } = instrument(page)
  await expect(mute).toHaveAttribute('aria-pressed', 'false')
  await mute.click()
  await expect(mute).toHaveAttribute('aria-pressed', 'true')
  await strike.click()
  await expect(count).toHaveText(/Strikes\s*1$/u)
  expect((await audioEvidence(page)).constructors).toEqual([])

  await mute.click()
  await expect(mute).toHaveAttribute('aria-pressed', 'false')
  expect((await audioEvidence(page)).starts).toEqual([])
  await strike.click()
  await expect(count).toHaveText(/Strikes\s*2$/u)
  const { supported } = await audioEvidence(page)
  if (supported) await expect.poll(async () => (await audioEvidence(page)).starts.length).toBe(1)
})

test('reloading restores the initial strike count and mute state', async ({ page }) => {
  await page.goto(route)
  const { strike, count, mute } = instrument(page)
  await mute.click()
  await strike.click()
  await expect(count).toHaveText(/Strikes\s*1$/u)
  await expect(mute).toHaveAttribute('aria-pressed', 'true')

  await page.reload()
  await expect(strike).toBeEnabled()
  await expect(count).toHaveText(/Strikes\s*0$/u)
  await expect(mute).toHaveAttribute('aria-pressed', 'false')
})

test('the loaded wooden fish works offline and leaves browser storage unchanged', async ({ page, context }) => {
  await observeWoodenFishAudio(page)
  await page.goto(route)
  const { strike, count } = instrument(page)
  await expect(strike).toBeEnabled()
  await page.evaluate(() => document.fonts.ready.then(() => undefined))
  const storedValues = () => page.evaluate(() => [Object.entries(localStorage), Object.entries(sessionStorage)])
  const initialStorage = await storedValues()
  const network: string[] = []
  page.on('request', request => {
    if (['fetch', 'xhr', 'media'].includes(request.resourceType())) network.push(request.url())
  })
  await context.setOffline(true)
  await strike.click()
  await expect(count).toHaveText(/Strikes\s*1$/u)
  const { supported } = await audioEvidence(page)
  if (supported) await expect.poll(async () => (await audioEvidence(page)).starts.length).toBe(1)
  expect(await storedValues()).toEqual(initialStorage)
  expect(network).toEqual([])
})

test('audio unavailable keeps the controls usable under reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
  await page.addInitScript(() => {
    for (const name of ['AudioContext', 'webkitAudioContext']) {
      Object.defineProperty(window, name, { configurable: true, value: undefined })
    }
  })
  await page.goto(route)
  const { fish, strike, count, mute, unavailable } = instrument(page)
  await expect(strike).toBeEnabled()
  await strike.focus()
  await page.keyboard.press('Enter')

  await expect(count).toHaveText(/Strikes\s*1$/u)
  await expect(unavailable).toBeVisible()
  await expect(strike).toBeFocused()
  await expect(fish.locator('.wooden-fish-art')).toHaveCSS('transform', 'none')
  for (const control of [strike, mute]) {
    const bounds = await control.boundingBox()
    expect(bounds?.width).toBeGreaterThanOrEqual(44)
    expect(bounds?.height).toBeGreaterThanOrEqual(44)
  }
})

test('a blocked resume expires and a fresh strike can recover @wooden-fish-resume-window', async ({ page }) => {
  await page.addInitScript(() => {
    const probe: BlockedAudioWindow['blockedWoodenFish'] = { starts: 0 }
    const instrumented = window as unknown as BlockedAudioWindow
    instrumented.blockedWoodenFish = probe
    class BlockedAudioContext extends EventTarget {
      state: AudioContextState = 'interrupted'
      sampleRate = 48000
      destination = {}

      resume() {
        return new Promise<void>(resolve => {
          probe.release = () => {
            this.state = 'running'
            this.dispatchEvent(new Event('statechange'))
            resolve()
          }
        })
      }

      createBuffer(_channels: number, length: number) { return { getChannelData: () => new Float32Array(length) } }
      createBufferSource() { return { connect() {}, start() { probe.starts += 1 }, disconnect() {} } }
    }
    Object.defineProperty(window, 'AudioContext', { configurable: true, value: BlockedAudioContext })
  })

  await page.goto(route)
  const { strike, count, unavailable } = instrument(page)
  await strike.click()
  await expect(count).toHaveText(/Strikes\s*1$/u)
  await expect(unavailable).toBeVisible()

  const lateStarts = await page.evaluate(async () => {
    const probe = (window as unknown as BlockedAudioWindow).blockedWoodenFish
    probe.release?.()
    await Promise.resolve()
    return probe.starts
  })
  expect(lateStarts).toBe(0)

  await strike.click()
  await expect(count).toHaveText(/Strikes\s*2$/u)
  await expect(unavailable).toBeHidden()
  expect(await page.evaluate(() => (window as unknown as BlockedAudioWindow).blockedWoodenFish.starts)).toBe(1)
})

test.describe('prerendered wooden fish', () => {
  test.use({ javaScriptEnabled: false })

  for (const [path, title, hit, mute, message] of [
    ['/others/', '电子木鱼', '敲击木鱼', '静音', '启用 JavaScript 后可敲击木鱼并计数。'],
    ['/zh-hk/others/', '電子木魚', '敲擊木魚', '靜音', '啟用 JavaScript 後可敲擊木魚並計數。'],
    [route, 'Wooden fish', 'Strike the wooden fish', 'Mute', 'Enable JavaScript to strike the wooden fish and count each hit.']
  ] as const) {
    test(`preserves the art, initial count and disabled controls without JS on ${path}`, async ({ page }) => {
      await page.goto(path)
      const fish = page.getByRole('region', { name: title })
      await expect(fish.getByRole('heading', { name: title })).toBeVisible()
      await expect(fish.locator('.wooden-fish-art')).toBeVisible()
      await expect(fish.getByRole('status')).toHaveText(/0$/u)
      await expect(fish.getByRole('button', { name: hit })).toBeDisabled()
      await expect(fish.getByRole('button', { name: mute })).toBeDisabled()
      await expect(fish.getByText(message)).toBeVisible()
    })
  }
})
