import {
  EmailDelivery,
  type ClaimEmail,
  type EmailDeliveryRecord
} from '@b2b-saas-starter/email-delivery/email-delivery'
import { type D1Binding } from '@b2b-saas-starter/db/service'
import { Clock, DateTime, Effect } from 'effect'

/**
 * Sends the due recruitment messages. The message row is the schedule and the
 * result; `EmailDelivery` owns the claim, so two senders never both submit.
 * An attempt with no recorded answer is reported as unconfirmed, never resent.
 * The caller supplies the transport and decides whether one is configured.
 */
export type OutboxMail = {
  readonly template: 'job_invitation'
  readonly locale: 'ar' | 'en'
  readonly to: string
  readonly replyTo: string | undefined
  readonly name: string
  readonly job: string
  readonly company: string
}
type Due = {
  id: string
  workspace_id: string
  generation: number
  send_at: string
}
type Current = {
  template: OutboxMail['template']
  locale: OutboxMail['locale']
  email: string
  name: string
  job: string
  company: string
  reply_to: string | null
  blocked: string | null
}

/**
 * Read again at send time: the person, the job and the message may have changed
 * since the batch was read. A cancelled or re-queued message yields no row.
 */
function current(db: D1Binding, due: Due) {
  return db
    .prepare(`SELECT m.template,m.locale,c.email,c.full_name AS name,j.title AS job,
      w.name AS company,u.email AS reply_to,
      CASE
        WHEN EXISTS (SELECT 1 FROM recruitment_data_requests r
          WHERE r.workspace_id=m.workspace_id AND r.candidate_id=m.candidate_id
            AND r.kind='deletion' AND r.status='open') THEN 'deletion_requested'
        WHEN EXISTS (SELECT 1 FROM recruitment_applications a
          LEFT JOIN recruitment_offers o ON o.workspace_id=a.workspace_id AND o.application_id=a.id
          WHERE a.workspace_id=m.workspace_id AND a.candidate_id=m.candidate_id
            AND (a.stage='withdrawn' OR o.state='declined')) THEN 'declined'
        WHEN EXISTS (SELECT 1 FROM recruitment_applications a
          WHERE a.workspace_id=m.workspace_id AND a.candidate_id=m.candidate_id
            AND a.job_id=m.job_id) THEN 'applied'
        WHEN j.status<>'published' THEN 'job_closed'
        WHEN c.email='' THEN 'no_address'
      END AS blocked
      FROM recruitment_messages m
      JOIN recruitment_candidates c ON c.workspace_id=m.workspace_id AND c.id=m.candidate_id
      JOIN recruitment_jobs j ON j.workspace_id=m.workspace_id AND j.id=m.job_id
      JOIN workspaces w ON w.id=m.workspace_id
      LEFT JOIN user u ON u.id=m.created_by_user_id
      WHERE m.id=? AND m.status='pending' AND m.generation=?`)
    .bind(due.id, due.generation)
    .first<Current>()
}

/** Acceptance is written even over a cancellation that arrived too late. */
function settle(
  db: D1Binding,
  due: Due,
  status: 'sent' | 'failed' | 'cancelled' | 'unconfirmed',
  reason: string | null,
  sentAt: string | null = null
) {
  return db
    .prepare(`UPDATE recruitment_messages SET status=?1,reason=?2,sent_at=?3
      WHERE id=?4 AND generation=?5 AND (status='pending' OR (?1='sent' AND status='cancelled'))`)
    .bind(status, reason, sentAt, due.id, due.generation)
    .run()
}

function finished(record: EmailDeliveryRecord | null) {
  if (record === null) {
    return null
  }
  if (record.acceptedAt !== null) {
    return { status: 'sent', reason: null, sentAt: record.acceptedAt } as const
  }
  if (record.status === 'failed' || record.status === 'suppressed') {
    return { status: 'failed', reason: record.reason, sentAt: null } as const
  }
  if (record.status === 'ambiguous') {
    return { status: 'unconfirmed', reason: record.reason, sentAt: null } as const
  }
  return null
}

export function dispatchRecruitmentMail<E, R>(
  db: D1Binding,
  send: (claim: ClaimEmail, mail: OutboxMail) => Effect.Effect<unknown, E, R>,
  options: { readonly workspaceId?: string; readonly limit?: number } = {}
) {
  const one = Effect.fn('RecruitmentMail.dispatchOne')(function* (
    due: Due,
    now: string
  ) {
    const delivery = yield* EmailDelivery
    const id = `${due.id}:${due.generation}`
    const before = yield* delivery.get(id)
    const done = finished(before)
    if (done) {
      yield* Effect.promise(() =>
        settle(db, due, done.status, done.reason, done.sentAt)
      )
      return
    }
    if (before?.status === 'queued') {
      // Claimed and never answered. While the lease runs, someone is sending.
      if (before.nextAttemptAt <= now) {
        yield* delivery.abandon(id, 'no_answer')
        yield* Effect.promise(() => settle(db, due, 'unconfirmed', 'no_answer'))
      }
      return
    }
    const found = yield* Effect.promise(() => current(db, due))
    if (!found) {
      return
    }
    const recipient = found.email.toLowerCase().trim()
    let blocked = found.blocked
    if (!blocked && before && before.recipient !== recipient) {
      blocked = 'address_changed'
    }
    if (blocked) {
      yield* delivery.abandon(id)
      yield* Effect.promise(() => settle(db, due, 'cancelled', blocked))
      return
    }
    yield* send(
      {
        id,
        purpose: 'recruitment',
        recipient,
        userId: null,
        workspaceId: due.workspace_id,
        referenceId: due.id,
        // The retry window is one day from the chosen time.
        queuedAt: due.send_at
      },
      {
        template: found.template,
        locale: found.locale,
        to: recipient,
        replyTo: found.reply_to ?? undefined,
        name: found.name,
        job: found.job,
        company: found.company
      }
      // The failure is already on the delivery record, read back below.
    ).pipe(Effect.ignore)
    const after = finished(yield* delivery.get(id))
    if (after) {
      yield* Effect.promise(() =>
        settle(db, due, after.status, after.reason, after.sentAt)
      )
    }
  })
  return Effect.gen(function* () {
    const now = DateTime.formatIso(DateTime.makeUnsafe(yield* Clock.currentTimeMillis))
    // Messages waiting out a backoff are left out so they cannot fill the batch.
    const due = yield* Effect.promise(() =>
      db
        .prepare(`SELECT m.id,m.workspace_id,m.generation,m.send_at FROM recruitment_messages m
          LEFT JOIN email_deliveries d ON d.id=m.id || ':' || m.generation
          WHERE m.status='pending' AND m.send_at<=?1 AND (?2='' OR m.workspace_id=?2)
            AND (d.id IS NULL OR d.status NOT IN ('queued','temporary_failure')
              OR d.next_attempt_at<=?1)
          ORDER BY m.send_at,m.id LIMIT ?3`)
        .bind(now, options.workspaceId ?? '', options.limit ?? 20)
        .all<Due>()
    )
    for (const message of due.results) {
      yield* one(message, now)
    }
    return due.results.length
  })
}
