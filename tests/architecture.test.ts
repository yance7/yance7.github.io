import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { htmlPageEntries, isPageKey, pageEntries, pageRegistry } from '../src/data/pageRegistry'
import { getConcertState } from '../src/data/concerts'
import { createImagePreloader, loadImage, type PreloadImage } from '../src/utils/imagePreload'
import { decodeHashTarget, retryAsync } from '../src/utils/navigation'
import type { YanceButtonSize, YanceButtonVariant } from '../src/components/yanceButtonTypes'

describe('page registry', () => {
  it('derives navigable and HTML page entries from one registry', () => {
    expect(pageEntries.map((entry) => entry.key)).toEqual([
      'home', 'academics', 'honors', 'research', 'works', 'concerts', 'others'
    ])
    expect(htmlPageEntries.map((entry) => entry.htmlName)).toEqual([
      'index', 'academics', 'honors', 'research', 'works', 'concerts', 'others', '404'
    ])
    expect('nav' in pageRegistry.research).toBe(false)
    expect('sections' in pageRegistry.academics).toBe(false)
    expect(pageRegistry.academics.sectionIds).toEqual(['sec-scoreboard', 'sec-ap-archive'])
    expect(pageRegistry.honors.sectionIds).toEqual(['sec-milestones', 'sec-honors-archive'])
    expect(pageRegistry.others.sectionIds).toEqual(['wooden-fish'])
    expect(pageEntries.filter((entry) => entry.key !== 'others').every((entry) => entry.sectionIds.length >= 2)).toBe(true)
    expect(isPageKey('research')).toBe(true)
    expect(isPageKey('missing')).toBe(false)
  })
})

