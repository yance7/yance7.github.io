import { expect, test, type Page } from '@playwright/test'
import { citationExpectations } from '../fixtures/research-citations'
import { waitForHydration } from './helpers/hydration'

const routes = [
  { name: 'zh-CN', path: '/research/' },
  { name: 'zh-HK', path: '/zh-hk/research/' },
  { name: 'en', path: '/en/research/' }
] as const

test('research reading state preserves the revealed timeline geometry', async ({ page }) => {
  await page.goto('/research/')
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
  await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', 'ready')
  const item = page.locator('#fishfreshnet-v1')
  await item.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(item).toHaveAttribute('data-reading-state', 'current')
  await expect(item).toHaveClass(/reveal/)
  await expect(item).toHaveClass(/revealed/)
  await expect(item).toHaveCSS('transform', 'none')
  await page.locator('#fresheye').evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(item).toHaveAttribute('data-reading-state', 'idle')
  await expect(item).toHaveClass(/revealed/)
  await expect(item).toHaveCSS('transform', 'none')
})

test('research citation disclosure follows Tab order and returns focus on Escape', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/en/research/')

  const item = page.locator('#fishfreshnet-v1')
  const trigger = item.getByRole('button', { name: 'Copy citation' })
  const formats = item.getByRole('group', { name: 'Copy citation' })
  const paperLink = item.getByRole('link', { name: /Read paper/ })
  await expect(trigger).toBeEnabled()
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  await item.locator('.tl-actions').evaluate(actions => {
    // An explicit destination follows the native links, which WebKit may skip with Tab.
    const field = document.createElement('input')
    field.setAttribute('aria-label', 'Next field after citation actions')
    actions.appendChild(field)
  })
  await item.locator('.tl-method > summary').focus()
  await page.keyboard.press('Tab')
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Tab')
  const nextTabTarget = await page.evaluateHandle(() => document.activeElement)
  await expect(trigger).not.toBeFocused()
  await trigger.focus()

  await page.keyboard.press('Enter')
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(formats.getByRole('button', { name: 'APA 7' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(formats).toBeHidden()
  await expect(trigger).toBeFocused()

  await page.keyboard.press('Space')
  for (const { label } of citationExpectations[0].formats) {
    await page.keyboard.press('Tab')
    await expect(formats.getByRole('button', { name: label, exact: true })).toBeFocused()
  }
  await page.keyboard.press('Tab')
  await expect.poll(() => page.evaluate(target => target === document.activeElement, nextTabTarget)).toBe(true)
  await expect(formats).toBeHidden()
  await paperLink.focus()
  await expect(paperLink).toBeFocused()
})

const viewports = [
  { name: 'narrow', width: 320, height: 844 },
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1024, height: 768 },
  { name: 'wide', width: 1280, height: 900 },
  { name: 'large', width: 1440, height: 1000 }
] as const

type Rect = { bottom: number; height: number; left: number; right: number; top: number; width: number }

async function expectResearchReady(page: Page, path: string, width: number, height: number) {
  await page.setViewportSize({ width, height })
  await page.goto(path)
  await expect(page.locator('.site-shell')).toHaveAttribute('data-page-load-state', 'ready')
}

for (const route of routes) {
  test(`research tablet date ranges fit their timeline column: ${route.name} @research-dates`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await expectResearchReady(page, route.path, 641, 1194)
    await expect(page.locator('html')).toHaveAttribute('data-fonts-ready', /^(ready|fallback)$/)
    await page.evaluate(() => document.fonts.ready.then(() => undefined))
    const dates = page.locator('.timeline-track .tl-date')
    await expect(dates.first()).toBeVisible()

    for (const width of [641, 768, 834, 900]) {
      await page.setViewportSize({ width, height: 1194 })
      const bounds = await dates.evaluateAll(elements => elements.map(element => {
        const text = document.createRange()
        text.selectNodeContents(element)
        const column = element.closest<HTMLElement>('.tl-side')!.getBoundingClientRect()
        return { date: element.textContent, columnLeft: column.left, columnRight: column.right,
          lines: [...text.getClientRects()].map(rect => ({ left: rect.left, right: rect.right })) }
      }))
      for (const date of bounds) {
        expect(date.lines.length).toBeGreaterThan(0)
        for (const line of date.lines) {
          const label = `${width}px ${date.date}`
          expect(line.left, label).toBeGreaterThanOrEqual(date.columnLeft - .5)
          expect(line.right, label).toBeLessThanOrEqual(date.columnRight + .5)
        }
      }
    }
  })
}

