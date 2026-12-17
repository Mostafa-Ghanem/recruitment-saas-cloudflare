import { describe, expect, it } from '@effect/vitest'

import {
  renderNotificationEvent,
  type SystemNotificationEvent
} from './notification-events.ts'

describe('system notification events', () => {
  it('renders the same historical event in the recipient locale', () => {
    const event = {
      type: 'account.impersonated',
      adminName: 'Martin Brandhaug',
      minutes: 60
    } satisfies SystemNotificationEvent

    const english = renderNotificationEvent(event, 'en')
    const arabic = renderNotificationEvent(event, 'ar')

    expect(english.title).toBe('A System Admin accessed your account')
    expect(english.message).toContain('Martin Brandhaug')
    expect(arabic.title).toBe('دخل مدير النظام إلى حسابك')
    expect(arabic.message).toContain('60 دقيقة')
    expect(arabic).not.toEqual(english)
  })
})