describe('critical rendering contracts', () => {
  it('runs the prerender contract in both WebKit quality-audit projects', () => {
    const qualityWorkflow = readFileSync(resolve(process.cwd(), '.github/workflows/quality.yml'), 'utf8')

    expect(qualityWorkflow).toContain('tests/e2e/prerender.spec.ts --project=webkit-desktop')
    expect(qualityWorkflow).toContain('tests/e2e/prerender.spec.ts --project=webkit-mobile')
  })

  it('installs the locked Python audit tools before production release unit tests', () => {
    const qualityWorkflow = readFileSync(resolve(process.cwd(), '.github/workflows/quality.yml'), 'utf8').replace(/\r\n/g, '\n')
    const readinessStart = qualityWorkflow.indexOf('  release-readiness:')
    const readinessEnd = qualityWorkflow.indexOf('\n  # Branch protection requires', readinessStart)
    const releaseReadiness = qualityWorkflow.slice(readinessStart, readinessEnd)
    const pythonSetup = releaseReadiness.indexOf('      - *audit-python\n')
    const pythonInstall = releaseReadiness.indexOf('      - *audit-python-install\n')
    const unitTests = releaseReadiness.indexOf('run: npm run unit')

    expect(readinessStart).toBeGreaterThanOrEqual(0)
    expect(pythonSetup).toBeGreaterThanOrEqual(0)
    expect(pythonInstall).toBeGreaterThan(pythonSetup)
    expect(unitTests).toBeGreaterThan(pythonInstall)
  })

  it('does not preload locale font styles ahead of the app entry', () => {
    const viteConfig = readFileSync(resolve(process.cwd(), 'config/vite.config.ts'), 'utf8')
    const localizedPages = readFileSync(resolve(process.cwd(), 'scripts/generate-localized-pages.ts'), 'utf8')

    expect(viteConfig).not.toContain('localeFontPreloadPlugin')
    expect(localizedPages).not.toContain('__LOCALE_FONT_STYLESHEET__')
  })

  it('defers the home content chunk until the hero can paint with a bounded fallback', () => {
    const main = readFileSync(resolve(process.cwd(), 'src/main.ts'), 'utf8')
    const app = readFileSync(resolve(process.cwd(), 'src/App.vue'), 'utf8')
    const loaders = readFileSync(resolve(process.cwd(), 'src/pageLoaders.ts'), 'utf8')

    expect(loaders).toContain('export function preloadPage(')
    expect(main).toContain("const hasPrerenderedMarkup = document.body.dataset.rendered === 'ssg' && Boolean(page) && page !== 'concerts'")
    expect(main).toContain('if (!hasPrerenderedMarkup && page !== \'home\') preloadPage(candidate)')
    expect(main.indexOf("if (!hasPrerenderedMarkup && page !== 'home') preloadPage(candidate)"))
      .toBeLessThan(main.indexOf('const initialPage = hasPrerenderedMarkup'))
    expect(app).toContain('const deferHomeContent = isHome && !initialHash && !props.initialPage')
    expect(app).toContain('const pageContentEnabled = ref(!deferHomeContent)')
    expect(app).toContain('<Suspense v-else-if="pageContentEnabled"')
    expect(app).toContain('const HOME_CONTENT_FALLBACK_MS = 2_000')
  })

  it('mounts before starting homepage fonts after hero paint and keeps other fonts idle-scheduled', () => {
    const main = readFileSync(resolve(process.cwd(), 'src/main.ts'), 'utf8').replace(/\r\n/g, '\n')

    expect(main).not.toContain("import './fonts.css'")
    expect(main).toContain("const locale = resolveLocaleFromPath(window.location.pathname)")
    expect(main).toContain("'zh-CN': () => import('./fonts-zh-cn.css')")
    expect(main).toContain("'zh-HK': () => import('./fonts-zh-hk.css')")
    expect(main).toContain("en: () => import('./fonts-en.css')")
    expect(main).not.toContain('loadLocaleFontStylesheet')
    expect(main).not.toContain('data-locale-font-preload')
    expect(main).toContain("document.documentElement.dataset.fontsReady = 'loading'")
    // Readiness outcomes, including a stalled request, are exercised in site-typography.spec.ts.
    const loadFontsStart = main.indexOf('async function loadFonts')
    const loadFontsEnd = main.indexOf('const fontLoadTimeout', loadFontsStart)
    const loadFonts = main.slice(loadFontsStart, loadFontsEnd)
    expect(loadFonts).not.toContain('mountApp()')
    expect(loadFonts).not.toContain('document.fonts.load(')
    expect(main).toContain('function startLoadingFonts() { void loadFonts() }')
    expect(main).toContain('function scheduleFonts()')
    expect(main).toContain('const fontLoadTimeout = 2400')
    expect(main).toContain('idleWindow.requestIdleCallback(startLoadingFonts, { timeout: fontLoadTimeout })')
    expect(main).toContain('window.setTimeout(startLoadingFonts, fontLoadTimeout)')
    const startup = main.slice(main.indexOf('let appMounted'))
    expect(startup).toContain('mountApp()')
    expect(startup).toContain("document.body.dataset.page === 'home' && !initialHash")
    expect(startup).toContain("window.addEventListener('home-hero-photo-ready', startLoadingFonts, { once: true })")
    expect(startup).toContain("document.documentElement.dataset.homeHeroPhotoReady === 'true') startLoadingFonts()")
    expect(startup.indexOf('mountApp()')).toBeLessThan(startup.indexOf("window.addEventListener('home-hero-photo-ready'"))
    expect(startup).toContain('scheduleFonts()')
  })



  it('keeps archive hero copy on its deterministic entrance animation', () => {
    const hero = readFileSync(resolve(process.cwd(), 'src/components/ArchiveHero.vue'), 'utf8')

    expect(hero).toContain('<p class="hero-copy">{{ copy }}</p>')
    expect(hero).not.toContain('<p class="hero-copy" v-reveal')
  })

  it('exposes a settled state for metric count-up surfaces', () => {
    const metric = readFileSync(resolve(process.cwd(), 'src/components/MetricStrip.vue'), 'utf8')

    expect(metric).toContain('data-metrics-ready')
    expect(metric).toContain('metricsReady.value = true')
    expect(metric).toContain('const observedIndexes = new Set<number>()')
    expect(metric).toContain('initialObservationComplete')
    expect(metric).toContain('if (!entry.isIntersecting) return')
  })
})

describe('shared button public contract', () => {
  it('keeps the documented variants and sizes available to callers', () => {
    const buttonTypes = readFileSync(resolve(process.cwd(), 'src/components/yanceButtonTypes.ts'), 'utf8')
    const primitives = readFileSync(resolve(process.cwd(), 'src/styles/primitives.css'), 'utf8')
    const variants = ['primary', 'secondary', 'quiet'] satisfies YanceButtonVariant[]
    const sizes = ['sm', 'md', 'lg', 'icon'] satisfies YanceButtonSize[]

    expect(buttonTypes).not.toContain("'ghost'")
    expect(buttonTypes).not.toContain("'archive'")
    expect(primitives).not.toContain('.y-button--ghost')
    expect(primitives).not.toContain('.y-button--archive')
    expect(variants).toHaveLength(3)
    expect(sizes).toHaveLength(4)
  })
})

