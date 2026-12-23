/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import {
  bookingStatements,
  cancelStatements,
  checkedPlan,
  editStatements,
  interviewersBusy
} from './interview-booking'
import {
  type CancelInterviewInput,
  type Interview,
  type InterviewList,
  type InterviewOptions,
  type InterviewOptionsInput,
  type InterviewResult,
  type ListInterviewsInput,
  type SaveInterviewInput
} from './interviews'
import {
  assignedSql,
  eligibleMemberSql,
  isStoredInstant,
  ownInterviewSql
} from './recruitment-today-window'
import { authorizedWorkspace, clean } from './recruitment.effects'

/** The same refusal for other companies, missing rows and unassigned viewers. */
const NOT_FOUND = 'Application not found in this workspace'
/** Longer than any calendar view, short enough to bound the read. */
const RANGE_LIMIT = 62 * 86_400_000

/**
 * Interviews of one application or of a range of days. An assignee receives only
 * the candidates they may open, and in the calendar only interviews they conduct
 * or that name no interviewer yet. Evaluations never travel with an interview.
 */
export async function loadInterviewsHandler(
  input: ListInterviewsInput
): Promise<InterviewList> {
  const { db, workspaceId, permission, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'entry'
  )
  if (permission === 'none') {
    throw new Error(NOT_FOUND)
  }
  const assigned = permission === 'manager' || permission === 'interviewer'
  const visible = `EXISTS (SELECT 1 FROM recruitment_interview_participants q
    JOIN recruitment_applications a ON a.workspace_id=q.workspace_id AND a.id=q.application_id
    WHERE q.interview_id=t.id ${assigned ? `AND ${assignedSql}` : ''}`
  const viewer = assigned ? [actorUserId] : []
  let where: string
  let args: Array<string>
  if ('applicationId' in input.show) {
    where = `${visible} AND a.id=?) ${assigned ? "AND t.state='scheduled'" : ''}`
    args = [...viewer, input.show.applicationId]
  } else {
    const { from, to } = input.show
    if (
      !isStoredInstant(from) ||
      !isStoredInstant(to) ||
      Date.parse(to) - Date.parse(from) > RANGE_LIMIT
    ) {
      throw new Error('Validation: unsupported calendar range')
    }
    where = `${visible}) AND t.state='scheduled' AND t.starts_at<? AND t.ends_at>?
      ${assigned ? `AND ${ownInterviewSql}` : ''}`
    args = [...viewer, to, from, ...(assigned ? [actorUserId, actorUserId] : [])]
  }
  const { results } = await db
    .prepare(`SELECT t.id,t.job_id AS jobId,j.title AS jobTitle,t.round,
      t.starts_at AS startsAt,t.ends_at AS endsAt,t.time_zone AS timeZone,t.mode,
      t.details,t.state,t.revision,t.updated_at AS updatedAt,t.starts_at>? AS upcoming
      FROM recruitment_interviews t
      JOIN recruitment_jobs j ON j.workspace_id=t.workspace_id AND j.id=t.job_id
      WHERE t.workspace_id=? AND ${where}
      ORDER BY t.starts_at,t.id LIMIT 500`)
    .bind(new Date().toISOString(), workspaceId, ...args)
    .all<Omit<Interview, 'interviewers' | 'participants'>>()
  const ids = JSON.stringify(results.map((row) => row.id))
  // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
  const [people, interviewers] = await Promise.all([
    db
      .prepare(`SELECT q.interview_id AS interviewId,a.id AS applicationId,
        c.full_name AS name,a.stage,${assigned ? 'NULL' : 'w.attended'} AS attended
        FROM recruitment_interview_participants q
        JOIN recruitment_applications a ON a.workspace_id=q.workspace_id AND a.id=q.application_id
        JOIN recruitment_candidates c ON c.workspace_id=a.workspace_id AND c.id=a.candidate_id
        LEFT JOIN recruitment_interview_attendance w ON w.activity_id=q.activity_id
        WHERE q.workspace_id=? AND q.interview_id IN (SELECT value FROM json_each(?))
        ${assigned ? `AND ${assignedSql}` : ''} ORDER BY c.full_name,a.id`)
      .bind(workspaceId, ids, ...viewer)
      .all<Interview['participants'][number] & { interviewId: string }>(),
    db
      .prepare(`SELECT v.interview_id AS interviewId,m.id AS memberId,u.name
        FROM recruitment_interview_interviewers v
        JOIN workspace_members m ON m.id=v.member_id
        JOIN user u ON u.id=m.userId
        WHERE m.workspaceId=? AND v.interview_id IN (SELECT value FROM json_each(?))
        ORDER BY u.name,m.id`)
      .bind(workspaceId, ids)
      .all<Interview['interviewers'][number] & { interviewId: string }>()
  ])
  return {
    canManage: !assigned,
    interviews: results.map((row) =>
      Object.assign(row, {
        participants: people.results.flatMap(({ interviewId, ...person }) =>
          interviewId === row.id ? [person] : []
        ),
        interviewers: interviewers.results.flatMap(({ interviewId, ...member }) =>
          interviewId === row.id ? [member] : []
        )
      })
    )
  }
}

