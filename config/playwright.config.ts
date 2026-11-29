import { defineConfig, devices } from '@playwright/test'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = fileURLToPath(new URL('..', import.meta.url))
const previewPort = process.env.PLAYWRIGHT_PORT ?? '4173'
const previewOrigin = `http://127.0.0.1:${previewPort}`
const usePreview = process.env.PLAYWRIGHT_USE_PREVIEW === '1'
const outputDir = resolve(repositoryRoot, process.env.PLAYWRIGHT_OUTPUT_DIR ?? 'test-results/local')
const webServerCommand = usePreview
  ? `npm run preview -- --host 127.0.0.1 --port ${previewPort}`
  : `npm run dev -- --host 127.0.0.1 --port ${previewPort}`

export default defineConfig({
  globalSetup: '../tests/fixtures/build-media-fixture.ts',
  testDir: '../tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: 'list',
  use: {
    baseURL: previewOrigin,
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  outputDir,
  snapshotPathTemplate: '{testDir}/visual-snapshots/{projectName}/{platform}/{testFilePath}/{arg}{ext}',
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], browserName: 'chromium' },
      testIgnore: /compatibility\.spec\.ts|visual-matrix\.spec\.ts/
    },
    {
      name: 'webkit-desktop',
      use: {
        ...devices['Desktop Safari'],
        browserName: 'webkit',
        viewport: { width: 1200, height: 900 },
        isMobile: false,
        hasTouch: false
      },
      testMatch: /(?:startup-recovery|academic-metrics|site|locale(?:-suggestion)?|scroll-progress|footer|ui-primitives|english-layout|adaptive-header|works-showcase|concert-archive-rail|concert-archive-preservation|media-resilience|research-layout|resume-content-sync|motion-system|home-scroll-motion|home-hero-layout|home-project-videos|home-hero-interaction|home-hero-slideshow|home-typewriter|mimo-alignment|sitewide-cursor|page-urls|site-typography|seo-metadata|prerender|wooden-fish)\.spec\.ts/
    },
    {
      name: 'webkit-mobile',
      use: { ...devices['iPhone 13'], browserName: 'webkit' },
      testMatch: /(?:startup-recovery|academic-metrics|site|locale(?:-suggestion)?|scroll-progress|footer|ui-primitives|english-layout|adaptive-header|works-showcase|concert-archive-rail|concert-archive-preservation|media-resilience|research-layout|resume-content-sync|motion-system|home-scroll-motion|home-hero-layout|home-project-videos|home-hero-interaction|home-hero-slideshow|home-typewriter|mimo-alignment|sitewide-cursor|page-urls|site-typography|seo-metadata|prerender|wooden-fish)\.spec\.ts/
    },
    { name: 'chromium-visual', use: { ...devices['Desktop Chrome'] }, testMatch: /visual-matrix\.spec\.ts/ },
    { name: 'firefox-desktop-smoke', use: { ...devices['Desktop Firefox'] }, testMatch: /(?:startup-recovery|academic-metrics|compatibility|locale-suggestion|english-layout|concert-archive-rail|concert-archive-preservation|media-resilience|resume-content-sync|home-scroll-motion|home-hero-layout|home-project-videos|home-hero-interaction|home-hero-slideshow|home-typewriter|mimo-alignment|sitewide-cursor|page-urls|site-typography|seo-metadata|prerender|wooden-fish)\.spec\.ts/ },
    { name: 'chromium-android-smoke', use: { ...devices['Pixel 5'] }, testMatch: /(?:startup-recovery|academic-metrics|compatibility|locale-suggestion|english-layout|concert-archive-rail|concert-archive-preservation|media-resilience|resume-content-sync|home-scroll-motion|home-project-videos|home-hero-interaction|home-hero-slideshow|home-typewriter|mimo-alignment|sitewide-cursor|page-urls|site-typography|seo-metadata|prerender|wooden-fish)\.spec\.ts/ }
  ],
  webServer: {
    cwd: repositoryRoot,
    command: webServerCommand,
    url: `${previewOrigin}/`,
    reuseExistingServer: !process.env.CI && !usePreview,
    timeout: 120000
  }
})
