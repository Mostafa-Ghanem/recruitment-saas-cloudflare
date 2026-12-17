import { setLocale } from '@b2b-saas-starter/i18n/runtime'
import { type Locale } from '@b2b-saas-starter/i18n/locale'
import { createIsomorphicFn } from '@tanstack/react-start'
import { requestPresentation } from './server/i18n-context'

/** The same presentation settings are used for SSR and the hydration render. */
export const presentationSettings = createIsomorphicFn()
  .server(() => requestPresentation())
  .client(() => ({
    timeZone: document.documentElement.dataset.timeZone ?? 'UTC',
    authenticated: document.documentElement.dataset.authenticated === 'true',
    needsTimeZone: document.documentElement.dataset.needsTimeZone === 'true'
  }))

// Only an explicit selection takes precedence over the saved account language.
// Keep the ordinary detection cookie separate so browser defaults cannot override it.
export function selectDisplayLocale(locale: Locale) {
  // oxlint-disable-next-line unicorn/no-document-cookie -- The preference must reach the next request before Paraglide reloads.
  document.cookie = `hireflow_language=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`
  return setLocale(locale)
}
