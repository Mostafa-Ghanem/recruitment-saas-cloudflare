/**
 * Failure injection for the delayed recruitment send (the background minute
 * cron). Real D1 with every migration, the real delivery record and the real
 * Brevo transport; only the HTTP call to the provider is stubbed.
 *
 * Ways it can fail, each covered below:
 *  1. A message goes out before its chosen time.
 *  2. A later run sends an accepted message again.
 *  3. Two runs at once both submit it.
 *  4. A crash between submit and record resends it (answer never recorded),
 *     or loses the acceptance (delivery recorded, message not).
 *  5. A refusal (429) is retried early, never retried, or starves newer mail.
 *  6. An answer that may have sent it (500, timeout, lost connection) is resent.
 *  7. A permanent refusal (400) is retried.
 *  8. Retries, or a long outage, run past one day from the chosen time.
 *  9. Without a key something is sent or the message is consumed.
 * 10. The person was deleted, asked for deletion, withdrew, declined or already
 *     applied, the job closed, or the address is empty.
 * 11. The address changes between attempts and the new one gets a retry.
 * 12. One company's run sends, or reads the data of, another company's message.
 * 13. A cancel, or a cancel and re-queue, lands after the run read its batch.
 */
import {
  brevoDispatcherLayer,
  sendRecruitmentEmail
} from '@b2b-saas-starter/email/recruitment'
import { LiveEmailDelivery } from '@b2b-saas-starter/email-delivery/email-delivery.live'
import { expect, layer } from '@effect/vitest'
import { DateTime, Effect, Layer, Schema } from 'effect'
import { TestClock } from 'effect/testing'
import { vi } from 'vite-plus/test'

import { dispatchRecruitmentMail } from './recruitment-mail.ts'
import { LIVE_SUITE_TIMEOUT, TestD1, TestDatabase } from './testing/live-harness.ts'

const NOW = Date.parse('2026-10-01T09:00:00.000Z')
const MINUTE = 60_000
const HOUR = 60 * MINUTE
function at(offset: number) {
  return DateTime.formatIso(DateTime.makeUnsafe(NOW + offset))
}

type Provider = () => Response | Promise<Response>
function accepted() {
  return Response.json({ messageId: 'brevo_1' }, { status: 201 })
}
function status(code: number): Provider {
  return () => new Response('{}', { status: code })
}
/** What the stubbed provider answers next, and what it was handed. */
type Outbox = {
  answer: Provider
  readonly submitted: Array<{ to: string; replyTo: string | undefined; html: string }>
}
const brevo: Outbox = {
  answer: accepted,
  submitted: []
}
const decodeSubmission = Schema.decodeUnknownSync(
  Schema.fromJsonString(
    Schema.Struct({
      to: Schema.Tuple([Schema.Struct({ email: Schema.String })]),
      replyTo: Schema.optionalKey(Schema.Struct({ email: Schema.String })),
      htmlContent: Schema.String
    })
  )
)

// oxlint-disable effect/noGlobals -- the provider boundary is global fetch
/** Replaces the provider's HTTP endpoint only; D1's own requests pass through. */
const StubbedBrevo = Layer.effectDiscard(
  Effect.acquireRelease(
    Effect.sync(() => {
      const realFetch = globalThis.fetch
      vi.stubGlobal('fetch', (url: string | URL | Request, init?: RequestInit) => {
        if (url !== 'https://api.brevo.com/v3/smtp/email') {
          return realFetch(url, init)
        }
        const body = decodeSubmission(init?.body)
        brevo.submitted.push({
          to: body.to[0].email,
          replyTo: body.replyTo?.email,
          html: body.htmlContent
        })
        return Promise.resolve(brevo.answer())
      })
    }),
    () => Effect.sync(() => vi.unstubAllGlobals())
  )
)
// oxlint-enable effect/noGlobals

const env = { BREVO_API_KEY: 'test-key', BREVO_SENDER_EMAIL: 'jobs@live.test' }

function sql(statement: string, ...values: Array<unknown>) {
  return Effect.gen(function* () {
    const d1 = yield* TestD1
    return yield* Effect.promise(() =>
      d1
        .prepare(statement)
        .bind(...values)
        .all<Record<string, unknown>>()
    )
  })
}

