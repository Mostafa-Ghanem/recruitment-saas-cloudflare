/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import {
  type CompleteFollowUpInput,
  type FollowUpBoard,
  type FollowUpResult,
  type LoadFollowUpInput,
  type OpenFollowUp,
  type SaveFollowUpInput
} from './follow-ups'
import { assignedSql, todayWindow } from './recruitment-today-window'
import { authorizedWorkspace, clean } from './recruitment.effects'

/** The same refusal for other companies, missing rows and unassigned viewers. */
const NOT_FOUND = 'Application not found in this workspace'

/**
 * Who may own a task on a job: whoever administers recruitment, a recruiter, or
 * someone assigned to that job, since nobody else can open the application.
 * Expects `m` to be a workspace_members row of the authorized workspace.
 */
const eligibleOwnerSql = `(m.role IN ('owner','admin') OR EXISTS (
  SELECT 1 FROM recruitment_access r
  WHERE r.member_id=m.id AND r.workspace_id=m.workspaceId
  AND (r.permission='recruiter' OR r.job_id=?)))`

/** A real calendar day, so text comparison with the viewer's day is exact. */
export function calendarDay(value: string): string {
  const parsed = Date.parse(`${value}T00:00:00Z`)
  if (
    !/^2[01]\d{2}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(parsed) ||
    new Date(parsed).toISOString().slice(0, 10) !== value
  ) {
    throw new Error('Validation: choose a valid day')
  }
  return value
}

export async function loadFollowUpHandler(
  input: LoadFollowUpInput
): Promise<FollowUpBoard> {
  const { db, workspaceId, permission, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'entry'
  )
  if (permission === 'none') {
    throw new Error(NOT_FOUND)
  }
  const { day: today } = await todayWindow(input.timeZone)
  const assigned = permission === 'manager' || permission === 'interviewer'
  const application = await db
    .prepare(`SELECT a.job_id FROM recruitment_applications a
      WHERE a.workspace_id=? AND a.id=? ${assigned ? `AND ${assignedSql}` : ''}`)
    .bind(workspaceId, input.applicationId, ...(assigned ? [actorUserId] : []))
    .first<{ job_id: string }>()
  if (!application) {
    throw new Error(NOT_FOUND)
  }
  const open = await db
    .prepare(`SELECT p.id,p.next_action AS nextAction,p.due_on AS dueOn,
      p.owner_member_id AS ownerMemberId,u.name AS ownerName,p.revision
      FROM recruitment_follow_ups p
      LEFT JOIN workspace_members m ON m.id=p.owner_member_id AND m.workspaceId=p.workspace_id
      LEFT JOIN user u ON u.id=m.userId
      WHERE p.workspace_id=? AND p.application_id=? AND p.completed_at IS NULL
      ${assigned ? 'AND m.userId=?' : ''}`)
    .bind(workspaceId, input.applicationId, ...(assigned ? [actorUserId] : []))
    .first<OpenFollowUp>()
  // An assignee gets their own open task, never the recruiters' history.
  if (assigned) {
    return { today, canPlan: false, open, closed: [], owners: [] }
  }
  // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
  const [closed, owners] = await Promise.all([
    db
      .prepare(`SELECT p.id,p.next_action AS nextAction,p.outcome,u.name AS ownerName,
        p.completed_at AS completedAt
        FROM recruitment_follow_ups p
        LEFT JOIN workspace_members m ON m.id=p.owner_member_id AND m.workspaceId=p.workspace_id
        LEFT JOIN user u ON u.id=m.userId
        WHERE p.workspace_id=? AND p.application_id=? AND p.completed_at IS NOT NULL
        ORDER BY p.completed_at DESC,p.id DESC LIMIT 10`)
      .bind(workspaceId, input.applicationId)
      .all<FollowUpBoard['closed'][number]>(),
    db
      .prepare(`SELECT m.id,u.name FROM workspace_members m JOIN user u ON u.id=m.userId
        WHERE m.workspaceId=? AND ${eligibleOwnerSql} ORDER BY u.name,m.id LIMIT 200`)
      .bind(workspaceId, application.job_id)
      .all<{ id: string; name: string }>()
  ])
  return {
    today,
    canPlan: true,
    open,
    closed: closed.results,
    owners: owners.results
  }
}

