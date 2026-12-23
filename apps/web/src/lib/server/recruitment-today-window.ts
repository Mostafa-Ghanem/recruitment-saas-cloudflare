/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server function validation follows recruitment.effects.ts. */
import { Effect } from 'effect'
import { zonedDayBoundary } from './zoned-day-boundary'

/**
 * Interviews an assignee attends: the ones that name them, and the ones that
 * name nobody yet. Expects `t` to be a recruitment_interviews row; bind the
 * assignee's user id twice, or null twice for a recruiter, who sees every one.
 */
export const ownInterviewSql = `(? IS NULL
  OR NOT EXISTS (SELECT 1 FROM recruitment_interview_interviewers v WHERE v.interview_id=t.id)
  OR EXISTS (SELECT 1 FROM recruitment_interview_interviewers v
    JOIN workspace_members w ON w.id=v.member_id
    WHERE v.interview_id=t.id AND w.workspaceId=t.workspace_id AND w.userId=?))`

/** The application's interviews that are still on. */
export const candidateInterviewSql = `SELECT 1 FROM recruitment_interview_participants q
  JOIN recruitment_interviews t ON t.id=q.interview_id
  WHERE q.workspace_id=a.workspace_id AND q.application_id=a.id AND t.state='scheduled'`

/**
 * Who may own a task or conduct an interview on a job: whoever administers
 * recruitment, a recruiter, or someone assigned to that job, since nobody else
 * can open the application. Expects `m` to be a workspace_members row of the
 * authorized workspace, and the placeholder that binds the job id.
 */
export function eligibleMemberSql(jobId: string) {
  return `(m.role IN ('owner','admin') OR EXISTS (
  SELECT 1 FROM recruitment_access r
  WHERE r.member_id=m.id AND r.workspace_id=m.workspaceId
  AND (r.permission='recruiter' OR r.job_id=${jobId})))`
}

/**
 * One definition per Today metric. Counts and the filtered lists they open
 * share these predicates, so a number always equals the rows across pages.
 * Every fragment expects `a` to be a recruitment_applications row that is
 * already scoped to the authorized workspace.
 */
export const interviewTodaySql = `a.stage NOT IN ('rejected','withdrawn') AND EXISTS (
  ${candidateInterviewSql} AND t.starts_at>=? AND t.starts_at<=? AND ${ownInterviewSql})`

/** An interview that already started and has no evaluation after it. */
export const pendingEvaluationSql = `a.stage='interview' AND EXISTS (
  ${candidateInterviewSql} AND t.starts_at<=? AND ${ownInterviewSql} AND NOT EXISTS (
    SELECT 1 FROM recruitment_hiring_activities f
    WHERE f.workspace_id=a.workspace_id AND f.application_id=a.id AND f.kind='feedback'
    AND f.created_at>=t.starts_at AND (? IS NULL OR f.actor_user_id=?)))`

export const pendingApprovalSql = `a.stage='hired' AND EXISTS (
  SELECT 1 FROM recruitment_hiring_activities h
  WHERE h.workspace_id=a.workspace_id AND h.application_id=a.id AND h.kind='handoff')
  AND NOT EXISTS (SELECT 1 FROM hr_employees e
    WHERE e.workspace_id=a.workspace_id AND e.candidate_id=a.candidate_id)`

/** The application's newest offer version waits for an administrator. */
export const pendingOfferSql = `a.stage='offer' AND 'pending'=(
  SELECT p.state FROM recruitment_offers p
  WHERE p.workspace_id=a.workspace_id AND p.application_id=a.id
  ORDER BY p.version DESC LIMIT 1)`

/**
 * An open follow-up due on a calendar day compared with the viewer's own. It is
 * derived from the task, so completing or postponing it clears the alert. An
 * assignee passes their user id and sees only the tasks they own.
 */
function followUpSql(comparison: '<' | '=') {
  return `a.stage NOT IN ('rejected','withdrawn') AND EXISTS (
  SELECT 1 FROM recruitment_follow_ups p
  LEFT JOIN workspace_members o ON o.id=p.owner_member_id AND o.workspaceId=p.workspace_id
  WHERE p.workspace_id=a.workspace_id AND p.application_id=a.id
  AND p.completed_at IS NULL AND p.due_on${comparison}? AND (? IS NULL OR o.userId=?))`
}
export const overdueFollowUpSql = followUpSql('<')
export const dueFollowUpSql = followUpSql('=')

/** Interviewers and managers only see their job; interviewers only at interview. */
export const assignedSql = `EXISTS (
  SELECT 1 FROM recruitment_access r
  JOIN workspace_members m ON m.id=r.member_id AND m.workspaceId=r.workspace_id
  WHERE r.workspace_id=a.workspace_id AND r.job_id=a.job_id AND m.userId=?
  AND m.role='member'
  AND (r.permission='manager' OR (r.permission='interviewer' AND a.stage='interview')))`

/**
 * Interview queries compare instants as text, so only a normalised
 * four-digit-year ISO instant in a plausible range is stored.
 */
export function isStoredInstant(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}T/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value &&
    Number(value.slice(0, 4)) >= 2000 &&
    Number(value.slice(0, 4)) <= 2100
  )
}

export type TodayWindow = { day: string; start: string; end: string }

/** The viewer's calendar day as UTC instants, including 23- and 25-hour days. */
export async function todayWindow(
  timeZone: string,
  now = new Date()
): Promise<TodayWindow> {
  let day: string
  // oxlint-disable-next-line effect/noTryCatch -- Intl throws RangeError for unknown zones
  try {
    // Assemble the ISO day from parts; a locale's default pattern can change.
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(now)
    day = ['year', 'month', 'day']
      .map((type) => parts.find((item) => item.type === type)?.value ?? '')
      .join('-')
  } catch {
    throw new Error('Validation: unsupported time zone')
  }
  const [start, end] = await Effect.runPromise(
    Effect.all([
      zonedDayBoundary(day, 'start', timeZone),
      zonedDayBoundary(day, 'end', timeZone)
    ])
  ).catch(() => {
    throw new Error('Validation: unsupported time zone')
  })
  return {
    day,
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString()
  }
}