for (const route of routes) {
  for (const viewport of viewports) {
    test(`Research content balances its available width: ${route.name} ${viewport.name}`, async ({ page }) => {
      await expectResearchReady(page, route.path, viewport.width, viewport.height)

      const geometry = await page.evaluate(() => {
        const overlaps = (left: Rect, right: Rect) => (
          left.left < right.right - .5
          && right.left < left.right - .5
          && left.top < right.bottom - .5
          && right.top < left.bottom - .5
        )
        const toRect = (element: Element): Rect => {
          const { bottom, height, left, right, top, width } = element.getBoundingClientRect()
          return { bottom, height, left, right, top, width }
        }
        const measureSurface = (selector: string) => {
          const surface = document.querySelector<HTMLElement>(selector)
          const content = surface?.closest<HTMLElement>('.content')
          if (!surface || !content) throw new Error(`${selector} is missing its content section`)

          const contentRect = toRect(content)
          const contentStyle = getComputedStyle(content)
          const paddingLeft = Number.parseFloat(contentStyle.paddingLeft)
          const paddingRight = Number.parseFloat(contentStyle.paddingRight)
          const contentLeft = contentRect.left + paddingLeft
          const contentRight = contentRect.right - paddingRight
          const rect = toRect(surface)

          return {
            availableWidth: contentRight - contentLeft,
            leftGap: rect.left - contentLeft,
            rect,
            rightGap: contentRight - rect.right,
            scrollOverflow: surface.scrollWidth - surface.clientWidth
          }
        }
        const timeline = document.querySelector<HTMLElement>('.timeline-track')
        const rail = document.querySelector<HTMLElement>('.tl-rail')
        const toolchain = document.querySelector<HTMLElement>('.toolchain-panel')
        if (!timeline || !rail || !toolchain) throw new Error('Research layout primitives are missing')

        const visibleRect = (element: Element | null) => {
          if (!element) return null
          const style = getComputedStyle(element)
          const rect = toRect(element)
          return style.display === 'none' || style.visibility === 'hidden' || rect.width === 0 || rect.height === 0
            ? null
            : rect
        }
        const railRect = toRect(rail)
        const timelineItems = [...document.querySelectorAll<HTMLElement>('.tl-item')].map((item) => {
          const date = visibleRect(item.querySelector('.tl-date'))
          const node = visibleRect(item.querySelector('.tl-node'))
          const body = visibleRect(item.querySelector('.tl-body'))
          const textRects = [...item.querySelectorAll<HTMLElement>('.tl-tag, .tl-body h3, .tl-body > p')]
            .map((element) => visibleRect(element))
            .filter((rect): rect is Rect => rect !== null)

          return {
            date,
            dateBodyOverlap: date && body ? overlaps(date, body) : false,
            node,
            nodeBodyOverlap: node && body ? overlaps(node, body) : false,
            railTextOverlap: textRects.some((rect) => overlaps(railRect, rect))
          }
        })

        const panelFlow = toolchain.querySelector<HTMLElement>('.toolchain-flow')
        const groupOverflows = [...toolchain.querySelectorAll<HTMLElement>('.toolchain-group')]
          .map((group) => group.scrollWidth - group.clientWidth)

        return {
          documentWidth: document.documentElement.scrollWidth,
          timeline: measureSurface('.timeline-track'),
          timelineItems,
          toolchain: {
            ...measureSurface('.toolchain-panel'),
            flowOverflow: panelFlow ? panelFlow.scrollWidth - panelFlow.clientWidth : Number.POSITIVE_INFINITY,
            groupOverflows,
            panelHeight: toRect(toolchain).height
          },
          viewportWidth: window.innerWidth,
          paragraphWidths: [...document.querySelectorAll<HTMLElement>('.page-research p')]
            .map((paragraph) => toRect(paragraph).width)
        }
      })

      for (const surface of [geometry.timeline, geometry.toolchain]) {
        expect(surface.rect.width).toBeGreaterThanOrEqual(surface.availableWidth * .98)
        expect(Math.abs(surface.leftGap - surface.rightGap)).toBeLessThanOrEqual(8)
        expect(surface.scrollOverflow).toBeLessThanOrEqual(1)
      }

      expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.viewportWidth + 1)
      expect(geometry.paragraphWidths.every((width) => width <= 701)).toBe(true)
      expect(geometry.timelineItems.every((item) => (
        !item.dateBodyOverlap && !item.nodeBodyOverlap && !item.railTextOverlap
      ))).toBe(true)
      expect(geometry.toolchain.flowOverflow).toBeLessThanOrEqual(1)
      expect(geometry.toolchain.groupOverflows.every((overflow) => overflow <= 1)).toBe(true)
      expect(geometry.toolchain.panelHeight).toBeLessThan(2400)
    })
  }
}

