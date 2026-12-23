import { type ClaimEmail } from '@b2b-saas-starter/email-delivery/email-delivery'
import { hasValue } from '@b2b-saas-starter/env/server'
import { Effect, Layer, Option, Schema } from 'effect'
import {
  EmailDispatcher,
  EmailSendError,
  renderMessage,
  type EmailSendFailureKind
} from './index.ts'
import {
  recruitmentTemplates,
  type RecruitmentLocale,
  type RecruitmentTemplate
} from './recruitment-copy.ts'
import { dispatchTrackedEmail } from './tracked.ts'

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email'
const Accepted = Schema.Struct({ messageId: Schema.optionalKey(Schema.String) })
const decodeAccepted = Schema.decodeUnknownOption(Accepted)
const encodeBody = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown))

export type BrevoEnv = {
  readonly BREVO_API_KEY?: string | undefined
  readonly BREVO_SENDER_EMAIL?: string | undefined
}

/**
 * Only refusals that certainly did not take the message are retried. A timeout
 * or a server error may have sent it, so it is ambiguous and never resent.
 */
function failureKind(status: number): EmailSendFailureKind {
  // A bad key or an unverified account is our configuration, not the recipient.
  if ([401, 402, 403, 429, 502, 503].includes(status)) {
    return 'transient'
  }
  if (status >= 500) {
    return 'ambiguous'
  }
  return 'permanent'
}

/** `null` while Brevo is not configured: the caller then sends nothing at all. */
export function brevoDispatcherLayer(
  env: BrevoEnv
): Layer.Layer<EmailDispatcher> | null {
  const key = env.BREVO_API_KEY
  const sender = env.BREVO_SENDER_EMAIL
  if (!hasValue(key) || !hasValue(sender)) {
    return null
  }
  return Layer.succeed(EmailDispatcher, {
    send: Effect.fn('BrevoEmail.send')(function* (message) {
      const { html, text } = yield* renderMessage(message)
      function fail(kind: EmailSendFailureKind) {
        return new EmailSendError({
          message: 'Brevo did not accept the message',
          to: message.to,
          subject: message.subject,
          failureKind: kind
        })
      }
      let replyTo: { email: string } | undefined
      if (message.replyTo) {
        replyTo = { email: message.replyTo }
      }
      const response = yield* Effect.tryPromise({
        try: () =>
          // oxlint-disable-next-line effect/noGlobals -- the provider transport; E2E replaces global fetch with a local stub
          fetch(BREVO_URL, {
            method: 'POST',
            headers: { 'api-key': key, 'content-type': 'application/json' },
            body: encodeBody({
              sender: { email: sender },
              to: [{ email: message.to }],
              replyTo,
              subject: message.subject,
              htmlContent: html,
              textContent: text
            }),
            signal: AbortSignal.timeout(10_000)
          }),
        catch: () => fail('ambiguous')
      })
      if (!response.ok) {
        return yield* Effect.fail(fail(failureKind(response.status)))
      }
      // The status already says accepted; a missing id only loses correlation.
      const body = decodeAccepted(
        yield* Effect.promise(() => response.json().catch(() => null))
      )
      return {
        mode: 'brevo',
        to: message.to,
        subject: message.subject,
        providerMessageId: Option.getOrUndefined(body)?.messageId
      } as const
    })
  })
}

const direction = { ar: 'rtl', en: 'ltr' } as const

export type RecruitmentMail = {
  readonly template: RecruitmentTemplate
  readonly locale: RecruitmentLocale
  readonly to: string
  readonly replyTo: string | undefined
  readonly name: string
  readonly job: string
  readonly company: string
}

/** One claimed attempt. The outcome is read back from the delivery record. */
export function sendRecruitmentEmail(claim: ClaimEmail, mail: RecruitmentMail) {
  const copy = recruitmentTemplates[mail.template][mail.locale]
  return dispatchTrackedEmail(claim, {
    to: mail.to,
    replyTo: mail.replyTo,
    subject: copy.subject(mail.job, mail.company),
    element: (
      <html lang={mail.locale} dir={direction[mail.locale]}>
        <body>
          {copy.body(mail.name, mail.job, mail.company).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </body>
      </html>
    )
  })
}
