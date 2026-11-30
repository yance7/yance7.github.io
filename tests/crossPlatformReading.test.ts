import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const read = (file: string) => readFileSync(resolve(process.cwd(), file), 'utf8')

function expectFallbackBeforeEnhanced(source: string, fallback: string, enhanced: string) {
  const fallbackIndex = source.indexOf(fallback)
  const enhancedIndex = source.indexOf(enhanced)

  expect(fallbackIndex).toBeGreaterThanOrEqual(0)
  expect(enhancedIndex).toBeGreaterThan(fallbackIndex)
}

describe('cross-platform reading fallbacks', () => {
  const homeHero = read('src/styles/home-hero.css')
  const shell = read('src/styles/shell.css')
  const responsive = read('src/styles/responsive.css')
  const concerts = read('src/styles/concerts.css')

  it('keeps legacy viewport fallbacks before dynamic viewport units', () => {
    expectFallbackBeforeEnhanced(
      homeHero,
      'min-height: clamp(560px, calc(100vh - 88px), 820px);',
      'min-height: clamp(560px, calc(100svh - 88px), 820px);'
    )
  })

  it('clips the concert track and preserves vertical scrolling on touch browsers', () => {
    expectFallbackBeforeEnhanced(concerts, 'overflow: hidden;', 'overflow: clip;')
    expectFallbackBeforeEnhanced(concerts, 'touch-action: pan-y;', 'touch-action: pan-y pinch-zoom;')
    expect(concerts).toMatch(/\.concert-rail-track\s*\{[^}]+pointer-events: none/u)
    expect(concerts).not.toMatch(/\b(?:mix|background)-blend-mode\s*:/u)
  })

  it('keeps the floating navigation surface readable without backdrop-filter', () => {
    const backdropFallback = '@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))'
    const navigationFallback = shell.slice(shell.indexOf(backdropFallback))
    expect(navigationFallback).toContain(".site-nav[data-header-state='floating'] .site-nav-surface")
    expect(navigationFallback).toContain('background: var(--surface-strong)')
    expect(navigationFallback).toContain('backdrop-filter: none')
  })

  it('keeps lyric hero entrances unified without per-character stagger', () => {
    const mobileStyles = responsive.slice(responsive.indexOf('@media (max-width: 640px)'))

    expect(mobileStyles).not.toContain('.hero-title.hero-lyric .lyric-char')
    expect(mobileStyles).not.toContain('animation-delay: calc(50ms + var(--ci) * 20ms)')
    expect(shell).toMatch(/@keyframes\s+hero-title-rise\b/u)
  })
})
