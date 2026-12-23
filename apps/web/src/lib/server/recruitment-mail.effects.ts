/* oxlint-disable effect/noThrowStatement, effect/noNewError -- server-function boundary as in talent.effects.ts. */
import { dispatchRecruitmentMail } from '@b2b-saas-starter/capabilities/recruitment-mail'
import {
  brevoDispatcherLayer,
  sendRecruitmentEmail
} from '@b2b-saas-starter/email/recruitment'
import { env } from 'cloudflare:workers'
import { Effect } from 'effect'
import { runCapabilities } from '../capabilities'
import { authorizedWorkspace } from './recruitment.effects'
import {
  type CancelInput,
  type Invitee,
  type MailData,
  type MailEntry,
  type QueueInput
} from './recruitment-mail'

const LIMIT = 50
const MAX_DELAY_MS = 30 * 86_400_000

export async function load(slug: string): Promise<MailData> {
  const { db, workspaceId } = await authorizedWorkspace(slug, 'recruit')
  const company = await db
    .prepare('SELECT name FROM workspaces WHERE id=?')
    .bind(workspaceId)
    .first<{ name: string }>()
  const invitees = await db
    .prepare(`SELECT i.candidate_id AS candidateId,i.job_id AS jobId,c.full_name AS name,
      j.title AS job,c.email
      FROM recruitment_job_invitations i
      JOIN recruitment_candidates c ON c.workspace_id=i.workspace_id AND c.id=i.candidate_id
      JOIN recruitment_jobs j ON j.workspace_id=i.workspace_id AND j.id=i.job_id
      WHERE i.workspace_id=?1 AND NOT EXISTS (SELECT 1 FROM recruitment_messages m
        WHERE m.workspace_id=i.workspace_id AND m.job_id=i.job_id
          AND m.candidate_id=i.candidate_id)
      ORDER BY i.created_at DESC,c.full_name LIMIT ?2`)
    .bind(workspaceId, LIMIT)
    .all<Invitee>()
  const log = await db
    .prepare(`SELECT m.id,m.candidate_id AS candidateId,m.job_id AS jobId,c.full_name AS name,
      j.title AS job,COALESCE(d.recipient,c.email) AS email,m.locale,m.status,m.reason,
      m.send_at AS sendAt,m.sent_at AS sentAt,COALESCE(d.attempt_count,0) AS attempts,
      CASE WHEN m.status='pending' AND d.status='temporary_failure'
        THEN d.next_attempt_at END AS retryAt
      FROM recruitment_messages m
      JOIN recruitment_candidates c ON c.workspace_id=m.workspace_id AND c.id=m.candidate_id
      JOIN recruitment_jobs j ON j.workspace_id=m.workspace_id AND j.id=m.job_id
      LEFT JOIN email_deliveries d ON d.id=m.id || ':' || m.generation
      WHERE m.workspace_id=?1 ORDER BY m.send_at DESC,m.id LIMIT ?2`)
    .bind(workspaceId, LIMIT)
    .all<MailEntry>()
  return {
    configured: brevoDispatcherLayer(env) !== null,
    company: company?.name ?? '',
    invitees: invitees.results,
    log: log.results
  }
}

async function dispatch(db: D1Database, workspaceId: string): Promise<void> {
  const transport = brevoDispatcherLayer(env)
  if (!transport) {
    return
  }
  await runCapabilities(
    dispatchRecruitmentMail(db, sendRecruitmentEmail, { workspaceId }).pipe(
      Effect.provide(transport)
    )
  )
}

/**
 * Records one message for a recorded invitation. A second request changes
 * nothing, unless the first one failed or was cancelled, so never reached them.
 */
export async function queue(input: QueueInput): Promise<boolean> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  if (!brevoDispatcherLayer(env)) {
    throw new Error('Validation: email is not connected')
  }
  const now = Date.now()
  const at = input.sendAt ? Date.parse(input.sendAt) : now
  if (!Number.isFinite(at) || at > now + MAX_DELAY_MS) {
    throw new Error('Validation: choose a time within 30 days')
  }
  const written = await db
    .prepare(`INSERT INTO recruitment_messages
      (id,workspace_id,candidate_id,job_id,template,locale,status,send_at,created_by_user_id,created_at)
      SELECT ?1,c.workspace_id,c.id,j.id,'job_invitation',?2,'pending',?3,?4,?5
      FROM recruitment_job_invitations i
      JOIN recruitment_candidates c ON c.workspace_id=i.workspace_id AND c.id=i.candidate_id
        AND c.email<>''
      JOIN recruitment_jobs j ON j.workspace_id=i.workspace_id AND j.id=i.job_id
        AND j.status='published'
      WHERE i.workspace_id=?6 AND i.candidate_id=?7 AND i.job_id=?8
      ON CONFLICT(workspace_id,job_id,candidate_id,template) DO UPDATE SET
        status='pending',reason=NULL,sent_at=NULL,locale=excluded.locale,
        send_at=excluded.send_at,created_by_user_id=excluded.created_by_user_id,
        generation=recruitment_messages.generation+1
        WHERE recruitment_messages.status IN ('failed','cancelled')`)
    .bind(
      `msg_${crypto.randomUUID()}`,
      input.locale,
      new Date(Math.max(at, now)).toISOString(),
      actorUserId,
      new Date(now).toISOString(),
      workspaceId,
      input.candidateId,
      input.jobId
    )
    .run()
  if (at <= now) {
    await dispatch(db, workspaceId)
  }
  return written.meta.changes > 0
}

/** Refused while an attempt is in flight: it may already be on its way. */
export async function cancel(input: CancelInput): Promise<boolean> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const written = await db
    .prepare(`UPDATE recruitment_messages SET status='cancelled',reason='by_user'
      WHERE workspace_id=?1 AND id=?2 AND status='pending' AND NOT EXISTS (
        SELECT 1 FROM email_deliveries d WHERE d.id=recruitment_messages.id || ':' ||
          recruitment_messages.generation AND d.status='queued')`)
    .bind(workspaceId, input.messageId)
    .run()
  return written.meta.changes > 0
}

export async function sendDue(slug: string): Promise<boolean> {
  const { db, workspaceId } = await authorizedWorkspace(slug, 'recruit')
  await dispatch(db, workspaceId)
  return true
}
