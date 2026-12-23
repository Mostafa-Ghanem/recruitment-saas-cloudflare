/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server function validation follows recruitment.effects.ts. */
import {
  type CandidateProfile,
  type CandidateProfileActivity,
  type CandidateProfileApplication,
  type CandidateProfileInput
} from './recruitment-profile'
import { assignedSql, candidateInterviewSql } from './recruitment-today-window'
import { authorizedWorkspace } from './recruitment.effects'

/** The same opaque refusal for other companies, missing rows and unassigned viewers. */
const NOT_FOUND = 'Application not found in this workspace'

type ApplicationRow = {
  id: string
  job_id: string
  job_title: string
  stage: string
  created_at: string
  has_cv: number
  interviews: number
}
type HistoryRow = {
  id: string
  application_id: string
  from_stage: string | null
  to_stage: string
  changed_by_team: number
  created_at: string
  reason: string | null
  note: string
  due_on: string | null
}
type ActivityRow = {
  id: string
  application_id: string
  kind: CandidateProfileActivity['kind']
  details: string
  scheduled_at: string | null
  interview_event: CandidateProfileActivity['interviewEvent']
  score: number | null
  criteria: string | null
  offer_status: string | null
  created_at: string
  mine: number
}
type EmployeeRow = {
  id: string
  application_id: string
  title: string
  department: string
  start_date: string
  created_at: string
  tasks_done: number
  tasks: number
}

/**
 * One person and their applications in the authorized workspace, shaped by the
 * viewer's recruitment access. Every statement binds the resolved workspace id.
 * Administrators and recruiters see everything except the employee record,
 * which stays with administrators. A manager sees their job's applications and
 * an interviewer only those at the interview stage; both see their own
 * feedback, never contact details, notes, offers, handoffs, CVs or a
 * colleague's feedback.
 *
 * Separation is per application (2D.6): an assignee receives only the
 * application they opened, without its private stage timeline or the date the
 * person entered the candidate pool, which would tell of other applications.
 * The filters are in the statements, so nothing reaches the browser to hide.
 */
