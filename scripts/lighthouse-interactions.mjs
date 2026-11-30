import { existsSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import puppeteer from 'puppeteer-core'
import { startFlow } from 'lighthouse'

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))
const PORT = Number(process.env.PLAYWRIGHT_PORT ?? 4174)
const BASE_URL = `http://127.0.0.1:${PORT}`
const INP_BUDGET = 200

async function runHonorScopeFilter(page) {
  const selector = '[data-honor-filter="international"]'
  const expectedCount = Number(await page.$eval(
    `${selector} .filter-count-value`,
    (element) => element.textContent?.trim() ?? '0'
  ))
  if (!Number.isInteger(expectedCount) || expectedCount <= 0) {
    throw new Error(`International honor filter count is unavailable: ${expectedCount}`)
  }
  await page.click(selector)
  await page.waitForFunction((filterSelector, count) => {
    const button = document.querySelector(filterSelector)
    const cards = [...document.querySelectorAll('.honor-card')]
    return button?.getAttribute('aria-pressed') === 'true'
      && cards.length === count
      && cards.every((card) => card.classList.contains('international'))
  }, {}, selector, expectedCount)
}

const scenarios = [
  {
    viewport: 'desktop',
    width: 1440,
    height: 900,
    routes: [
      {
        page: '/',
        interactions: [
          { name: 'theme-toggle', selector: '.theme-orbit', run: (page) => page.click('.theme-orbit') }
        ]
      },
      {
        page: '/honors/',
        interactions: [
          {
            name: 'honor-filter',
            selector: '[data-honor-filter="international"]',
            run: runHonorScopeFilter
          }
        ]
      },
      {
        page: '/concerts/',
        interactions: concertRailInteractions((page, selector) => page.click(selector))
      }
    ]
  },
  {
    viewport: 'mobile',
    width: 390,
    height: 844,
    routes: [
      {
        page: '/',
        interactions: [
          { name: 'theme-toggle', selector: '.theme-orbit', run: (page) => page.click('.theme-orbit') },
          {
            name: 'mobile-menu',
            selector: '.menu-trigger',
            run: async (page) => {
              await page.click('.menu-trigger')
              await page.waitForSelector('.mobile-menu-overlay')
              await page.click('.mobile-menu-close')
              await page.waitForSelector('.mobile-menu-overlay', { hidden: true })
            }
          }
        ]
      },
      {
        page: '/honors/',
        interactions: [
          {
            name: 'honor-filter',
            selector: '[data-honor-filter="international"]',
            run: runHonorScopeFilter
          }
        ]
      },
      {
        page: '/concerts/',
        interactions: concertRailInteractions((page, selector) => page.tap(selector))
      }
    ]
  }
]

function delay(ms) {
  return new Promise((resolveDelay) => setTimeout(resolveDelay, ms))
}

function concertRailInteractions(activate) {
  return ['next', 'previous'].map(direction => {
    const selector = `[data-rail-direction="${direction}"]`
    return {
      name: 'concert-' + direction,
      selector,
      prepare: direction === 'next' ? prepareConcertRail : undefined,
      async run(page) {
        const before = await page.$eval('.concert-current', element => element.dataset.currentConcertId)
        await activate(page, selector)
        await page.waitForFunction(previous => {
          const current = document.querySelector('[data-current-concert-id]')
          const rail = document.querySelector('#concert-archive-rail')
          const poster = rail?.querySelector('[data-centered="true"]')
          if (!current || !rail || !poster || current.dataset.currentConcertId === previous) return false
          const outer = rail.getBoundingClientRect()
          const center = poster.getBoundingClientRect()
          return Math.abs((outer.left + outer.right - center.left - center.right) / 2) <= .5
        }, {}, before)
      }
    }
  })
}

async function prepareConcertRail(page) {
  await page.waitForSelector('.concert-archive-shell[data-rail-ready="true"]')
  const playback = '[data-rail-playback]'
  await page.$eval(playback, element => element.scrollIntoView({ block: 'center' }))
  await page.click(playback)
  await page.waitForSelector('.concert-rail-card[data-centered="true"] .concert-poster[data-poster-state="ready"]')
}

function chromeExecutable() {
  const windows = process.env.ProgramFiles
    ? [
        resolve(process.env.ProgramFiles, 'Google/Chrome/Application/chrome.exe'),
        resolve(process.env.ProgramFiles, 'Microsoft/Edge/Application/msedge.exe')
      ]
    : []
  const candidates = [
    process.env.LIGHTHOUSE_CHROME_PATH,
    process.env.CHROME_PATH,
    chromium.executablePath(),
    process.env.PUPPETEER_EXECUTABLE_PATH,
    ...windows,
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean)

  const exact = candidates.find((candidate) => existsSync(candidate))
  if (exact) return exact

  throw new Error('Chrome executable not found. Set CHROME_PATH before running Lighthouse interactions.')
}