describe('motion hierarchy', () => {
  it('does not retain legacy two-pixel control lifts', () => {
    const stylePaths = [
      'src/styles/concerts.css',
      'src/styles/home.css',
      'src/styles/shell.css'
    ]

    for (const stylePath of stylePaths) {
      const styles = readFileSync(resolve(process.cwd(), stylePath), 'utf8')
      expect(styles).not.toContain('translateY(-2px)')
    }
  })
})

describe('concert state snapshots', () => {
  it('derives every time-sensitive value from the supplied page timestamp', () => {
    const before = getConcertState(new Date('2026-08-19T12:00:00+08:00'))
    const after = getConcertState(new Date('2026-08-20T12:00:00+08:00'))

    expect(before.upcoming.some((concert) => concert.id === 'wangsulong-2026-08-19')).toBe(true)
    expect(after.upcoming.some((concert) => concert.id === 'wangsulong-2026-08-19')).toBe(false)
    expect(before.stats.attended + before.stats.upcoming).toBe(before.stats.total)
    expect(after.stats.attended + after.stats.upcoming).toBe(after.stats.total)
  })
})


describe('decoded image loading', () => {
  it('waits for decode and treats decode failures as load failures', async () => {
    let releaseDecode = () => {}
    const image: PreloadImage = {
      src: '',
      decoding: 'auto',
      onload: null,
      onerror: null,
      decode: () => new Promise<void>((resolve) => { releaseDecode = resolve })
    }
    const request = loadImage({ src: '/cover.webp', image })
    image.onload?.(new Event('load'))

    let settled = false
    void request.then(() => { settled = true })
    await Promise.resolve()
    expect(settled).toBe(false)

    releaseDecode()
    expect(await request).toBe(true)

    const failedImage: PreloadImage = {
      src: '',
      decoding: 'auto',
      onload: null,
      onerror: null,
      decode: () => Promise.reject(new Error('decode failed'))
    }
    const failedRequest = loadImage({ src: '/broken.webp', image: failedImage })
    failedImage.onload?.(new Event('load'))
    expect(await failedRequest).toBe(false)
  })

  it('cancels an aborted image request and clears its handlers', async () => {
    const controller = new AbortController()
    const image: PreloadImage = { src: '', decoding: 'auto', onload: null, onerror: null }
    const request = loadImage({ src: '/stale.webp', image, signal: controller.signal })

    controller.abort()

    expect(await request).toBe(false)
    expect(image.onload).toBeNull()
    expect(image.onerror).toBeNull()
    expect(image.src).toBe('')
  })

  it('can disable the same-format srcset retry when the caller has a real format fallback', async () => {
    const image: PreloadImage = { src: '', srcset: '', sizes: '', decoding: 'auto', onload: null, onerror: null }
    const request = loadImage({
      src: '/hero-01-640.webp',
      srcset: '/hero-01-640.webp 640w, /hero-01-1280.webp 1280w',
      sizes: '100vw',
      retrySrcsetWithDirectSource: false,
      image
    })

    image.onerror?.(new Event('error'))

    expect(await request).toBe(false)
    expect(image.src).toBe('/hero-01-640.webp')
    expect(image.srcset).toContain('1280w')
  })
})

