import {
  makeAuthEmailSender,
  sendBackupCodesRotatedEmail,
  sendPasskeyChangedEmail,
  sendPasswordChangedEmail,
  sendTwoFactorChangedEmail
} from './auth-emails'
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'

import type * as EmailModule from '@b2b-saas-starter/email'

const captured = vi.hoisted(() => {
  // The real Cloudflare dispatcher renders both representations before it
  // invokes the binding. Keeping this at the binding seam tests the sender's
  // locale lookup and the production render path together.
  const outbox: Array<EmailModule.SendEmailBuilderArgs> = []
  return { outbox }
})

vi.mock('@b2b-saas-starter/email', async (importOriginal) => {
  const actual = await importOriginal<typeof EmailModule>()
  return {
    ...actual,
    selectEmailDispatcherLayer: () =>
      actual.makeCloudflareEmailDispatcherLayer(
        {
          send: async (message) => {
            captured.outbox.push(message)
            return { messageId: `message-${captured.outbox.length}` }
          }
        },
        { defaultFrom: 'test@example.com' }
      )
  }
})

describe('recipient auth email locale', () => {
  beforeEach(() => {
    captured.outbox = []
  })

  it('uses saved Arabic for the real OTP and magic-link sends', async () => {
    const sender = makeAuthEmailSender()
    await sender.sendOneTimeCode({
      email: 'MARTIN@EXAMPLE.COM',
      otp: '123456',
      type: 'sign-in'
    })
    await sender.sendMagicLink({
      email: 'martin@example.com',
      url: 'https://app.test/magic'
    })

    expect(captured.outbox).toHaveLength(2)
    expect(captured.outbox[0]?.subject).toBe('رمز تسجيل الدخول')
    expect(captured.outbox[0]?.html).toContain('رمز تسجيل الدخول')
    expect(captured.outbox[0]?.text).toContain('استخدم الرمز أدناه للمتابعة.')
    expect(captured.outbox[1]?.subject).toBe('رابط تسجيل الدخول')
    expect(captured.outbox[1]?.html).toContain('رابط تسجيل الدخول')
    expect(captured.outbox[1]?.text).toContain('تلقّينا طلبًا لتسجيل الدخول بهذا البريد')
  })

  it('falls back to English for an unknown recipient on the real send path', async () => {
    const sender = makeAuthEmailSender()
    await sender.sendOneTimeCode({
      email: 'new@example.com',
      otp: '123456',
      type: 'sign-in'
    })
    await sender.sendMagicLink({
      email: 'unknown@example.com',
      url: 'https://app.test/magic'
    })

    expect(captured.outbox[0]?.subject).toBe('Your sign-in code')
    expect(captured.outbox[0]?.text).toContain('Use the code below to continue.')
    expect(captured.outbox[1]?.subject).toBe('Your sign-in link')
    expect(captured.outbox[1]?.text).toContain('Somebody asked for a sign-in link')
  })

  it('localizes security callbacks from the saved recipient preference', async () => {
    await sendTwoFactorChangedEmail({ email: 'MARTIN@EXAMPLE.COM', enabled: true })
    await sendPasskeyChangedEmail({ email: 'martin@example.com', added: true })
    await sendPasswordChangedEmail({ email: 'martin@example.com' })
    await sendBackupCodesRotatedEmail({ email: 'martin@example.com' })

    expect(captured.outbox.map((message) => message.subject)).toEqual([
      'تغيّر إعداد التحقق بخطوتين',
      'أُضيف مفتاح مرور إلى حسابك',
      'تغيّرت كلمة المرور',
      'استُبدلت رموز استرداد التحقق بخطوتين'
    ])
    expect(captured.outbox[0]?.text).toContain('تم تفعيل التحقق بخطوتين.')
    expect(captured.outbox[1]?.text).toContain('أُضيف مفتاح مرور إلى حسابك')
    expect(captured.outbox[2]?.text).toContain('تغيير كلمة المرور من إعدادات الحساب')
    expect(captured.outbox[3]?.text).toContain('لم تعد رموز الاسترداد السابقة صالحة.')
  })
})
