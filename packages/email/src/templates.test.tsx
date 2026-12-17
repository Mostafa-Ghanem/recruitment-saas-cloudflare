import { describe, expect, it } from '@effect/vitest'
import { Effect } from 'effect'
import { render } from 'react-email'
import { type Locale } from '@b2b-saas-starter/i18n/locale'
import {
  AccountDeletedEmail,
  OneTimeCodeEmail,
  PasskeyChangedEmail,
  TwoFactorChangedEmail,
  WorkspaceInvitationEmail
} from './templates.tsx'

// CSS-first theme failure cases: unresolved variables, lost brand colors,
// rem spacing in email clients, and translated long names losing content.
it.effect('inlines the email palette and pixel spacing for translated long names', () =>
  Effect.gen(function* () {
    const html = yield* Effect.promise(() =>
      render(
        WorkspaceInvitationEmail({
          workspaceName: 'الاقتصاد والتعاون الدولي '.repeat(4),
          inviteUrl: 'https://example.com/invitations/accept?invitation=preview',
          locale: 'ar'
        })
      )
    )
    expect(html).toContain('lang="ar-EG"')
    expect(html).toContain('background-color:rgb(30,30,46)')
    expect(html).toContain('background-color:rgb(203,166,247)')
    expect(html).toContain('padding:16px')
    expect(html).not.toContain('var(--color-')
    expect(html).toContain('الاقتصاد والتعاون الدولي')
  })
)

// Both counts can be singular independently in an account deletion receipt.
describe.each([
  {
    locale: 'en',
    singular: '1 workspace',
    plural: '2 workspaces',
    incorrect: '1 workspaces'
  },
  {
    locale: 'ar',
    singular: 'مساحة عمل واحدة.',
    plural: 'عدد مساحات العمل',
    incorrect: 'عدد مساحات العمل المحذوفة 1.'
  }
] satisfies ReadonlyArray<{
  locale: Locale
  singular: string
  plural: string
  incorrect: string
}>)('account receipts in $locale', ({ locale, singular, plural, incorrect }) => {
  it.effect('handles deleted and left counts independently', () =>
    Effect.gen(function* () {
      for (const counts of [
        { workspacesDeleted: 1, workspacesLeft: 2 },
        { workspacesDeleted: 2, workspacesLeft: 1 }
      ]) {
        const text = yield* Effect.promise(() =>
          render(AccountDeletedEmail({ ...counts, locale }), { plainText: true })
        )
        expect(text).toContain(singular)
        expect(text).toContain(plural)
        expect(text).not.toContain(incorrect)
        if (locale === 'ar') {
          if (counts.workspacesDeleted === 2) {
            expect(text).toContain('عدد مساحات العمل المحذوفة 2.')
          } else {
            expect(text).toContain('عدد مساحات العمل التي غادرتها 2.')
          }
        }
      }
    })
  )
})

describe.each([
  { enabled: true, en: 'turned on', ar: 'تم تفعيل التحقق بخطوتين' },
  { enabled: false, en: 'turned off', ar: 'تم إيقاف التحقق بخطوتين' }
])('two-factor enabled=$enabled', ({ enabled, en, ar }) => {
  it.effect('reports the change in both languages', () =>
    Effect.gen(function* () {
      const english = yield* Effect.promise(() =>
        render(TwoFactorChangedEmail({ enabled, locale: 'en' }), { plainText: true })
      )
      const arabic = yield* Effect.promise(() =>
        render(TwoFactorChangedEmail({ enabled, locale: 'ar' }), { plainText: true })
      )
      expect(english).toContain(en)
      expect(arabic).toContain(ar)
    })
  )
})

describe.each([
  { added: true, en: 'was added', ar: 'أُضيف مفتاح مرور' },
  { added: false, en: 'was removed', ar: 'أُزيل مفتاح مرور' }
])('passkey added=$added', ({ added, en, ar }) => {
  it.effect('reports the change in both languages', () =>
    Effect.gen(function* () {
      const english = yield* Effect.promise(() =>
        render(PasskeyChangedEmail({ added, locale: 'en' }), { plainText: true })
      )
      const arabic = yield* Effect.promise(() =>
        render(PasskeyChangedEmail({ added, locale: 'ar' }), { plainText: true })
      )
      expect(english).toContain(en)
      expect(arabic).toContain(ar)
    })
  )
})

it.effect('keeps codes copyable and out of inbox previews for every purpose', () =>
  Effect.gen(function* () {
    const purposes: ReadonlyArray<Parameters<typeof OneTimeCodeEmail>[0]['purpose']> = [
      'sign-in',
      'email-verification',
      'forget-password',
      'change-email'
    ]
    for (const purpose of purposes) {
      const html = yield* Effect.promise(() =>
        render(OneTimeCodeEmail({ code: '048291', purpose }))
      )
      const text = yield* Effect.promise(() =>
        render(OneTimeCodeEmail({ code: '048291', purpose }), { plainText: true })
      )
      expect(text).toContain('048291')
      expect(html).not.toContain('href=')
      const preview = html.slice(html.indexOf('<body'), html.indexOf('</div>'))
      expect(preview).not.toContain('048291')
    }
  })
)

describe.each([
  { locale: 'ar', tag: 'ar-EG', direction: 'rtl' },
  { locale: 'en', tag: 'en-US', direction: 'ltr' }
] as const)('email direction for $locale', ({ locale, tag, direction }) => {
  it.effect('sets the same language and direction on the document and body', () =>
    Effect.gen(function* () {
      const html = yield* Effect.promise(() =>
        render(TwoFactorChangedEmail({ enabled: false, locale }))
      )
      for (const element of [
        html.match(/<html[^>]*>/)?.[0],
        html.match(/<body[^>]*>/)?.[0]
      ]) {
        expect(element).toContain(`lang="${tag}"`)
        expect(element).toContain(`dir="${direction}"`)
      }
    })
  )
})
