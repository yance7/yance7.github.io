import { localePreferenceStorage } from './locales'
import type { Locale } from './types'

type SuggestedLocale = Exclude<Locale, 'zh-CN'>

const { choice: choiceKey, dismissal: dismissalKey } = localePreferenceStorage

function isLocale(value: string | null | undefined): value is Locale {
  return value === 'zh-CN' || value === 'zh-HK' || value === 'en'
}

function readPreference(read: () => string | null) {
  try {
    return read()
  } catch {
    return null
  }
}

function writeSessionPreference(key: string, value: string) {
  try {
    sessionStorage.setItem(key, value)
  } catch {
    // Keep in-page dismissal and native navigation available with storage disabled.
  }
}

export function rememberLocaleChoice(value: string | null | undefined) {
  if (isLocale(value)) writeSessionPreference(choiceKey, value)
}

export function rememberLocaleDismissal() {
  if (!isLocale(readPreference(() => sessionStorage.getItem(choiceKey)))) {
    writeSessionPreference(dismissalKey, '1')
  }
}

function supportedPreference(tag: string): Locale | null {
  try {
    const { language, script, region } = new Intl.Locale(tag)
    if (language === 'en') return 'en'
    if (language !== 'zh') return null
    if (script === 'Hans') return 'zh-CN'
    if (script === 'Hant') return 'zh-HK'
    if (script) return null
    if (region === 'HK' || region === 'TW' || region === 'MO') return 'zh-HK'
    if (region === 'CN' || region === 'SG') return 'zh-CN'
  } catch {
    // Ignore malformed tags and check the remaining preferences.
  }
  return null
}

export function getHomeLocaleSuggestion(): SuggestedLocale | null {
  const root = `${location.origin}/`
  const navigation = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
  // Check the original request too, since the legacy entry can normalize its visible URL.
  if (location.href !== root || navigation?.name !== root || navigation.type !== 'navigate') return null
  if (document.documentElement.dataset.localeSuggestionReturn === 'true') return null
  if (document.referrer && new URL(document.referrer).origin === location.origin) return null
  if (readPreference(() => sessionStorage.getItem(dismissalKey)) === '1'
    || isLocale(readPreference(() => sessionStorage.getItem(choiceKey)))
    || isLocale(readPreference(() => localStorage.getItem(choiceKey)))) return null

  for (const tag of navigator.languages) {
    const preference = supportedPreference(tag)
    if (preference) return preference === 'zh-CN' ? null : preference
  }
  return null
}
