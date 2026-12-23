import { dispatchRecruitmentMail } from '@b2b-saas-starter/capabilities/recruitment-mail'
import {
  selectCapabilitiesLayer,
  starterEnv
} from '@b2b-saas-starter/capabilities/runtime'
import {
  brevoDispatcherLayer,
  sendRecruitmentEmail
} from '@b2b-saas-starter/email/recruitment'
import { withTriggerScope } from '@b2b-saas-starter/logger'
import { Effect, Layer } from 'effect'
import { type Env } from './queue-consumer.ts'

/** Delayed and retried recruitment email. Does nothing without a provider. */
export function sendRecruitmentMail(env: Env): Effect.Effect<void, unknown> {
  const transport = brevoDispatcherLayer(env)
  const db = env.DB
  if (!transport || !db) {
    return Effect.void
  }
  return withTriggerScope(
    { service: 'background', event: 'recruitment_mail', env },
    dispatchRecruitmentMail(db, sendRecruitmentEmail).pipe(
      Effect.tap((due) => Effect.annotateLogsScoped({ due })),
      Effect.asVoid,
      Effect.provide(Layer.merge(selectCapabilitiesLayer(starterEnv(env)), transport))
    )
  )
}