export async function saveFollowUpHandler(
  input: SaveFollowUpInput
): Promise<FollowUpResult> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const nextAction = clean(input.nextAction, 200)
  const dueOn = calendarDay(input.dueOn)
  if (nextAction.length < 2) {
    throw new Error('Validation: say what happens next')
  }
  const application = await db
    .prepare(
      'SELECT job_id FROM recruitment_applications WHERE workspace_id=? AND id=?'
    )
    .bind(workspaceId, input.applicationId)
    .first<{ job_id: string }>()
  if (!application) {
    throw new Error(NOT_FOUND)
  }
  if (input.ownerMemberId) {
    const owner = await db
      .prepare(`SELECT m.id FROM workspace_members m
        WHERE m.workspaceId=? AND m.id=? AND ${eligibleOwnerSql}`)
      .bind(workspaceId, input.ownerMemberId, application.job_id)
      .first()
    if (!owner) {
      throw new Error('Validation: the owner has no recruitment access here')
    }
  }
  const now = new Date().toISOString()
  // The unique index on open tasks settles two people planning at once.
  const write = input.current
    ? db
        .prepare(`UPDATE recruitment_follow_ups
          SET next_action=?,due_on=?,owner_member_id=?,revision=revision+1,updated_at=?
          WHERE workspace_id=? AND application_id=? AND id=? AND revision=?
          AND completed_at IS NULL`)
        .bind(
          nextAction,
          dueOn,
          input.ownerMemberId,
          now,
          workspaceId,
          input.applicationId,
          input.current.id,
          input.current.revision
        )
    : db
        .prepare(`INSERT INTO recruitment_follow_ups
          (id,workspace_id,application_id,owner_member_id,next_action,due_on,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?)
          ON CONFLICT(workspace_id,application_id) WHERE completed_at IS NULL DO NOTHING`)
        .bind(
          crypto.randomUUID(),
          workspaceId,
          input.applicationId,
          input.ownerMemberId,
          nextAction,
          dueOn,
          now,
          now
        )
  const result = await write.run()
  return result.meta.changes === 0 ? { ok: false, reason: 'stale' } : { ok: true }
}

export async function completeFollowUpHandler(
  input: CompleteFollowUpInput
): Promise<FollowUpResult> {
  const { db, workspaceId, permission, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'entry'
  )
  if (permission === 'none') {
    throw new Error(NOT_FOUND)
  }
  const assigned = permission === 'manager' || permission === 'interviewer'
  // Assignees never see contact details, so they cannot report a contact.
  if (assigned && input.outcome !== 'done') {
    throw new Error('Validation: only recruiters record a contact outcome')
  }
  const own = assigned
    ? `AND EXISTS (SELECT 1 FROM workspace_members o
        WHERE o.id=recruitment_follow_ups.owner_member_id
        AND o.workspaceId=recruitment_follow_ups.workspace_id AND o.userId=?)
      AND EXISTS (SELECT 1 FROM recruitment_applications a
        WHERE a.workspace_id=recruitment_follow_ups.workspace_id
        AND a.id=recruitment_follow_ups.application_id AND ${assignedSql})`
    : ''
  const now = new Date().toISOString()
  const result = await db
    .prepare(`UPDATE recruitment_follow_ups
      SET outcome=?,completed_at=?,completed_by_user_id=?,revision=revision+1,updated_at=?
      WHERE workspace_id=? AND application_id=? AND id=? AND revision=?
      AND completed_at IS NULL ${own}`)
    .bind(
      input.outcome,
      now,
      actorUserId,
      now,
      workspaceId,
      input.applicationId,
      input.followUpId,
      input.revision,
      ...(assigned ? [actorUserId, actorUserId] : [])
    )
    .run()
  return result.meta.changes === 0 ? { ok: false, reason: 'stale' } : { ok: true }
}