export async function loadCandidateProfileHandler(
  input: CandidateProfileInput
): Promise<CandidateProfile> {
  const { db, workspaceId, permission, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'entry'
  )
  if (permission === 'none') {
    throw new Error(NOT_FOUND)
  }
  const assigned = permission === 'manager' || permission === 'interviewer'
  // Assignees are held to the requested application in every statement.
  const scope = assigned ? `AND ${assignedSql} AND a.id=?` : ''
  const scopeArgs = assigned ? [actorUserId, input.applicationId] : []
  const requested = await db
    .prepare(`SELECT a.candidate_id FROM recruitment_applications a
      WHERE a.workspace_id=? AND a.id=? ${scope}`)
    .bind(workspaceId, input.applicationId, ...scopeArgs)
    .first<{ candidate_id: string }>()
  if (!requested) {
    throw new Error(NOT_FOUND)
  }
  const candidateId = requested.candidate_id
  // Assignees only receive the feedback they wrote themselves.
  const kinds = assigned ? `AND h.kind='feedback' AND h.actor_user_id=?` : ''
  const kindArgs = assigned ? [actorUserId] : []
  // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
  const [person, applications, history, activities, employee] = await Promise.all([
    db
      .prepare(`SELECT id,full_name,email,phone,created_at FROM recruitment_candidates
        WHERE workspace_id=? AND id=?`)
      .bind(workspaceId, candidateId)
      .first<{
        id: string
        full_name: string
        email: string
        phone: string
        created_at: string
      }>(),
    db
      .prepare(`SELECT a.id,a.job_id,j.title AS job_title,a.stage,a.created_at,
        EXISTS (SELECT 1 FROM recruitment_cvs v
          WHERE v.workspace_id=a.workspace_id AND v.application_id=a.id) AS has_cv,
        (SELECT count(*) FROM (${candidateInterviewSql})) AS interviews
        FROM recruitment_applications a
        JOIN recruitment_jobs j ON j.workspace_id=a.workspace_id AND j.id=a.job_id
        WHERE a.workspace_id=? AND a.candidate_id=? ${scope}
        ORDER BY a.created_at DESC,a.id DESC LIMIT 50`)
      .bind(workspaceId, candidateId, ...scopeArgs)
      .all<ApplicationRow>(),
    // The stage timeline is the recruiters' private record.
    assigned
      ? { results: new Array<HistoryRow>() }
      : db
          .prepare(`SELECT h.id,h.application_id,h.from_stage,h.to_stage,
            CASE WHEN h.actor_user_id IS NULL THEN 0 ELSE 1 END AS changed_by_team,h.created_at,
            h.reason,h.note,h.due_on
            FROM recruitment_stage_history h
            JOIN recruitment_applications a ON a.workspace_id=h.workspace_id AND a.id=h.application_id
            WHERE h.workspace_id=? AND a.candidate_id=?
            ORDER BY h.created_at DESC,h.id DESC LIMIT 1000`)
          .bind(workspaceId, candidateId)
          .all<HistoryRow>(),
    db
      .prepare(`SELECT h.id,h.application_id,h.kind,h.details,h.scheduled_at,h.score,
        h.interview_event,h.criteria,h.offer_status,h.created_at,h.actor_user_id=? AS mine
        FROM recruitment_hiring_activities h
        JOIN recruitment_applications a ON a.workspace_id=h.workspace_id AND a.id=h.application_id
        WHERE h.workspace_id=? AND a.candidate_id=? ${scope} ${kinds}
        ORDER BY h.created_at DESC,h.rowid DESC LIMIT 1000`)
      .bind(actorUserId, workspaceId, candidateId, ...scopeArgs, ...kindArgs)
      .all<ActivityRow>(),
    // HR records are for workspace owners and administrators only.
    permission === 'admin'
      ? db
          .prepare(`SELECT id,application_id,title,department,start_date,created_at,
            (SELECT count(*) FROM hr_onboarding_tasks t WHERE t.employee_id=hr_employees.id) AS tasks,
            (SELECT count(t.done_at) FROM hr_onboarding_tasks t WHERE t.employee_id=hr_employees.id) AS tasks_done
            FROM hr_employees
            WHERE workspace_id=? AND candidate_id=?`)
          .bind(workspaceId, candidateId)
          .first<EmployeeRow>()
      : null
  ])
  if (!person) {
    throw new Error(NOT_FOUND)
  }
  const contact = !assigned
  // Each application keeps its own history and activity, in one pass per list.
  const historyByApplication = new Map<string, CandidateProfileApplication['history']>()
  for (const event of history.results) {
    const list = historyByApplication.get(event.application_id) ?? []
    list.push({
      id: event.id,
      fromStage: event.from_stage,
      toStage: event.to_stage,
      changedByTeam: event.changed_by_team === 1,
      createdAt: event.created_at,
      reason: event.reason,
      note: event.note,
      dueOn: event.due_on
    })
    historyByApplication.set(event.application_id, list)
  }
  const activityByApplication = new Map<string, Array<CandidateProfileActivity>>()
  for (const activity of activities.results) {
    const list = activityByApplication.get(activity.application_id) ?? []
    list.push({
      id: activity.id,
      kind: activity.kind,
      details: activity.details,
      scheduledAt: activity.scheduled_at,
      interviewEvent: activity.interview_event,
      score: activity.score,
      criteria: activity.criteria ? JSON.parse(activity.criteria) : [],
      offerStatus: activity.offer_status,
      createdAt: activity.created_at,
      mine: activity.mine === 1
    })
    activityByApplication.set(activity.application_id, list)
  }
  return {
    access: permission,
    person: {
      id: person.id,
      fullName: person.full_name,
      createdAt: contact ? person.created_at : null,
      email: contact ? person.email : null,
      phone: contact ? person.phone : null
    },
    applications: applications.results.map((row): CandidateProfileApplication => ({
      id: row.id,
      jobId: row.job_id,
      jobTitle: row.job_title,
      stage: row.stage,
      createdAt: row.created_at,
      history: historyByApplication.get(row.id) ?? [],
      activities: activityByApplication.get(row.id) ?? [],
      interviews: row.interviews,
      cv: contact ? row.has_cv === 1 : null
    })),
    employee: employee
      ? {
          id: employee.id,
          applicationId: employee.application_id,
          title: employee.title,
          department: employee.department,
          startDate: employee.start_date,
          createdAt: employee.created_at,
          tasksDone: employee.tasks_done,
          tasks: employee.tasks
        }
      : null
  }
}