function run(scope: { readonly workspaceId?: string } = {}) {
  return Effect.gen(function* () {
    const d1 = yield* TestD1
    const transport = brevoDispatcherLayer(env)
    if (!transport) {
      return yield* Effect.die('transport not configured')
    }
    return yield* dispatchRecruitmentMail(d1, sendRecruitmentEmail, scope).pipe(
      Effect.provide(Layer.merge(LiveEmailDelivery, transport))
    )
  })
}

/** Empties the outbox, resets the clock and the provider. */
const reset = Effect.gen(function* () {
  yield* TestClock.setTime(NOW)
  brevo.answer = accepted
  brevo.submitted.length = 0
  for (const table of [
    'recruitment_data_requests',
    'recruitment_offers',
    'recruitment_jobs',
    'recruitment_candidates',
    'email_deliveries'
  ]) {
    yield* sql(`DELETE FROM ${table}`)
  }
})

/** One published job, one person and one pending message, all named after `key`. */
function message(key: string, { sendAt = at(0), workspaceId = 'wrk_live' } = {}) {
  return Effect.gen(function* () {
    yield* sql(
      `INSERT INTO recruitment_jobs (id,workspace_id,title,status,created_at,updated_at)
        VALUES (?1,?2,?3,'published',?4,?4)`,
      `job_${key}`,
      workspaceId,
      `Job ${key}`,
      at(0)
    )
    yield* sql(
      `INSERT INTO recruitment_candidates (id,workspace_id,full_name,email,created_at)
        VALUES (?,?,?,?,?)`,
      `can_${key}`,
      workspaceId,
      `Person ${key}`,
      ` ${key.toUpperCase()}@Person.test `,
      at(0)
    )
    yield* sql(
      `INSERT INTO recruitment_messages (id,workspace_id,candidate_id,job_id,template,
        locale,status,send_at,created_by_user_id,created_at)
        VALUES (?,?,?,?,'job_invitation','en','pending',?,'usr_owner',?)`,
      `msg_${key}`,
      workspaceId,
      `can_${key}`,
      `job_${key}`,
      sendAt,
      at(0)
    )
  })
}

function stored(key: string) {
  return Effect.map(
    sql(
      `SELECT m.status,m.reason,m.sent_at AS sentAt,d.status AS delivery,
        d.attempt_count AS attempts
        FROM recruitment_messages m
        LEFT JOIN email_deliveries d ON d.id=m.id || ':' || m.generation
        WHERE m.id=?`,
      `msg_${key}`
    ),
    (rows) => rows.results[0]
  )
}

/** The state a sender leaves when it dies after claiming: no answer recorded. */
function claimedByDeadSender(key: string) {
  return sql(
    `INSERT INTO email_deliveries (id,reference_id,purpose,recipient,workspace_id,status,
      created_at,updated_at,retry_until,next_attempt_at,attempt_count,uncertain,token,revision)
      VALUES (?1,?2,'recruitment',?3,'wrk_live','queued',?4,?4,?5,?6,1,0,'dead',0)`,
    `msg_${key}:1`,
    `msg_${key}`,
    `${key}@person.test`,
    at(0),
    at(24 * HOUR),
    at(5 * MINUTE)
  )
}