test.describe('research citations pasted from the browser clipboard', () => {
  test.describe.configure({ mode: 'serial' })

  for (const { id, formats } of citationExpectations) {
    test('pastes all five citation formats exactly for ' + id, async ({ page, context, browserName }) => {
      test.skip(browserName !== 'chromium', 'Playwright grants clipboard permissions in this project on Chromium')
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.goto('/en/research/')
      const item = page.locator('#' + id)
      const trigger = item.getByRole('button', { name: 'Copy citation' })
      const choices = item.getByRole('group', { name: 'Copy citation' })
      const status = item.getByRole('status')
      await expect(trigger).toBeEnabled()
      await page.evaluate(() => {
        const field = document.createElement('textarea')
        field.setAttribute('aria-label', 'Verify pasted citation')
        field.style.position = 'fixed'
        field.style.insetInlineEnd = '12px'
        field.style.insetBlockEnd = '12px'
        field.addEventListener('paste', event => {
          const html = event.clipboardData?.getData('text/html') ?? ''
          const fragment = new DOMParser().parseFromString(html, 'text/html')
          field.dataset.italic = [...fragment.querySelectorAll('i, em')].map(element => element.textContent).join('')
        })
        document.body.appendChild(field)
      })
      const pasteField = page.getByRole('textbox', { name: 'Verify pasted citation' })

      for (const format of formats) {
        await trigger.click()
        await choices.getByRole('button', { name: format.label, exact: true }).click()
        await expect(choices).toBeHidden()
        await expect(trigger).toBeFocused()
        await expect(status).toHaveText('Copied')
        await expect(status).toHaveAttribute('aria-live', 'polite')
        await pasteField.fill('')
        await page.keyboard.press('ControlOrMeta+V')
        await expect(pasteField, format.label).toHaveValue(format.text)
        if ('italic' in format) await expect(pasteField).toHaveAttribute('data-italic', format.italic)
      }
    })
  }
})

test('research citation disclosure leaves focus on an outside pointer target', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/en/research/')
  const paper = page.locator('#corn-growth')
  const trigger = paper.getByRole('button', { name: 'Copy citation' })
  const formats = paper.getByRole('group', { name: 'Copy citation' })
  await expect(trigger).toBeEnabled()
  await page.evaluate(() => {
    const target = document.createElement('input')
    target.setAttribute('aria-label', 'Outside citation control')
    target.style.cssText = 'position: fixed; inset-inline-end: 12px; inset-block-end: 12px; z-index: 100'
    document.body.appendChild(target)
  })
  const outside = page.getByRole('textbox', { name: 'Outside citation control' })
  await trigger.click()
  await expect(formats).toBeVisible()
  await outside.click()
  await expect(formats).toBeHidden()
  await expect(outside).toBeFocused()
})

test('research citation copy guards both papers until the pending fallback completes', async ({ page }) => {
  type ClipboardState = Window & {
    pendingCitation?: { attempted: string[]; written: string[]; rejectFirst: () => void }
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.addInitScript(() => {
    const trace = {
      attempted: [] as string[],
      written: [] as string[],
      rejectFirst: () => {}
    }
    const clipboardWindow = window as ClipboardState
    clipboardWindow.pendingCitation = trace
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          trace.attempted.push(text)
          if (trace.attempted.length === 1) {
            return new Promise<void>((_resolve, reject) => {
              trace.rejectFirst = () => reject(new DOMException('Clipboard permission denied', 'NotAllowedError'))
            })
          }
          trace.written.push(text)
          return Promise.resolve()
        }
      }
    })
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: (command: string) => {
        const field = document.querySelector('textarea')
        if (command !== 'copy' || !field) return false
        trace.written.push(field.value)
        return true
      }
    })
  })

  await page.goto('/en/research/')
  const [fish, maize] = citationExpectations
  const first = page.locator('#' + fish.id)
  const second = page.locator('#' + maize.id)
  const triggerName = { name: 'Copy citation' }
  const fishTrigger = first.getByRole('button', triggerName)
  const maizeTrigger = second.getByRole('button', triggerName)
  const maizeFormats = second.getByRole('group', triggerName)
  const clipboard = () => page.evaluate(() => {
    const { attempted, written } = (window as ClipboardState).pendingCitation!
    return { attempted, written }
  })
  const fishBibTeX = fish.formats.find(format => format.label === 'BibTeX')!.text
  const maizeBibTeX = maize.formats.find(format => format.label === 'BibTeX')!.text

  await fishTrigger.click()
  await first.getByRole('group', triggerName).getByRole('button', { name: 'BibTeX' }).click()
  await expect(first.getByRole('status')).toHaveText('Copying…')
  await expect(second.getByRole('link', { name: /Read paper/ })).toBeEnabled()
  await maizeTrigger.focus()
  await page.keyboard.press('Enter')
  await expect(maizeFormats).toBeHidden()
  await expect(maizeTrigger).toHaveAttribute('aria-disabled', 'true')
  expect(await clipboard()).toEqual({ attempted: [fishBibTeX], written: [] })

  await page.evaluate(() => (window as ClipboardState).pendingCitation!.rejectFirst())
  await expect(first.getByRole('status')).toHaveText('Copied')
  await expect(maizeTrigger).toBeFocused()
  await maizeTrigger.click()
  await maizeFormats.getByRole('button', { name: 'BibTeX' }).click()
  await expect(second.getByRole('status')).toHaveText('Copied')
  expect(await clipboard()).toEqual({
    attempted: [fishBibTeX, maizeBibTeX],
    written: [fishBibTeX, maizeBibTeX]
  })
})

