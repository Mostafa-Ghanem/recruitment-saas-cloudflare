import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/** Manual phone and WhatsApp contact. Client-safe declarations. */
export type ContactChannel = 'phone' | 'whatsapp'
export type ContactOutcome = 'reached' | 'no_answer' | 'wrong_number' | 'call_later'

export type ContactLog = {
  companyName: string
  attempts: Array<{
    id: string
    channel: ContactChannel
    outcome: ContactOutcome
    callBackOn: string | null
    createdAt: string
  }>
}

/** `stale` means the open follow-up changed; nothing at all was recorded. */
export type ContactResult = { ok: true } | { ok: false; reason: 'stale' }

const Application = {
  workspaceSlug: Schema.NonEmptyString,
  applicationId: Schema.NonEmptyString
}
const LoadInput = Schema.Struct(Application)
const RecordInput = Schema.Struct({
  ...Application,
  timeZone: Schema.NonEmptyString,
  channel: Schema.Literals(['phone', 'whatsapp']),
  outcome: Schema.Literals(['reached', 'no_answer', 'wrong_number', 'call_later']),
  /** The day to call back; required for `call_later` only. */
  callBackOn: Schema.NullOr(Schema.String),
  /** What a follow-up opened by `call_later` says, in the recruiter's language. */
  callBackAction: Schema.String,
  /** The open follow-up the viewer saw, or null when there was none. */
  followUp: Schema.NullOr(
    Schema.Struct({ id: Schema.NonEmptyString, revision: Schema.Number })
  ),
  closeFollowUp: Schema.Boolean
})
export type LoadContactInput = typeof LoadInput.Type
export type RecordContactInput = typeof RecordInput.Type

export const loadContactLogServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(LoadInput))
  .handler(async ({ data }): Promise<ContactLog> => {
    const { loadContactLogHandler } = await import('./contact-attempts.effects')
    return loadContactLogHandler(data)
  })

export const recordContactServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(RecordInput))
  .handler(async ({ data }): Promise<ContactResult> => {
    const { recordContactHandler } = await import('./contact-attempts.effects')
    return recordContactHandler(data)
  })
