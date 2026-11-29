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
  const components = read('src/styles/components.css')
  const responsive = read('src/styles/responsive.css')
  const concerts = read('src/styles/concerts.css')

  it('keeps legacy viewport fallbacks before dynamic viewport units', () => {
    expectFallbackBeforeEnhanced(
      homeHero,
      'min-height: clamp(560px, calc(100vh - 88px), 820px);',
      'min-height: clamp(560px, calc(100svh - 88px), 820px);'
    )
    expect(components).toContain('--lb-stage-top: max(var(--lb-stage-block), env(safe-area-inset-top, 0px));')
    expect(components).toContain('--lb-stage-bottom: max(var(--lb-stage-block), env(safe-area-inset-bottom, 0px));')
    expect(components).toContain('--lb-stage-max: calc(100dvh - var(--lb-meta-reserve) - var(--lb-stage-top) - var(--lb-stage-bottom));')
    expectFallbackBeforeEnhanced(
      components,
      'max-height: min(100%, 82vh);',
      'max-height: min(100%, 82vh, calc(100dvh - var(--lb-meta-reserve) - 72px), var(--lb-stage-max));'
    )
    expectFallbackBeforeEnhanced(
      responsive,
      'max-height: min(100%, 76vh);',
      'max-height: min(100%, 76vh, calc(100dvh - var(--lb-meta-reserve) - 72px), var(--lb-stage-max));'
    )
  })

  it('keeps translucent surfaces readable without backdrop-filter', () => {
    const backdropFallback = '@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))'
    const componentFallback = components.slice(components.indexOf(backdropFallback))
    const concertFallback = concerts.slice(concerts.indexOf(backdropFallback))

    expect(componentFallback).toContain('.lb-meta-dock')
    expect(componentFallback).toContain('background: var(--surface-strong)')
    expect(componentFallback).toContain('backdrop-filter: none')
    expect(concertFallback).toContain('.poster-hint')
    expect(concertFallback).toContain('background: var(--media-overlay-bg-strong)')
    expect(concertFallback).toContain('backdrop-filter: none')
  })

  it('draws the poster outline without affecting layout, input or blending', () => {
    const outline = concerts.match(/\.concert-poster::after\s*\{([^}]+)\}/u)?.[1] ?? ''

    expect(outline).toMatch(/\bposition:\s*absolute\s*;/u)
    expect(outline).toMatch(/\binset:\s*0\s*;/u)
    expect(outline).toMatch(/\bborder-radius:\s*inherit\s*;/u)
    expect(outline).toMatch(/\bbox-shadow:\s*inset 0 0 0 1px var\(--media-outline\)\s*;/u)
    expect(outline).toMatch(/\bpointer-events:\s*none\s*;/u)
    expect(outline).not.toMatch(/\b(?:background(?:-[a-z-]+)?|(?:backdrop-)?filter)\s*:/u)
    expect(concerts).not.toMatch(/\b(?:mix|background)-blend-mode\s*:/u)
  })

  it('keeps lyric hero entrances unified without per-character stagger', () => {
    const mobileStyles = responsive.slice(responsive.indexOf('@media (max-width: 640px)'))

    expect(mobileStyles).not.toContain('.hero-title.hero-lyric .lyric-char')
    expect(mobileStyles).not.toContain('animation-delay: calc(50ms + var(--ci) * 20ms)')
    expect(shell).toMatch(/@keyframes\s+hero-title-rise\b/u)
  })
})
