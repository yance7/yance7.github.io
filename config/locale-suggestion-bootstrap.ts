import { createHash } from 'node:crypto'
import type { Plugin } from 'vite'
import { localePreferenceStorage, localeRegistry } from '../src/i18n/locales.ts'

const supportedLanguages = Object.values(localeRegistry).map(({ htmlLang }) => htmlLang)
const bootstrap = `(() => {
  const choiceKey = ${JSON.stringify(localePreferenceStorage.choice)}
  const dismissalKey = ${JSON.stringify(localePreferenceStorage.dismissal)}
  const root = location.origin + '/'
  try {
    if (sessionStorage.getItem(dismissalKey) === 'return') {
      sessionStorage.removeItem(dismissalKey)
      document.documentElement.dataset.localeSuggestionReturn = 'true'
    }
  } catch {}

  document.addEventListener('click', event => {
    if (!event.isTrusted || event.defaultPrevented || !(event.target instanceof Element)) return
    const link = event.target.closest('a[href]')
    if (!link) return
    if (link.closest('.locale-switcher') && ${JSON.stringify(supportedLanguages)}.includes(link.hreflang)) {
      try { sessionStorage.setItem(choiceKey, link.hreflang) } catch {}
      return
    }
    if (link.href !== root || location.href === root || link.hasAttribute('download')) return
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (link.target && link.target.toLowerCase() !== '_self') return
    window.addEventListener('pagehide', () => {
      try {
        if (sessionStorage.getItem(dismissalKey) !== '1' && !sessionStorage.getItem(choiceKey)) {
          sessionStorage.setItem(dismissalKey, 'return')
        }
      } catch {}
    }, { once: true })
  })
})()`
const hash = createHash('sha256').update(bootstrap).digest('base64')

export function localeSuggestionBootstrapPlugin(): Plugin {
  return {
    name: 'locale-suggestion-bootstrap',
    transformIndexHtml(html) {
      return html.replace(/<meta http-equiv="Content-Security-Policy" content="[^"]+">/u, (tag) => {
        const policy = tag.replace(/script-src [^;]+/u, `$& 'sha256-${hash}'`)
        return `${policy}\n  <script>${bootstrap}</script>`
      })
    }
  }
}