/** Who can be booked for one job, or the jobs to choose from. */
export async function loadInterviewOptionsHandler(
  input: InterviewOptionsInput
): Promise<InterviewOptions> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const { about } = input
  if (!about) {
    const jobs = await db
      .prepare(`SELECT j.id,j.title FROM recruitment_jobs j
        WHERE j.workspace_id=? AND EXISTS (SELECT 1 FROM recruitment_applications a
          WHERE a.workspace_id=j.workspace_id AND a.job_id=j.id
          AND a.stage NOT IN ('hired','rejected','withdrawn'))
        ORDER BY j.title,j.id LIMIT 200`)
      .bind(workspaceId)
      .all<{ id: string; title: string }>()
    return { jobs: jobs.results, interviewers: [], candidates: [] }
  }
  const job = await db
    .prepare(
      'jobId' in about
        ? 'SELECT id FROM recruitment_jobs WHERE workspace_id=? AND id=?'
        : 'SELECT job_id AS id FROM recruitment_applications WHERE workspace_id=? AND id=?'
    )
    .bind(workspaceId, 'jobId' in about ? about.jobId : about.applicationId)
    .first<{ id: string }>()
  if (!job) {
    throw new Error(NOT_FOUND)
  }
  // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
  const [interviewers, candidates] = await Promise.all([
    db
      .prepare(`SELECT m.id,u.name FROM workspace_members m JOIN user u ON u.id=m.userId
        WHERE m.workspaceId=? AND ${eligibleMemberSql('?')} ORDER BY u.name,m.id LIMIT 200`)
      .bind(workspaceId, job.id)
      .all<{ id: string; name: string }>(),
    db
      .prepare(`SELECT a.id,c.full_name AS name,a.stage FROM recruitment_applications a
        JOIN recruitment_candidates c ON c.workspace_id=a.workspace_id AND c.id=a.candidate_id
        WHERE a.workspace_id=? AND a.job_id=?
        AND a.stage NOT IN ('hired','rejected','withdrawn')
        ORDER BY a.stage<>'interview',c.full_name,a.id LIMIT 200`)
      .bind(workspaceId, job.id)
      .all<{ id: string; name: string; stage: string }>()
  ])
  return {
    jobs: [],
    interviewers: interviewers.results,
    candidates: candidates.results
  }
}

/** The interview as the viewer saw it, or null when it changed or ended since. */
async function seen(
  db: D1Database,
  workspaceId: string,
  current: { id: string; revision: number }
) {
  const row = await db
    .prepare(`SELECT t.starts_at AS startsAt,t.ends_at AS endsAt,
      (SELECT json_group_array(q.application_id)
        FROM recruitment_interview_participants q WHERE q.interview_id=t.id) AS people
      FROM recruitment_interviews t
      WHERE t.workspace_id=? AND t.id=? AND t.revision=? AND t.state='scheduled'`)
    .bind(workspaceId, current.id, current.revision)
    .first<{ startsAt: string; endsAt: string; people: string }>()
  if (!row) {
    return null
  }
  const applicationIds: Array<string> = JSON.parse(row.people)
  return { startsAt: row.startsAt, endsAt: row.endsAt, applicationIds }
}

export async function saveInterviewHandler(
  input: SaveInterviewInput
): Promise<InterviewResult> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const plan = checkedPlan(input.plan)
  const applicationIds = [...new Set(input.applicationIds)]
  if (applicationIds.length === 0 || applicationIds.length > 50) {
    throw new Error('Validation: choose between 1 and 50 candidates')
  }
  if (
    input.round !== null &&
    (!Number.isInteger(input.round) || input.round < 1 || input.round > 20)
  ) {
    throw new Error('Validation: choose a round from 1 to 20')
  }
  const interviewId = input.current?.id ?? crypto.randomUUID()
  const save = {
    interviewId,
    changeId: crypto.randomUUID(),
    workspaceId,
    jobId: input.jobId,
    actorUserId,
    now: new Date().toISOString(),
    round: input.round,
    plan,
    applicationIds
  }
  let statements: Array<D1PreparedStatement>
  if (input.current) {
    const before = await seen(db, workspaceId, input.current)
    if (!before) {
      return { ok: false, reason: 'stale' }
    }
    statements = editStatements(db, {
      ...save,
      revision: input.current.revision,
      before
    })
  } else {
    const booking = bookingStatements(db, { ...save, fromStage: null })
    statements = [booking.claim, ...booking.record]
  }
  const [saved] = await db.batch(statements)
  if (saved?.meta.changes) {
    return { ok: true }
  }
  const busy = await interviewersBusy(db, interviewId, workspaceId, plan)
  return { ok: false, reason: busy ? 'busy' : 'stale' }
}

export async function cancelInterviewHandler(
  input: CancelInterviewInput
): Promise<InterviewResult> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const before = await seen(db, workspaceId, input.current)
  if (!before) {
    return { ok: false, reason: 'stale' }
  }
  const [cancelled] = await db.batch(
    cancelStatements(db, {
      interviewId: input.current.id,
      changeId: crypto.randomUUID(),
      workspaceId,
      actorUserId,
      now: new Date().toISOString(),
      revision: input.current.revision,
      reason: clean(input.reason, 500),
      startsAt: before.startsAt,
      applicationIds: before.applicationIds
    })
  )
  return cancelled?.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}