function startPreview() {
  const isWindows = process.platform === 'win32'
  const command = isWindows ? (process.env.ComSpec ?? 'C:\\Windows\\System32\\cmd.exe') : 'npm'
  const args = isWindows
    ? ['/d', '/s', '/c', `npm run preview -- --host 127.0.0.1 --port ${PORT}`]
    : ['run', 'preview', '--', '--host', '127.0.0.1', '--port', String(PORT)]
  return spawn(command, args, {
    cwd: ROOT,
    stdio: 'ignore',
    windowsHide: true,
    env: { ...process.env, BROWSER: 'none' }
  })
}

function stopPreview(preview) {
  if (!preview || preview.killed) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(preview.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true })
    return
  }
  preview.kill('SIGTERM')
}

async function waitForPreview(url, preview) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (preview.exitCode !== null) throw new Error(`Preview exited before becoming ready: ${preview.exitCode}`)
    try {
      const response = await fetch(url)
      if (response.ok) return
    } catch {
      // The preview server is still starting.
    }
    await delay(250)
  }
  throw new Error(`Preview did not become ready at ${url}`)
}

function lighthouseConfig(scenario) {
  const mobile = scenario.viewport === 'mobile'
  return {
    extends: 'lighthouse:default',
    settings: {
      onlyCategories: ['performance'],
      throttlingMethod: 'provided',
      formFactor: mobile ? 'mobile' : 'desktop',
      screenEmulation: {
        mobile,
        width: scenario.width,
        height: scenario.height,
        deviceScaleFactor: mobile ? 2 : 1,
        disabled: false
      }
    }
  }
}

async function measureInteraction(flow, page, interaction) {
  await page.waitForSelector(interaction.selector)
  await interaction.prepare?.(page)
  await flow.startTimespan({ name: `interaction:${interaction.name}` })
  try {
    await interaction.run(page)
    await delay(500)
  } finally {
    await flow.endTimespan()
  }
}

async function runScenario(browser, scenario, route) {
  const page = await browser.newPage()
  await page.setViewport({
    width: scenario.width,
    height: scenario.height,
    deviceScaleFactor: scenario.viewport === 'mobile' ? 2 : 1,
    isMobile: scenario.viewport === 'mobile',
    hasTouch: scenario.viewport === 'mobile'
  })

  const flow = await startFlow(page, {
    name: `${scenario.viewport} ${route.page}`,
    config: lighthouseConfig(scenario),
    flags: { usePassiveGathering: false }
  })
  await flow.navigate(`${BASE_URL}${route.page}`, { name: `navigate:${route.page}` })
  await page.evaluate(() => document.fonts?.ready)
  await delay(1000)
  for (const interaction of route.interactions) {
    await measureInteraction(flow, page, interaction)
  }

  const result = await flow.createFlowResult()
  const failures = []
  for (const step of result.steps.filter(({ name }) => name.startsWith('interaction:'))) {
    const audit = step.lhr.audits['interaction-to-next-paint']
    const value = audit?.numericValue
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      console.log(`[Lighthouse interaction] ${scenario.viewport} ${route.page} ${step.name}: not-applicable (${audit?.scoreDisplayMode ?? 'missing'})`)
      failures.push(`${scenario.viewport} ${route.page} ${step.name} did not produce a numeric INP`)
      continue
    }
    console.log(`[Lighthouse interaction] ${scenario.viewport} ${route.page} ${step.name}: ${value.toFixed(0)} ms`)
    if (value > INP_BUDGET) failures.push(`${scenario.viewport} ${route.page} ${step.name} exceeded ${INP_BUDGET} ms: ${value}`)
  }

  await page.close()
  return failures
}

async function main() {
  const preview = startPreview()
  let browser
  const failures = []
  try {
    await waitForPreview(`${BASE_URL}/`, preview)
    browser = await puppeteer.launch({
      executablePath: chromeExecutable(),
      headless: true,
      userDataDir: mkdtempSync(resolve(tmpdir(), 'yance-lighthouse-interactions-')),
      args: ['--no-sandbox', '--disable-dev-shm-usage']
    })

    for (const scenario of scenarios) {
      for (const route of scenario.routes) {
        failures.push(...await runScenario(browser, scenario, route))
      }
    }
  } finally {
    await browser?.close()
    stopPreview(preview)
  }

  if (failures.length) {
    throw new Error(`Lighthouse interaction budget failed:\n${failures.join('\n')}`)
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