async function researchActionGeometry(page: Page, id: string) {
  return page.locator('#' + id).evaluate(item => {
    const origin = item.getBoundingClientRect()
    return [...item.querySelectorAll('.tl-actions > a, .copy-citation')].map(element => {
      const box = element.getBoundingClientRect()
      return { left: box.left - origin.left, top: box.top - origin.top, width: box.width, height: box.height }
    })
  })
}

for (const width of [320, 1440]) {
  test('research citation panel fits the lower viewport edge at ' + width + 'px', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: { writeText: async () => undefined }
      })
    })
    await expectResearchReady(page, '/en/research/', width, 480)
    const item = page.locator('#corn-growth')
    const trigger = item.getByRole('button', { name: 'Copy citation' })
    const formats = item.getByRole('group', { name: 'Copy citation' })
    await expect(trigger).toBeEnabled()
    await page.evaluate(() => document.fonts.ready)
    await trigger.evaluate(button => {
      window.scrollBy({ top: button.getBoundingClientRect().bottom - window.innerHeight + 24, behavior: 'instant' })
    })
    const before = await researchActionGeometry(page, 'corn-growth')

    await trigger.click()
    await expect(formats).toBeVisible()
    const geometry = await formats.evaluate((element) => {
      const panel = element.getBoundingClientRect()
      const anchor = element.parentElement!.querySelector('button')!.getBoundingClientRect()
      return {
        left: panel.left,
        right: panel.right,
        top: panel.top,
        bottom: panel.bottom,
        anchorTop: anchor.top,
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: document.documentElement.clientWidth
      }
    })
    expect(geometry.left).toBeGreaterThanOrEqual(0)
    expect(geometry.top).toBeGreaterThanOrEqual(0)
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewportWidth)
    expect(geometry.bottom).toBeLessThan(geometry.anchorTop)
    expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.viewportWidth)
    expect(await researchActionGeometry(page, 'corn-growth')).toEqual(before)

    await formats.getByRole('button', { name: 'BibTeX' }).click()
    await expect(item.getByRole('status')).toHaveText('Copied')
    await expect(trigger).toBeFocused()
    expect(await researchActionGeometry(page, 'corn-growth')).toEqual(before)
  })
}

test('research citation panel stays visible under the sticky header while scrolling', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectResearchReady(page, '/en/research/', 390, 520)
  const item = page.locator('#corn-growth')
  const trigger = item.getByRole('button', { name: 'Copy citation' })
  const formats = item.getByRole('group', { name: 'Copy citation' })
  const first = formats.getByRole('button', { name: 'APA 7' })
  await expect(trigger).toBeEnabled()
  await page.evaluate(() => document.fonts.ready)
  await trigger.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await trigger.click()
  await page.keyboard.press('Tab')
  await expect(first).toBeFocused()
  await expect(first).toBeInViewport({ ratio: 1 })

  for (const triggerBottom of [12, -96]) {
    await trigger.evaluate((button, target) => {
      window.scrollBy({ top: button.getBoundingClientRect().bottom - target, behavior: 'instant' })
    }, triggerBottom)
    await expect.poll(() => trigger.evaluate(button => button.getBoundingClientRect().bottom)).toBeLessThanOrEqual(triggerBottom + 1)
    await expect.poll(() => first.evaluate(option => {
      const header = document.querySelector('.site-nav')!.getBoundingClientRect()
      const panel = option.parentElement!.getBoundingClientRect()
      const box = option.getBoundingClientRect()
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return {
        panelBelowHeader: panel.top >= header.bottom,
        optionInsideViewport: box.bottom <= window.innerHeight,
        optionReceivesPointer: option.contains(hit)
      }
    })).toEqual({ panelBelowHeader: true, optionInsideViewport: true, optionReceivesPointer: true })
    await expect(first).toBeFocused()
  }

  await page.keyboard.press('Escape')
  await expect(formats).toBeHidden()
  await expect(trigger).toBeFocused()
})

