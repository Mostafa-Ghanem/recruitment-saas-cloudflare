import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/**
 * Recruitment email for recruiters and administrators. Client-safe functions:
 * D1 and the provider only in recruitment-mail.effects.ts.
 */
export type MailStatus = 'pending' | 'sent' | 'failed' | 'cancelled' | 'unconfirmed'
export type Invitee = {
  candidateId: string
  jobId: string
  name: string
  job: string
  email: string
}
export type MailEntry = {
  id: string
  candidateId: string
  jobId: string
  name: string
  job: string
  email: string
  locale: 'ar' | 'en'
  status: MailStatus
  reason: string | null
  sendAt: string
  sentAt: string | null
  attempts: number
  retryAt: string | null
}
export type MailData = {
  /** False: no provider is set, so nothing is sent. */
  configured: boolean
  company: string
  invitees: Array<Invitee>
  log: Array<MailEntry>
}

const scope = { workspaceSlug: Schema.NonEmptyString }
const Scope = Schema.Struct(scope)
const QueueInput = Schema.Struct({
  ...scope,
  candidateId: Schema.NonEmptyString,
  jobId: Schema.NonEmptyString,
  locale: Schema.Literals(['ar', 'en']),
  /** ISO instant; empty means now. */
  sendAt: Schema.String
})
const CancelInput = Schema.Struct({ ...scope, messageId: Schema.NonEmptyString })

export type QueueInput = typeof QueueInput.Type
export type CancelInput = typeof CancelInput.Type

export const loadRecruitmentMailServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.toStandardSchemaV1(Scope))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-mail.effects')
    return handlers.load(data.workspaceSlug)
  })
export const queueRecruitmentMailServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.toStandardSchemaV1(QueueInput))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-mail.effects')
    return handlers.queue(data)
  })
export const cancelRecruitmentMailServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.toStandardSchemaV1(CancelInput))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-mail.effects')
    return handlers.cancel(data)
  })
export const sendDueRecruitmentMailServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.toStandardSchemaV1(Scope))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-mail.effects')
    return handlers.sendDue(data.workspaceSlug)
  })
