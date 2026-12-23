/* oxlint-disable effect/noNewError, effect/noThrowStatement -- validated server function boundary */
import { checkedEvaluation, sameCriteriaSql } from './evaluation-record'
import { authorizedWorkspace } from './recruitment.effects'
import {
  dueFollowUpSql,
  interviewTodaySql,
  overdueFollowUpSql,
  pendingEvaluationSql,
  todayWindow
} from './recruitment-today-window'
import { type TodayFilter } from './recruitment-today'
import { type Assignment, type AssignmentResult, type Review } from './recruitment-team'

export async function access(slug: string) {
  const { permission } = await authorizedWorkspace(slug, 'entry')
  return permission
}
export type TeamMember = {
  id: string
  name: string
  email: string
  permission: string
  jobs: Array<{ id: string; title: string }>
}
/** One row per member, with every job they are assigned to. */
export async function team(slug: string): Promise<Array<TeamMember>> {
  const { db, workspaceId } = await authorizedWorkspace(slug)
  const rows = await db
    .prepare(`SELECT m.id,u.name,u.email,coalesce(r.permission,'none') AS permission,
 j.id AS job_id,j.title
 FROM workspace_members m JOIN user u ON m.userId=u.id
 LEFT JOIN recruitment_access r ON r.member_id=m.id AND r.workspace_id=m.workspaceId
 LEFT JOIN recruitment_jobs j ON j.id=r.job_id AND j.workspace_id=m.workspaceId
 WHERE m.workspaceId=? AND m.role='member' ORDER BY u.name,m.id,j.title,j.id`)
    .bind(workspaceId)
    .all<{
      id: string
      name: string
      email: string
      permission: string
      job_id: string | null
      title: string | null
    }>()
  const members = new Map<string, TeamMember>()
  for (const row of rows.results) {
    const member = members.get(row.id) ?? {
      id: row.id,
      name: row.name,
      email: row.email,
      permission: row.permission,
      jobs: []
    }
    if (row.job_id !== null) {
      member.jobs.push({ id: row.job_id, title: row.title ?? '' })
    }
    members.set(row.id, member)
  }
  return [...members.values()]
}

/** The rows of one access as job keys; a recruiter's single row has no job. */
function jobKeys(grant: Pick<Assignment, 'permission' | 'jobIds'>) {
  if (grant.permission === 'none') {
    return []
  }
  return grant.permission === 'recruiter' ? [''] : [...new Set(grant.jobIds)]
}
// True while the member's rows are exactly the access the administrator saw.
// ?1 member, ?2 workspace, ?3 expected job keys, ?4 expected permission.
const unchangedSql = `json_array_length(?3)=(SELECT count(*) FROM recruitment_access e
  WHERE e.member_id=?1 AND e.workspace_id=?2)
 AND NOT EXISTS (SELECT 1 FROM recruitment_access e
  WHERE e.member_id=?1 AND e.workspace_id=?2 AND (e.permission<>?4
  OR coalesce(e.job_id,'') NOT IN (SELECT value FROM json_each(?3))))`

/**
 * Replaces a member's role and jobs together. Kept jobs keep their row, so
 * removing one job never interrupts the others.
 */
export async function change(input: Assignment): Promise<AssignmentResult> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug)
  const keys = jobKeys(input)
  if (keys.length > 200 || (keys.length === 0 && input.permission !== 'none')) {
    throw new Error('Validation: choose between 1 and 200 jobs')
  }
  const seen = [
    input.memberId,
    workspaceId,
    JSON.stringify(jobKeys(input.expected)),
    input.expected.permission
  ]
  if (input.permission === 'none') {
    const removed = await db
      .prepare(`DELETE FROM recruitment_access
 WHERE member_id=?1 AND workspace_id=?2 AND ${unchangedSql}`)
      .bind(...seen)
      .run()
    return removed.meta.changes > 0 ? { ok: true } : { ok: false, reason: 'stale' }
  }
  const [saved] = await db.batch([
    db
      .prepare(`INSERT INTO recruitment_access(member_id,workspace_id,permission,job_id)
 SELECT m.id,m.workspaceId,?5,nullif(d.value,'')
 FROM workspace_members m JOIN json_each(?6) d
 WHERE m.id=?1 AND m.workspaceId=?2 AND m.role='member' AND ${unchangedSql}
 ON CONFLICT(member_id,coalesce(job_id,'')) DO UPDATE SET permission=excluded.permission`)
      .bind(...seen, input.permission, JSON.stringify(keys)),
    db
      .prepare(`DELETE FROM recruitment_access WHERE changes()>0
 AND member_id=? AND workspace_id=?
 AND coalesce(job_id,'') NOT IN (SELECT value FROM json_each(?))`)
      .bind(input.memberId, workspaceId, JSON.stringify(keys))
  ])
  return saved?.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}
const reviewSql = `SELECT a.id,c.full_name AS name,j.title,a.stage,r.permission,
 (SELECT count(*) FROM recruitment_hiring_activities h WHERE h.workspace_id=a.workspace_id AND h.application_id=a.id AND h.actor_user_id=m.userId AND h.kind='feedback') AS submitted,
 coalesce((SELECT c.labels FROM recruitment_job_criteria c WHERE c.workspace_id=a.workspace_id AND c.job_id=a.job_id),'[]') AS labels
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
    filterArgs = [window.start, window.end, actorUserId, actorUserId]
  } else if (options.filter === 'evaluation') {
    filterSql = `AND ${pendingEvaluationSql}`
    filterArgs = [
      new Date().toISOString(),
      actorUserId,
      actorUserId,
      actorUserId,
      actorUserId
    ]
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
      labels: string
    }>()
  return rows.results.map((row) => {
    const criteria: Array<string> = JSON.parse(row.labels)
    return Object.assign(row, { criteria })
  })
}
export async function evaluate(input: Review) {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'entry'
  )
  const evaluation = checkedEvaluation(input)
  const row = await db
    .prepare(`INSERT INTO recruitment_hiring_activities(id,workspace_id,application_id,actor_user_id,kind,details,score,criteria,created_at)
 SELECT ?,a.workspace_id,a.id,m.userId,'feedback',?,?,?,?
 FROM workspace_members m JOIN recruitment_access r ON r.member_id=m.id AND r.workspace_id=m.workspaceId
 JOIN recruitment_applications a ON a.workspace_id=r.workspace_id AND a.job_id=r.job_id
 WHERE m.userId=? AND m.workspaceId=? AND m.role='member' AND a.id=?
 AND (r.permission='manager' OR (r.permission='interviewer' AND a.stage='interview'))
 AND ${sameCriteriaSql}`)
    .bind(
      crypto.randomUUID(),
      evaluation.details,
      evaluation.score,
      evaluation.criteria,
      new Date().toISOString(),
      actorUserId,
      workspaceId,
      input.applicationId,
      evaluation.labels
    )
    .run()
  if (row.meta.changes !== 1) {
    throw new Error('Review unavailable')
  }
}
