import { describe, expect, it } from 'vite-plus/test'
import { backend_email_auth_workspaces_deleted } from './messages.ts'
import { isLocale, localeFromLanguage } from './locale.ts'

describe('isLocale', () => {
  it('accepts only the shipped locale identifiers', () => {
    expect(isLocale('en')).toBe(true)
    expect(isLocale('ar')).toBe(true)
    expect(isLocale('de')).toBe(false)
    expect(isLocale(undefined)).toBe(false)
  })
})

describe('localeFromLanguage', () => {
  it('maps Arabic language tags to Arabic', () => {
    expect(localeFromLanguage('ar-EG')).toBe('ar')
    expect(localeFromLanguage('ar-SA')).toBe('ar')
    expect(localeFromLanguage('no')).toBe('en')
    expect(isLocale('nb')).toBe(false)
    expect(localeFromLanguage(['sv-SE', 'ar-EG'])).toBe('ar')
  })

  it('honors the first supported Accept-Language entry', () => {
    expect(localeFromLanguage('sv;q=1, en-US;q=0.8')).toBe('en')
    expect(localeFromLanguage('sv, ar;q=0.8, en;q=0.7')).toBe('ar')
  })

  it('uses quality values and ignores explicitly rejected languages', () => {
    expect(localeFromLanguage('en;q=0.2, ar;q=0.9')).toBe('ar')
    expect(localeFromLanguage('ar;q=0, en;q=0.5')).toBe('en')
  })

  it('ignores entries with malformed quality values', () => {
    expect(localeFromLanguage('en;q=invalid, ar;q=0.8')).toBe('ar')
    expect(localeFromLanguage('ar;q=not-a-number, en;q=0.5')).toBe('en')
  })

  it('falls back to English for unsupported or absent languages', () => {
    expect(localeFromLanguage(undefined)).toBe('en')
    expect(localeFromLanguage('*')).toBe('en')
    expect(localeFromLanguage('de-DE')).toBe('en')
  })
})

describe('Arabic plural forms', () => {
  it.each([0, 1, 2, 3, 11, 100])('renders a translated message for %i', (count) => {
    expect(backend_email_auth_workspaces_deleted({ count }, { locale: 'ar' })).toMatch(
      /[ا-ي]/u
    )
  })
})
