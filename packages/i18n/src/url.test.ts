/* oxlint-disable effect/noAsyncFunction -- middleware tests exercise async request isolation */
import { describe, expect, it } from 'vite-plus/test'
import {
  deLocalizeUrl,
  getLocale,
  localizeHref,
  localizeUrl,
  routeStrategies
} from './runtime.ts'
import { paraglideMiddleware } from './server.ts'

describe('localized public URLs', () => {
  it('prefixes only Arabic and preserves query and hash values', () => {
    expect(localizeHref('/pricing?plan=team#compare', { locale: 'en' })).toBe(
      '/pricing?plan=team#compare'
    )
    expect(
      localizeUrl('https://starter.test/pricing?plan=team#compare', { locale: 'ar' })
        .href
    ).toBe('https://starter.test/ar/pricing?plan=team#compare')
    expect(
      deLocalizeUrl('https://starter.test/ar/pricing?plan=team#compare').href
    ).toBe('https://starter.test/pricing?plan=team#compare')
  })

  it('leaves private and transport URLs unprefixed', () => {
    expect(localizeHref('/account?tab=security#passkeys', { locale: 'ar' })).toBe(
      '/account?tab=security#passkeys'
    )
    expect(localizeHref('/api/workspaces?limit=10', { locale: 'ar' })).toBe(
      '/api/workspaces?limit=10'
    )
    expect(
      localizeHref('/.well-known/oauth-authorization-server', { locale: 'ar' })
    ).toBe('/.well-known/oauth-authorization-server')
  })

  it('excludes known static assets without treating dotted public slugs as assets', () => {
    for (const path of ['/assets/app.123.js', '/favicon.svg', '/robots.txt']) {
      expect(localizeHref(path, { locale: 'ar' })).toBe(path)
    }
    expect(localizeHref('/blog/release.v2', { locale: 'ar' })).toBe(
      '/ar/blog/release.v2'
    )

    for (const path of ['/assets/:path(.*)?', '/favicon.svg', '/robots.txt']) {
      expect(routeStrategies).toContainEqual({ match: path, exclude: true })
    }
  })
})

describe('server locale isolation', () => {
  it('keeps concurrent public requests in their own locale context', async () => {
    async function resolve() {
      await new Promise<void>((_resolve) => {
        _resolve()
      })
      return new Response(getLocale())
    }
    const [english, arabic] = await Promise.all([
      paraglideMiddleware(new Request('https://starter.test/pricing'), resolve),
      paraglideMiddleware(new Request('https://starter.test/ar/pricing'), resolve)
    ])
    expect(await english.text()).toBe('en')
    expect(await arabic.text()).toBe('ar')
  })
})
