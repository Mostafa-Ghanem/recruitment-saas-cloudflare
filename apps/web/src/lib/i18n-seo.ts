import { getLocale, getUrlOrigin, localizeUrl } from '@b2b-saas-starter/i18n/runtime'

/** Private and protocol routes have no locale alternates. */
export function localeLinks(pathname: string) {
  const source = new URL(pathname, getUrlOrigin())
  const english = localizeUrl(source, { locale: 'en' })
  const arabic = localizeUrl(source, { locale: 'ar' })
  if (english.pathname === arabic.pathname) {
    return []
  }
  // Existing technical articles are English, even inside the Arabic shell.
  const englishArticle = /^\/docs\/[^/]+\/[^/]+\/?$/u.test(pathname)
  if (englishArticle) {
    return [{ rel: 'canonical', href: english.href }]
  }
  return [
    { rel: 'canonical', href: getLocale() === 'ar' ? arabic.href : english.href },
    { rel: 'alternate', hrefLang: 'en', href: english.href },
    { rel: 'alternate', hrefLang: 'ar', href: arabic.href },
    { rel: 'alternate', hrefLang: 'x-default', href: english.href }
  ]
}