test('research citation panel opens from its trigger edge and settles on a live reduced-motion switch', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.addInitScript(() => {
    // Keep the real entrance in progress until the test changes the preference.
    document.addEventListener('animationstart', event => {
      if (event.animationName !== 'citation-appear' || !(event.target instanceof HTMLElement)) return
      const animation = event.target.getAnimations().find(effect => (effect as CSSAnimation).animationName === event.animationName)
      if (!animation) return
      animation.pause()
      animation.currentTime = 80
    })
  })
  await expectResearchReady(page, '/en/research/', 390, 540)
  await page.evaluate(() => document.fonts.ready)
  const paper = page.locator('#corn-growth')
  const trigger = paper.getByRole('button', { name: 'Copy citation' })
  const formats = paper.getByRole('group', { name: 'Copy citation' })
  await trigger.evaluate(button => button.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(paper).toHaveClass(/\brevealed\b/u)
  await expect(paper).toHaveCSS('transform', 'none')
  await trigger.focus()
  await trigger.evaluate(button => {
    window.scrollBy({ top: button.getBoundingClientRect().bottom - innerHeight + 30, behavior: 'instant' })
  })
  await expect.poll(() => trigger.evaluate(button => Math.abs(innerHeight - button.getBoundingClientRect().bottom - 30))).toBeLessThanOrEqual(1)
  await page.keyboard.press('Enter')
  await expect(formats).toHaveAttribute('data-placement', 'above')
  const motion = await formats.evaluate(element => {
    const style = getComputedStyle(element)
    return { name: style.animationName, duration: Number.parseFloat(style.animationDuration) * 1000,
      origin: Number.parseFloat(style.transformOrigin.split(' ')[1]!), height: element.clientHeight }
  })
  expect(motion.name).not.toBe('none')
  expect(motion.duration).toBeGreaterThanOrEqual(160)
  expect(motion.duration).toBeLessThanOrEqual(220)
  expect(motion.origin).toBeGreaterThanOrEqual(motion.height)
  await page.keyboard.press('Tab')
  const option = formats.getByRole('button', { name: 'APA 7' })
  await expect(option).toBeFocused()
  await expect(formats).not.toHaveCSS('transform', 'none')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect(formats).toHaveCSS('animation-name', 'none')
  await expect(formats).toHaveCSS('transform', 'none')
  await expect(option).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(formats).toBeHidden()
  await expect(trigger).toBeFocused()
})

test.describe('research citation touch controls', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } })

  test('opens a localized group and selects a format from touch', async ({ page, browserName }) => {
    test.skip(browserName === 'firefox', 'Playwright does not emulate touch in Firefox')
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: { writeText: async () => undefined }
      })
    })
    await page.goto('/zh-hk/research/')
    const item = page.locator('#corn-growth')
    const trigger = item.getByRole('button', { name: '複製引用' })
    const choices = item.getByRole('group', { name: '複製引用' })
    await expect(trigger).toBeEnabled()
    await trigger.tap()
    await expect(choices.getByRole('button')).toHaveCount(5)
    const target = choices.getByRole('button', { name: 'GB/T 7714-2025' })
    expect(await target.evaluate(button => button.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44)
    await target.tap()
    await expect(choices).toBeHidden()
    await expect(item.getByRole('status')).toHaveText('已複製')
    await expect(trigger).toBeFocused()
  })
})

test('Research mobile methodology disclosure remains explicit after layout balancing', async ({ page }) => {
  await expectResearchReady(page, '/research/', 390, 844)
  await waitForHydration(page)

  const toggle = page.locator('.method-toggle').first()
  const disclosureId = await toggle.getAttribute('aria-controls')
  const disclosure = page.locator(`#${disclosureId}`)
  const details = page.locator('.tl-method').first()
  await expect(details).not.toHaveAttribute('open')
  await expect(disclosure).not.toHaveClass(/open/)

  await toggle.click()
  await expect(details).toHaveAttribute('open', '')
  await expect(disclosure).toHaveClass(/open/)
  await expect(disclosure).toBeVisible()
})
