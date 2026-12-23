/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import {
  type ContactLog,
  type ContactResult,
  type LoadContactInput,
  type RecordContactInput
} from './contact-attempts'
import { calendarDay } from './follow-ups.effects'
import { todayWindow } from './recruitment-today-window'
import { authorizedWorkspace, clean } from './recruitment.effects'

const NOT_FOUND = 'Application not found in this workspace'

/** Recruiters and administrators only, like the contact details themselves. */
export async function loadContactLogHandler(
  input: LoadContactInput
): Promise<ContactLog> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
  const [company, attempts] = await Promise.all([
    db
      .prepare(`SELECT w.name FROM workspaces w
        JOIN recruitment_applications a ON a.workspace_id=w.id
        WHERE w.id=? AND a.id=?`)
      .bind(workspaceId, input.applicationId)
      .first<{ name: string }>(),
    db
      .prepare(`SELECT id,channel,outcome,call_back_on AS callBackOn,created_at AS createdAt
        FROM recruitment_contact_attempts WHERE workspace_id=? AND application_id=?
        ORDER BY created_at DESC,id DESC LIMIT 10`)
      .bind(workspaceId, input.applicationId)
      .all<ContactLog['attempts'][number]>()
  ])
  if (!company) {
    throw new Error(NOT_FOUND)
  }
  return { companyName: company.name, attempts: attempts.results }
}

export async function recordContactHandler(
  input: RecordContactInput
): Promise<ContactResult> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const later = input.outcome === 'call_later'
  const callBackOn = later ? calendarDay(input.callBackOn ?? '') : null
  const callBackAction = clean(input.callBackAction, 200)
  if (callBackOn !== null) {
    const { day } = await todayWindow(input.timeZone)
    if (callBackOn < day || !callBackAction) {
      throw new Error('Validation: choose today or a later day')
    }
  }
  const application = await db
    .prepare('SELECT id FROM recruitment_applications WHERE workspace_id=? AND id=?')
    .bind(workspaceId, input.applicationId)
    .first()
  if (!application) {
    throw new Error(NOT_FOUND)
  }
  const now = new Date().toISOString()
  const task = input.followUp
  // An application has one open follow-up, so a call back moves it or opens it.
  let followUp: D1PreparedStatement | null = null
  if (later && task) {
    followUp = db
      .prepare(`UPDATE recruitment_follow_ups SET due_on=?,revision=revision+1,updated_at=?
        WHERE workspace_id=? AND application_id=? AND id=? AND revision=?
        AND completed_at IS NULL`)
      .bind(callBackOn, now, workspaceId, input.applicationId, task.id, task.revision)
  } else if (later) {
    followUp = db
      .prepare(`INSERT INTO recruitment_follow_ups
        (id,workspace_id,application_id,owner_member_id,next_action,due_on,created_at,updated_at)
        SELECT ?,m.workspaceId,?,m.id,?,?,?,? FROM workspace_members m
        WHERE m.workspaceId=? AND m.userId=?
        ON CONFLICT(workspace_id,application_id) WHERE completed_at IS NULL DO NOTHING`)
      .bind(
        crypto.randomUUID(),
        input.applicationId,
        callBackAction,
        callBackOn,
        now,
        now,
        workspaceId,
        actorUserId
      )
  } else if (task && input.closeFollowUp) {
    followUp = db
      .prepare(`UPDATE recruitment_follow_ups
        SET outcome=?,completed_at=?,completed_by_user_id=?,revision=revision+1,updated_at=?
        WHERE workspace_id=? AND application_id=? AND id=? AND revision=?
        AND completed_at IS NULL`)
      .bind(
        input.outcome,
        now,
        actorUserId,
        now,
        workspaceId,
        input.applicationId,
        task.id,
        task.revision
      )
  }
  // One transaction: the attempt is written only if the follow-up change took
  // effect, so a stale task leaves no half-recorded contact behind.
  const attempt = db
    .prepare(`INSERT INTO recruitment_contact_attempts
      (id,workspace_id,application_id,actor_user_id,channel,outcome,call_back_on,created_at)
      SELECT ?,workspace_id,id,?,?,?,?,? FROM recruitment_applications
      WHERE workspace_id=? AND id=? ${followUp ? 'AND changes()=1' : ''}`)
    .bind(
      crypto.randomUUID(),
      actorUserId,
      input.channel,
      input.outcome,
      callBackOn,
      now,
      workspaceId,
      input.applicationId
    )
  const results = await db.batch(followUp ? [followUp, attempt] : [attempt])
  return results.every((result) => result.meta.changes === 1)
    ? { ok: true }
    : { ok: false, reason: 'stale' }
}
