/* oxlint-disable effect/noNewError, effect/noThrowStatement -- validated server function boundary */
import { authorizedWorkspace } from './recruitment.effects'
import {
  dueFollowUpSql,
  interviewTodaySql,
  overdueFollowUpSql,
  pendingEvaluationSql,
  todayWindow
} from './recruitment-today-window'
import { type TodayFilter } from './recruitment-today'
import { type Assignment, type Review } from './recruitment-team'

export async function access(slug: string) {
  const { permission } = await authorizedWorkspace(slug, 'entry')
  return permission
}
export async function team(slug: string) {
  const { db, workspaceId } = await authorizedWorkspace(slug)
  const rows = await db
    .prepare(`SELECT m.id,u.name,u.email,coalesce(r.permission,'none') AS permission,j.title
 FROM workspace_members m JOIN user u ON m.userId=u.id
 LEFT JOIN recruitment_access r ON r.member_id=m.id AND r.workspace_id=m.workspaceId
 LEFT JOIN recruitment_jobs j ON j.id=r.job_id AND j.workspace_id=m.workspaceId
 WHERE m.workspaceId=? AND m.role='member' ORDER BY u.name,m.id`)
    .bind(workspaceId)
    .all<{
      id: string
      name: string
      email: string
      permission: string
      title: string | null
    }>()
  return rows.results
}
export async function change(input: Assignment) {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug)
  if (input.permission === 'none') {
    await db
      .prepare('DELETE FROM recruitment_access WHERE member_id=? AND workspace_id=?')
      .bind(input.memberId, workspaceId)
      .run()
    return
  }
  const row = await db
    .prepare(`INSERT INTO recruitment_access(member_id,workspace_id,permission,job_id)
 SELECT id,workspaceId,?,? FROM workspace_members WHERE id=? AND workspaceId=? AND role='member'
 ON CONFLICT(member_id) DO UPDATE SET permission=excluded.permission,job_id=excluded.job_id`)
    .bind(
      input.permission,
      input.permission === 'recruiter' ? null : input.jobId,
      input.memberId,
      workspaceId
    )
    .run()
  if (row.meta.changes !== 1) {
    throw new Error('Invalid member')
  }
}
const reviewSql = `SELECT a.id,c.full_name AS name,j.title,a.stage,r.permission,
 (SELECT count(*) FROM recruitment_hiring_activities h WHERE h.workspace_id=a.workspace_id AND h.application_id=a.id AND h.actor_user_id=m.userId AND h.kind='feedback') AS submitted
 FROM workspace_members m JOIN recruitment_access r ON r.member_id=m.id AND r.workspace_id=m.workspaceId
 JOIN recruitment_applications a ON a.workspace_id=r.workspace_id AND a.job_id=r.job_id
 JOIN recruitment_jobs j ON j.workspace_id=a.workspace_id AND j.id=a.job_id
 JOIN recruitment_candidates c ON c.workspace_id=a.workspace_id AND c.id=a.candidate_id
 WHERE m.userId=? AND m.workspaceId=? AND m.role='member'
 AND (r.permission='manager' OR (r.permission='interviewer' AND a.stage='interview'))`
export async function list(
  slug: string,
  page: number,
  options: { filter?: TodayFilter | undefined; timeZone?: string | undefined } = {}
) {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(slug, 'entry')
  if (!Number.isSafeInteger(page) || page < 0 || page > 1_000_000) {
    throw new Error('Invalid page')
  }
  // The same predicates as the Today metrics, with the assignee's own evaluations.
  let filterSql = ''
  let filterArgs: Array<string | null> = []
  if (options.filter === 'today') {
    const window = await todayWindow(options.timeZone ?? '')
    filterSql = `AND ${interviewTodaySql}`
    filterArgs = [window.start, window.end]
  } else if (options.filter === 'evaluation') {
    filterSql = `AND ${pendingEvaluationSql}`
    filterArgs = [new Date().toISOString(), actorUserId, actorUserId]
  } else if (options.filter) {
    const window = await todayWindow(options.timeZone ?? '')
    filterSql = `AND ${options.filter === 'due' ? dueFollowUpSql : overdueFollowUpSql}`
    filterArgs = [window.day, actorUserId, actorUserId]
  }
  const rows = await db
    .prepare(
      `${reviewSql} ${filterSql} ORDER BY a.created_at DESC,a.id DESC LIMIT 21 OFFSET ?`
    )
    .bind(actorUserId, workspaceId, ...filterArgs, page * 20)
    .all<{
      id: string
      name: string
      title: string
      stage: string
      permission: string
      submitted: number
    }>()
  return rows.results
}
export async function evaluate(input: Review) {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'entry'
  )
  if (
    !Number.isInteger(input.score) ||
    input.score < 1 ||
    input.score > 5 ||
    !input.details.trim() ||
    input.details.length > 2000
  ) {
    throw new Error('Invalid review')
  }
  const row = await db
    .prepare(`INSERT INTO recruitment_hiring_activities(id,workspace_id,application_id,actor_user_id,kind,details,score,created_at)
 SELECT ?,a.workspace_id,a.id,m.userId,'feedback',?,?,?
 FROM workspace_members m JOIN recruitment_access r ON r.member_id=m.id AND r.workspace_id=m.workspaceId
 JOIN recruitment_applications a ON a.workspace_id=r.workspace_id AND a.job_id=r.job_id
 WHERE m.userId=? AND m.workspaceId=? AND m.role='member' AND a.id=?
 AND (r.permission='manager' OR (r.permission='interviewer' AND a.stage='interview'))`)
    .bind(
      crypto.randomUUID(),
      input.details.trim(),
      input.score,
      new Date().toISOString(),
      actorUserId,
      workspaceId,
      input.applicationId
    )
    .run()
  if (row.meta.changes !== 1) {
    throw new Error('Review unavailable')
  }
}