describe('image preloader', () => {
  it('owns pending and loaded state so callers cannot omit deduplication state', async () => {
    const images: PreloadImage[] = []
    const preloader = createImagePreloader({
      createImage: () => {
        const image: PreloadImage = { src: '', decoding: 'auto', onload: null, onerror: null }
        images.push(image)
        return image
      }
    })

    expect(preloader.preload('/poster.jpg')).toBe(true)
    expect(preloader.preload('/poster.jpg')).toBe(false)
    images[0]?.onerror?.(new Event('error'))
    await Promise.resolve()
    expect(preloader.preload('/poster.jpg')).toBe(true)
    images[1]?.onload?.(new Event('load'))
    await Promise.resolve()
    expect(preloader.isLoaded('/poster.jpg')).toBe(true)
    expect(preloader.preload('/poster.jpg')).toBe(false)
  })

  it('settles an image timeout and clears the pending request', async () => {
    vi.useFakeTimers()
    try {
      const image: PreloadImage = { src: '', decoding: 'auto', onload: null, onerror: null }
      const controller = createImagePreloader(
        { createImage: () => image },
        { timeoutMs: 20 }
      )

      expect(controller.preload('/slow-poster.jpg')).toBe(true)
      expect(controller.isPending('/slow-poster.jpg')).toBe(true)
      await vi.advanceTimersByTimeAsync(19)
      expect(controller.isPending('/slow-poster.jpg')).toBe(true)

      await vi.advanceTimersByTimeAsync(1)

      expect(controller.isPending('/slow-poster.jpg')).toBe(false)
      expect(controller.isLoaded('/slow-poster.jpg')).toBe(false)
      expect(image.onload).toBeNull()
      expect(image.onerror).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('navigation failure paths', () => {
  it('does not throw for malformed hash encoding', () => {
    expect(decodeHashTarget('#works')).toBe('works')
    expect(decodeHashTarget('#bad%')).toBeNull()
    expect(decodeHashTarget('#')).toBeNull()
  })

  it('retries async imports a bounded number of times', async () => {
    let attempts = 0
    const value = await retryAsync(async () => {
      attempts += 1
      if (attempts < 3) throw new Error('chunk unavailable')
      return 'loaded'
    }, { retries: 2, delayMs: 0 })

    expect(value).toBe('loaded')
    expect(attempts).toBe(3)
  })
})

describe('page stylesheet boundaries', () => {
  it('keeps the global entry limited to shared and responsive styles', () => {
    const globalStyles = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8')

    expect(globalStyles).toContain("@import './styles/components.css';")
    expect(globalStyles).toContain("@import './styles/responsive.css';")
    expect(globalStyles).not.toMatch(/content\.css|media\.css|works\.css/)
  })

  it('loads each page stylesheet from its async page component', () => {
    const pageStyles = {
      HomePage: readFileSync(resolve(process.cwd(), 'src/pages/HomePage.vue'), 'utf8'),
      AcademicsPage: readFileSync(resolve(process.cwd(), 'src/pages/AcademicsPage.vue'), 'utf8'),
      HonorsPage: readFileSync(resolve(process.cwd(), 'src/pages/HonorsPage.vue'), 'utf8'),
      ResearchPage: readFileSync(resolve(process.cwd(), 'src/pages/ResearchPage.vue'), 'utf8'),
      WorksPage: readFileSync(resolve(process.cwd(), 'src/pages/WorksPage.vue'), 'utf8'),
      ConcertsPage: readFileSync(resolve(process.cwd(), 'src/pages/ConcertsPage.vue'), 'utf8')
    }

    expect(pageStyles.HomePage).toContain("import '../styles/home.css'")
    expect(pageStyles.AcademicsPage).toContain("import '../styles/academics.css'")
    expect(pageStyles.HonorsPage).toContain("import '../styles/honors.css'")
    expect(pageStyles.ResearchPage).toContain("import '../styles/research.css'")
    expect(pageStyles.WorksPage).toContain("import '../styles/works.css'")
    expect(pageStyles.ConcertsPage).toContain("import '../styles/concerts.css'")

    for (const source of Object.values(pageStyles)) {
      expect(source).not.toContain("import '../styles.css'")
    }
  })

  it('keeps page-specific responsive selectors out of the global stylesheet', () => {
    const responsiveStyles = readFileSync(resolve(process.cwd(), 'src/styles/responsive.css'), 'utf8')

    for (const selector of [
      '.home-',
      '.world-',
      '.focus-',
      '.honor-',
      '.activity-',
      '.tl-',
      '.method-',
      '.toolchain-',
      '.sc-',
      '.concert-'
    ]) {
      expect(responsiveStyles).not.toContain(selector)
    }
  })

  it('contracts the built manifest and the dedicated visual project', () => {
    const viteConfig = readFileSync(resolve(process.cwd(), 'config/vite.config.ts'), 'utf8')
    const smoke = readFileSync(resolve(process.cwd(), 'scripts/smoke-test.ts'), 'utf8')
    const playwrightConfig = readFileSync(resolve(process.cwd(), 'config/playwright.config.ts'), 'utf8')
    const visualSpec = readFileSync(resolve(process.cwd(), 'tests/e2e/visual-matrix.spec.ts'), 'utf8')

    expect(viteConfig).toMatch(/manifest:\s*true/)
    expect(smoke).toContain('manifest.json')
    for (const page of ['HomePage.vue', 'ResearchPage.vue', 'ConcertsPage.vue']) {
      expect(smoke).toContain(page)
    }
    expect(playwrightConfig).toContain("name: 'chromium-visual'")
    expect(playwrightConfig).toContain('visual-matrix\\.spec\\.ts')
    expect(playwrightConfig).toContain("snapshotPathTemplate: '{testDir}/visual-snapshots/{projectName}/{platform}/{testFilePath}/{arg}{ext}'")
    expect(visualSpec).toContain('toHaveScreenshot')
    expect(visualSpec).toContain('page.screenshot')
    expect(playwrightConfig).toContain('scroll-progress')
  })
})

describe('release workflow contracts', () => {
  it('prepares the Pages artifact with the official configure action', () => {
    const pagesWorkflow = readFileSync(resolve(process.cwd(), '.github/workflows/pages.yml'), 'utf8')

    expect(pagesWorkflow).toContain('actions/configure-pages@983d7736d9b0ae728b81ab479565c72886d7745b')
    expect(pagesWorkflow).toContain('actions/upload-pages-artifact@7b1f4a764d45c48632c6b24a0339c27f5614fb0b')
    expect(pagesWorkflow).toContain('actions/deploy-pages@')
    expect(pagesWorkflow.indexOf('actions/configure-pages@')).toBeLessThan(pagesWorkflow.indexOf('actions/upload-pages-artifact@'))
    expect(pagesWorkflow).toContain('uses: ./.github/workflows/quality.yml')
    expect(pagesWorkflow).toContain('production_release: true')
    expect(pagesWorkflow).toContain('needs: quality')
    expect(pagesWorkflow).toContain('name: quality-audit-build')
    expect(pagesWorkflow).toContain('needs: prepare-pages')
  })

  it('runs deterministic checks on pull requests without deploying Pages', () => {
    const ciPath = resolve(process.cwd(), '.github/workflows/ci.yml')
    const qualityWorkflow = readFileSync(resolve(process.cwd(), '.github/workflows/quality.yml'), 'utf8')

    expect(existsSync(ciPath)).toBe(true)
    const ciWorkflow = readFileSync(ciPath, 'utf8')
    expect(ciWorkflow).toContain('pull_request:')
    expect(ciWorkflow).toContain('npm ci')
    expect(ciWorkflow).toContain('npm run test:e2e -- --project=chromium --workers=1 --retries=0 --grep')
    expect(ciWorkflow).not.toContain('deploy-pages')
    expect(qualityWorkflow).toContain('pull_request:')
    expect(qualityWorkflow).toContain('branches: [main]')
    expect(qualityWorkflow.match(/if: \$\{\{ !cancelled\(\) \}\}/g)).toHaveLength(2)
    expect(qualityWorkflow).toContain('include-hidden-files: true')
  })

  it('runs HomeHero geometry and home reading motion checks in desktop and mobile WebKit quality jobs', () => {
    const qualityWorkflow = readFileSync(resolve(process.cwd(), '.github/workflows/quality.yml'), 'utf8')

    expect(qualityWorkflow).toContain('npm run test:e2e -- tests/e2e/home-hero-layout.spec.ts tests/e2e/home-scroll-motion.spec.ts --project=webkit-desktop --workers=4 --retries=0')
    expect(qualityWorkflow).toContain('npm run test:e2e -- tests/e2e/home-hero-layout.spec.ts tests/e2e/home-scroll-motion.spec.ts --project=webkit-mobile --workers=4 --retries=0')
  })

  it('requires each parallel quality job to pass before reporting audit success', () => {
    const workflow = readFileSync(resolve(process.cwd(), '.github/workflows/quality.yml'), 'utf8').replace(/\r\n/g, '\n')
    const gate = workflow.split('\n  audit:\n')[1] ?? ''
    const dependencies = [...gate.matchAll(/^ {6}- (audit-\S+)$/gm)].map((match) => match[1])
    const auditJobs = [...workflow.matchAll(/^ {2}(audit-\S+):$/gm)].map((match) => match[1])
    expect(dependencies).toContain('audit-build')
    expect([...dependencies].sort()).toEqual(auditJobs.sort())
    expect(gate).toContain('always()')
    expect(gate).toContain('AUDIT_RESULTS: ${{ toJSON(needs) }}')

    const script = gate.match(/node <<'NODE'\n([\s\S]+?)\n\s+NODE/)?.[1]
    if (!script) throw new Error('Missing the audit gate program')
    const runGate = (results: Record<string, { result: string }>) => spawnSync(process.execPath, ['-e', script], {
      env: { ...process.env, AUDIT_RESULTS: JSON.stringify(results) },
      encoding: 'utf8',
    }).status

    const successes = Object.fromEntries(dependencies.map((name) => [name, { result: 'success' }]))
    expect(runGate(successes)).toBe(0)
    expect(runGate({})).toBe(1)
    for (const result of ['failure', 'cancelled', 'skipped']) {
      expect(runGate({ ...successes, 'audit-webkit-concerts': { result } })).toBe(1)
    }
  })

  it('keeps Linux particle stress manual, isolated and free of retries', () => {
    const quality = readFileSync(resolve(process.cwd(), '.github/workflows/quality.yml'), 'utf8')
    const workflow = quality.slice(quality.indexOf('  particle-stress:'), quality.indexOf('  visual-snapshot-review:'))

    expect(workflow).toContain("github.event_name == 'workflow_dispatch' && inputs.run_particle_stress == true")
    expect(workflow).not.toContain('pull_request:')
    expect(workflow).not.toContain('deploy-pages')
    expect(workflow).toContain("PLAYWRIGHT_USE_PREVIEW: '1'")
    expect(workflow).toContain('PLAYWRIGHT_OUTPUT_DIR: test-results/particle-stress-${{ matrix.project }}-${{ matrix.suite }}-${{ matrix.shard }}')
    expect(workflow).toContain('suite: [home-hero-interaction, mimo-alignment]')
    expect(workflow).toContain('shard: [1, 2]')
    expect(workflow).toContain('--shard=${{ matrix.shard }}/2')
    expect(workflow).toContain('tests/e2e/${{ matrix.suite }}.spec.ts')
    for (const project of ['chromium', 'webkit-desktop', 'webkit-mobile']) {
      expect(workflow).toContain(`project: ${project}`)
    }
    expect(workflow).toContain("--grep '@particle-v2|MiMo' --repeat-each=10 --retries=0")
    expect(workflow).toContain('if: always()')
  })

})

describe('shared UI correction contracts', () => {
  it('keeps disabled links and shared semantic tokens explicit', () => {
    const button = readFileSync(resolve(process.cwd(), 'src/components/YanceButton.vue'), 'utf8')
    const status = readFileSync(resolve(process.cwd(), 'src/components/StatusBadge.vue'), 'utf8')
    const primitives = readFileSync(resolve(process.cwd(), 'src/styles/primitives.css'), 'utf8').replace(/\r\n/g, '\n')
    const theme = readFileSync(resolve(process.cwd(), 'src/theme.css'), 'utf8').replace(/\r\n/g, '\n')
    const scrollProgress = readFileSync(resolve(process.cwd(), 'src/components/ScrollProgress.vue'), 'utf8')
    const shell = readFileSync(resolve(process.cwd(), 'src/styles/shell.css'), 'utf8')
    const responsive = readFileSync(resolve(process.cwd(), 'src/styles/responsive.css'), 'utf8')

    expect(button).toContain('const effectiveHref = computed(')
    expect(button).toContain(':href="effectiveHref"')
    expect(button).toContain(':rel="effectiveRel"')
    expect(primitives).toContain(".y-button:not(:disabled):not([aria-disabled='true']):hover")
    expect(primitives).toContain('.y-button,\n  .y-archive-link')
    expect(theme).toContain('--aqua-text:')
    expect(theme).toContain('--tooltip-muted:')
    expect(theme).toContain('--motion-control-lift:')
    expect(status).toContain(':data-status="status"')
    expect(scrollProgress).toContain('role="progressbar"')
    expect(scrollProgress).toContain('messages.accessibility.readingProgress')
    expect(shell).toContain('.scroll-progress')
    expect(shell).toContain('height: 2px')
    expect(responsive).toContain('@media (max-width: 760px)')
  })

  it('keeps visible control labels inside accessible names and language links touchable', () => {
    const locale = readFileSync(resolve(process.cwd(), 'src/components/LocaleSwitcher.vue'), 'utf8')
    const header = readFileSync(resolve(process.cwd(), 'src/components/SiteHeader.vue'), 'utf8')
    const footer = readFileSync(resolve(process.cwd(), 'src/components/SiteFooter.vue'), 'utf8')
    const theme = readFileSync(resolve(process.cwd(), 'src/components/ThemeOrbit.vue'), 'utf8')
    const project = readFileSync(resolve(process.cwd(), 'src/components/ProjectShowcase.vue'), 'utf8')
    const shell = readFileSync(resolve(process.cwd(), 'src/styles/shell.css'), 'utf8')

    expect(locale).toContain(':aria-label="`${messages.locale.selector}: ${localeRegistry[locale].shortLabel}')
    expect(header).toContain(':aria-label="`${messages.accessibility.home}: Yance.`"')
    expect(footer).toContain(':aria-label="messages.footer.homeLabel"')
    expect(footer).toContain('<address class="foot-contacts"')
    expect(footer).toContain('<FooterContactIcon :name="contact.key" />')
    expect(footer).not.toContain('Yance.')
    expect(theme).toContain(':aria-label="current.aria"')
    expect(theme).toContain("aria: `${messages.value.theme.switchToDark}: ${messages.value.theme.light}`")
    expect(theme).toContain("aria: `${messages.value.theme.switchToLight}: ${messages.value.theme.dark}`")
    expect(theme).toContain('<span class="orbit-label">{{ current.label }}</span>')
    expect(theme).toContain(':data-theme-copy="themeCopy"')
    expect(project).toContain(':aria-label="`${messages.actions.enterProject}: ${project.domain}`"')
    expect(shell).toMatch(/\.locale-switcher-desktop\s*\{[\s\S]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/)
    expect(shell).toMatch(/\.locale-switcher-desktop a\s*\{[\s\S]*min-height: 28px;/)
  })
})

describe('lightbox depth contracts', () => {
  it('keeps metadata treatment single-layered and reserves stage space', () => {
    const lightbox = readFileSync(resolve(process.cwd(), 'src/components/ImageLightbox.vue'), 'utf8')
    const styles = readFileSync(resolve(process.cwd(), 'src/styles/components.css'), 'utf8')

    expect(lightbox).not.toContain('lb-meta-blur')
    expect(styles).not.toContain('lb-meta-blur')
    expect(styles.match(/(?:^|\n)\s+backdrop-filter:\s*blur\(/g)).toHaveLength(1)
    expect(styles).toContain('--lb-meta-reserve: 132px')
    expect(styles).toContain('var(--lb-meta-reserve)')
  })
})

describe('motion hierarchy contracts', () => {
  it('keeps theme controls immediate while deferring the full document restyle', () => {
    const theme = readFileSync(resolve(process.cwd(), 'src/composables/useTheme.ts'), 'utf8').replace(/\r\n/g, '\n')
    const themeStyles = readFileSync(resolve(process.cwd(), 'src/theme.css'), 'utf8').replace(/\r\n/g, '\n')
    const shellStyles = readFileSync(resolve(process.cwd(), 'src/styles/shell.css'), 'utf8').replace(/\r\n/g, '\n')

    const applyThemeStart = theme.indexOf('function applyTheme(')
    const setThemeIndex = theme.indexOf('\n    theme.value = value', applyThemeStart)
    const applyThemeEnd = theme.indexOf('\n  }\n\n  function toggleTheme', applyThemeStart)

    expect(setThemeIndex).toBeGreaterThan(applyThemeStart)
    expect(setThemeIndex).toBeLessThan(applyThemeEnd)
    expect(theme.slice(applyThemeStart, applyThemeEnd)).not.toContain('getBoundingClientRect')
    expect(theme.slice(applyThemeStart, applyThemeEnd)).toContain('window.setTimeout')
    expect(theme.slice(applyThemeStart, applyThemeEnd)).toContain('applyThemeDocument(value)')
    expect(theme.slice(applyThemeStart, applyThemeEnd)).toContain('window.clearTimeout(themeApplyTimer)')
    expect(theme).not.toContain('function commitThemeChange(')
    expect(theme).not.toContain('window.setTimeout(() => commitThemeChange')
    expect(theme).toContain('deferThemeTransitionRestore()')
    expect(themeStyles).toContain('html[data-theme-changing] *')
    expect(themeStyles).not.toContain('transition-property: background, background-color, border-color, color, box-shadow, fill;')
    expect(themeStyles).not.toContain('.theme-ripple')
    expect(themeStyles).not.toContain('mix-blend-mode: multiply;')
    expect(themeStyles).not.toContain("[data-theme='light'] .grain")
    expect(themeStyles).not.toContain("[data-theme='dark'] .grain")
    expect(shellStyles).toContain('.grain {')
    expect(shellStyles).toContain('radial-gradient(rgba(0, 0, 0, .2) .45px, transparent .55px)')
    expect(shellStyles).not.toContain('feTurbulence')
    const themeOrbitStart = shellStyles.indexOf('.theme-orbit {')
    const themeOrbitEnd = shellStyles.indexOf('\n}', themeOrbitStart)
    expect(shellStyles.slice(themeOrbitStart, themeOrbitEnd)).toContain('transition: color var(--dur-base)')
    const orbitKnobStart = shellStyles.indexOf('.orbit-knob {')
    const orbitKnobEnd = shellStyles.indexOf('\n}', orbitKnobStart)
    expect(shellStyles.slice(orbitKnobStart, orbitKnobEnd)).toContain('transition: transform var(--dur-base)')
  })

  it('lets IntersectionObserver own reveal geometry after initial viewport setup', () => {
    const reveal = readFileSync(resolve(process.cwd(), 'src/directives/reveal.ts'), 'utf8').replace(/\r\n/g, '\n')

    expect(reveal).toContain('observers.get(profile)?.unobserve(element)')
    expect(reveal).toContain('isInInitialViewport(element.getBoundingClientRect(), window.innerHeight)')
    expect(reveal).toContain('normalizeRevealDelay')
    expect(reveal).toContain('const observedElements = new Map<HTMLElement, RevealProfile>()')
    expect(reveal).toContain('getRevealObserverOptions(profile)')
    expect(reveal).toContain('document.documentElement.scrollHeight')
    expect(reveal).toContain("window.addEventListener('scroll', handleScroll, { passive: true })")
    expect(reveal).toContain('let bottomResizeObserver: ResizeObserver | null = null')
    expect(reveal).toContain("window.removeEventListener('scroll', handleScroll)")
    expect(reveal).toContain('bottomResizeObserver?.disconnect()')
    expect(reveal).toContain('new ResizeObserver(')
    expect(reveal).toContain('observer.disconnect()')
    expect(reveal).toContain('observedElements.delete(element)')
    expect(reveal).not.toContain('RevealVariant')
    expect(reveal).not.toContain('data-reveal-variant')
  })

  it('keeps reveal styling to one bounded fade-up primitive', () => {
    const styles = readFileSync(resolve(process.cwd(), 'src/styles/components.css'), 'utf8')
    const theme = readFileSync(resolve(process.cwd(), 'src/theme.css'), 'utf8')

    expect(theme).toContain('--reveal-distance: 16px')
    expect(theme).toContain('--reveal-duration: .5s')
    expect(theme).toContain('--reveal-stagger-step: 60ms')
    expect(theme).toContain('--reveal-max-delay: 180ms')
    expect(styles).toContain('transform: translate3d(0, var(--reveal-distance), 0)')
    expect(styles).toContain('transform var(--reveal-duration) var(--ease-out)')
    expect(styles).not.toContain('data-reveal-variant')
    expect(styles).not.toContain('clip-path: inset(0 0 100% 0)')
    expect(styles).not.toContain('filter: blur(6px)')
  })

  it('keeps project actions free of nested magnetic bindings', () => {
    const project = readFileSync(resolve(process.cwd(), 'src/components/ProjectShowcase.vue'), 'utf8')
    expect(project).not.toContain('v-magnetic')
  })

  it('uses one observer with policy-safe metric initialization', () => {
    const metric = readFileSync(resolve(process.cwd(), 'src/components/MetricStrip.vue'), 'utf8')
    // One observer arms the strip off-screen, a second starts the count on entry.
    expect(metric.match(/new IntersectionObserver/g)).toHaveLength(2)
    expect(metric).toContain('data-metric-index')
    const duration = Number(metric.match(/const COUNT_DURATION_MS = (\d+)/)?.[1])
    expect(duration).toBeGreaterThanOrEqual(800)
    expect(duration).toBeLessThanOrEqual(1100)
    expect(metric).toContain('prefers-reduced-motion')
    // The pre-trigger margin only zeroes off-screen; visible values are never reset.
    expect(metric).toContain('ARM_ROOT_MARGIN')
    expect(metric).toContain('onScreenNow')
    expect(metric).toContain('threshold: 0.3')
    expect(metric).toContain("addEventListener('change', handleMotionChange)")
    expect(metric).toContain('v-reveal')
    expect(metric).not.toContain('class="metric-card"\n      :ref=')
  })

  it('clears a stale timeline current state when no item is readable', () => {
    const timeline = readFileSync(resolve(process.cwd(), 'src/components/TimelineTrack.vue'), 'utf8').replace(/\r\n/g, '\n')
    expect(timeline).toContain("if (!readingTargets.size) {\n    currentId.value = ''")
  })

  it('uses the shared smaller control lift in research and works', () => {
    const research = readFileSync(resolve(process.cwd(), 'src/styles/research.css'), 'utf8')
    const works = readFileSync(resolve(process.cwd(), 'src/styles/works.css'), 'utf8')
    expect(research).toContain('translateY(var(--motion-control-lift))')
    expect(works).toContain('translateY(var(--motion-control-lift))')
    expect(research).toMatch(/\.method-toggle\s*\{[\s\S]*border-radius:\s*var\(--control-radius\)/)
    expect(research).toMatch(/\.method-toggle:where\([^\n]+\):hover\s*\{[\s\S]*border-color:\s*var\(--gold\);[\s\S]*transform:\s*translateY\(var\(--motion-control-lift\)\)/)
    expect(research).not.toMatch(/\.method-toggle:where\([^\n]+\):hover\s*\{[^}]*box-shadow/)
    expect(research).not.toContain('translateY(-2px)')
    expect(works).not.toContain('translateY(-2px)')
  })
})