layer(Layer.merge(TestDatabase, StubbedBrevo), { timeout: LIVE_SUITE_TIMEOUT })(
  'Delayed recruitment email',
  (it) => {
    it.effect('waits for the chosen time, then sends once', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a', { sendAt: at(HOUR) })
        expect(yield* run()).toBe(0)
        expect(brevo.submitted).toHaveLength(0)

        yield* TestClock.setTime(NOW + HOUR)
        yield* run()
        expect(brevo.submitted).toHaveLength(1)
        expect(brevo.submitted[0]).toMatchObject({
          to: 'a@person.test',
          replyTo: 'owner@live.test'
        })
        expect(brevo.submitted[0]?.html).toContain('Job a')
        expect(yield* stored('a')).toMatchObject({
          status: 'sent',
          sentAt: at(HOUR),
          delivery: 'accepted'
        })

        yield* TestClock.setTime(NOW + 2 * HOUR)
        expect(yield* run()).toBe(0)
        expect(brevo.submitted).toHaveLength(1)
      })
    )

    it.effect('submits once when two runs overlap', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        yield* Effect.all([run(), run()], { concurrency: 'unbounded' })
        expect(brevo.submitted).toHaveLength(1)
        expect(yield* stored('a')).toMatchObject({ status: 'sent', attempts: 1 })
      })
    )

    it.effect('records a crashed send as unconfirmed and never resends it', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        yield* claimedByDeadSender('a')
        // While the lease runs, the other sender may still be submitting.
        expect(yield* run()).toBe(0)
        expect(yield* stored('a')).toMatchObject({ status: 'pending' })

        yield* TestClock.setTime(NOW + 5 * MINUTE)
        yield* run()
        yield* run()
        expect(brevo.submitted).toHaveLength(0)
        expect(yield* stored('a')).toMatchObject({
          status: 'unconfirmed',
          reason: 'no_answer'
        })
      })
    )

    it.effect('recovers an acceptance that was never written to the message', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        yield* run()
        yield* sql(`UPDATE recruitment_messages SET status='pending',sent_at=NULL`)
        yield* TestClock.setTime(NOW + HOUR)
        yield* run()
        expect(brevo.submitted).toHaveLength(1)
        expect(yield* stored('a')).toMatchObject({ status: 'sent', sentAt: at(0) })
      })
    )

    it.effect('retries a 429 after its backoff without holding up newer mail', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        brevo.answer = status(429)
        yield* run()
        expect(yield* stored('a')).toMatchObject({
          status: 'pending',
          delivery: 'temporary_failure'
        })

        brevo.answer = accepted
        yield* message('b')
        yield* TestClock.setTime(NOW + MINUTE - 1)
        expect(yield* run()).toBe(1)
        expect(brevo.submitted.map((mail) => mail.to)).toEqual([
          'a@person.test',
          'b@person.test'
        ])

        yield* TestClock.setTime(NOW + MINUTE)
        yield* run()
        expect(yield* stored('a')).toMatchObject({ status: 'sent', attempts: 2 })
      })
    )

    for (const [name, answer] of [
      ['a 500', status(500)],
      ['a timeout', () => Promise.reject(new DOMException('slow', 'TimeoutError'))],
      ['a lost connection', () => Promise.reject(new TypeError('fetch failed'))]
    ] as const) {
      it.effect(`never resends after ${name}`, () =>
        Effect.gen(function* () {
          yield* reset
          yield* message('a')
          brevo.answer = answer
          yield* run()
          yield* TestClock.setTime(NOW + HOUR)
          yield* run()
          expect(brevo.submitted).toHaveLength(1)
          expect(yield* stored('a')).toMatchObject({
            status: 'unconfirmed',
            reason: 'timeout'
          })
        })
      )
    }

    it.effect('fails a permanent refusal at once', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        brevo.answer = status(400)
        yield* run()
        yield* TestClock.setTime(NOW + HOUR)
        yield* run()
        expect(brevo.submitted).toHaveLength(1)
        expect(yield* stored('a')).toMatchObject({
          status: 'failed',
          reason: 'provider_rejected'
        })
      })
    )

    it.effect('gives up one day after the chosen time', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        yield* message('late', { sendAt: at(-24 * HOUR) })
        brevo.answer = status(503)
        yield* run()
        expect(yield* stored('late')).toMatchObject({
          status: 'failed',
          reason: 'retry_window_expired'
        })
        expect(brevo.submitted.map((mail) => mail.to)).toEqual(['a@person.test'])

        yield* TestClock.setTime(NOW + 24 * HOUR)
        yield* run()
        expect(brevo.submitted).toHaveLength(1)
        expect(yield* stored('a')).toMatchObject({
          status: 'failed',
          reason: 'retry_window_expired'
        })
      })
    )

    it.effect('leaves the message alone while no key is set', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        expect(
          brevoDispatcherLayer({ BREVO_SENDER_EMAIL: 'jobs@live.test' })
        ).toBeNull()
        expect(brevoDispatcherLayer({ ...env, BREVO_API_KEY: '' })).toBeNull()
        expect(brevo.submitted).toHaveLength(0)
        expect(yield* stored('a')).toMatchObject({ status: 'pending', delivery: null })
      })
    )

    it.effect('cancels instead of sending once the person or job has changed', () =>
      Effect.gen(function* () {
        yield* reset
        const keys = ['erase', 'withdrew', 'declined', 'applied', 'closed', 'noaddress']
        for (const key of [...keys, 'deleted']) {
          yield* message(key)
        }
        yield* sql(
          `INSERT INTO recruitment_data_requests (id,workspace_id,kind,candidate_id,
          received_on,status,created_by_user_id,created_at)
          VALUES ('req','wrk_live','deletion','can_erase',?1,'open','usr_owner',?1)`,
          at(0)
        )
        // An application to any job of this company counts.
        for (const [key, job, stage] of [
          ['withdrew', 'job_applied', 'withdrawn'],
          ['declined', 'job_closed', 'offer'],
          ['applied', 'job_applied', 'new']
        ] as const) {
          yield* sql(
            `INSERT INTO recruitment_applications (id,workspace_id,job_id,candidate_id,
            stage,created_at,updated_at) VALUES (?1,'wrk_live',?2,?3,?4,?5,?5)`,
            `app_${key}`,
            job,
            `can_${key}`,
            stage,
            at(0)
          )
        }
        yield* sql(
          `INSERT INTO recruitment_offers (id,workspace_id,application_id,version,currency,
          basic,state,created_by_user_id,created_at)
          VALUES ('off','wrk_live','app_declined',1,'EGP',1,'declined','usr_owner',?)`,
          at(0)
        )
        yield* sql(`UPDATE recruitment_jobs SET status='closed' WHERE id='job_closed'`)
        yield* sql(
          `UPDATE recruitment_candidates SET email='' WHERE id='can_noaddress'`
        )
        yield* sql(`DELETE FROM recruitment_candidates WHERE id='can_deleted'`)

        yield* run()
        expect(brevo.submitted).toHaveLength(0)
        const reasons = yield* sql(
          `SELECT id,status,reason FROM recruitment_messages ORDER BY id`
        )
        expect(reasons.results).toEqual(
          [
            ['applied', 'applied'],
            ['closed', 'job_closed'],
            ['declined', 'declined'],
            ['erase', 'deletion_requested'],
            ['noaddress', 'no_address'],
            ['withdrew', 'declined']
          ].map(([key, reason]) => ({ id: `msg_${key}`, status: 'cancelled', reason }))
        )
      })
    )

    it.effect('does not retry to an address that changed between attempts', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        brevo.answer = status(429)
        yield* run()
        brevo.answer = accepted
        yield* sql(`UPDATE recruitment_candidates SET email='other@person.test'`)
        yield* TestClock.setTime(NOW + MINUTE)
        yield* run()
        expect(brevo.submitted).toHaveLength(1)
        expect(yield* stored('a')).toMatchObject({
          status: 'cancelled',
          reason: 'address_changed',
          delivery: 'failed'
        })
      })
    )

    it.effect("keeps a company's run to its own messages and data", () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        yield* message('b', { workspaceId: 'wrk_other' })
        yield* run({ workspaceId: 'wrk_other' })
        expect(brevo.submitted.map((mail) => mail.to)).toEqual(['b@person.test'])
        expect(brevo.submitted[0]?.html).toContain('Other Lab')
        expect(brevo.submitted[0]?.html).not.toContain('Live Lab')
        expect(yield* stored('a')).toMatchObject({ status: 'pending', delivery: null })
      })
    )

    it.effect('does not send what was cancelled or rescheduled during the run', () =>
      Effect.gen(function* () {
        yield* reset
        yield* message('a')
        yield* message('b')
        yield* message('c')
        const d1 = yield* TestD1
        // While the first message is with the provider, a recruiter cancels the
        // first two, and cancels and re-queues the third for later.
        brevo.answer = () => {
          brevo.answer = accepted
          return d1
            .batch([
              d1.prepare(
                `UPDATE recruitment_messages SET status='cancelled',reason='by_user'
                WHERE id IN ('msg_a','msg_b')`
              ),
              d1
                .prepare(
                  `UPDATE recruitment_messages SET generation=2,send_at=? WHERE id='msg_c'`
                )
                .bind(at(HOUR))
            ])
            .then(accepted)
        }
        yield* run()
        expect(brevo.submitted.map((mail) => mail.to)).toEqual(['a@person.test'])
        // The first was already on its way, so its acceptance wins.
        expect(yield* stored('a')).toMatchObject({ status: 'sent' })
        expect(yield* stored('b')).toMatchObject({
          status: 'cancelled',
          reason: 'by_user'
        })

        yield* TestClock.setTime(NOW + HOUR)
        yield* run()
        expect(brevo.submitted.map((mail) => mail.to)).toEqual([
          'a@person.test',
          'c@person.test'
        ])
      })
    )
  }
)
