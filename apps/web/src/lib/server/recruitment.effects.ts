/* oxlint-disable effect/noThrowStatement, effect/noNewError, effect/noTryCatch -- TanStack's promise-returning server-function boundary serializes validation failures as thrown errors. The Effect permission gate executes before D1 access. */
import { CANDIDATE_ROOM, JOB_ROOM, roomArgs } from './recruitment-limits'
import { recruitmentLimits } from './recruitment-plan-limits'
import { PlanLimitError } from '../capability-error'
import { env } from 'cloudflare:workers'
import { Effect } from 'effect'
import { WorkspaceContext } from '@b2b-saas-starter/capabilities/workspace-context'
import { runWorkspaceCapabilities } from '../capabilities'
import { requireRequestSession } from './auth'
import { requireWorkspaceAccess, requireWorkspacePermission } from './authorize'
import {
  bookingStatements,
  checkedPlan,
  closingStatements,
  interviewersBusy,
  type CheckedPlan
} from './interview-booking'
import { checkedOffer, offerStatements } from './offer-record'
import { type OfferTerms } from './offer-terms'
import { purgePublicCareers } from './public-careers-cache'
import { phoneSpellings } from '../recruitment-phone'
import {
  type MoveApplicationInput,
  type RecruitmentApplication,
  type RecruitmentJob,
  type RecruitmentOverview,
  type RecruitmentStageEvent,
  type StageAction,
  type StageMoveResult
} from './recruitment'
import {
  dueFollowUpSql,
  interviewTodaySql,
  isStoredInstant,
  overdueFollowUpSql,
  pendingEvaluationSql,
  todayWindow
} from './recruitment-today-window'

/**
 * Uses the existing Better Auth session, membership and suspension checks
 * BEFORE touching D1. Every statement is scoped to the resolved workspace.id;
 * the client-provided slug is never trusted as a database tenant key.
 * Administration is the default. Delegated access is checked on every request.
 */
export const STAGES = new Set([
  'new',
  'screening',
  'shortlisted',
  'interview',
  'offer',
  'hired',
  'rejected',
  'withdrawn'
])
const STATUSES = new Set(['draft', 'published', 'closed'])
const EMPLOYMENT_TYPES = new Set(['full_time', 'part_time', 'contract', 'internship'])

export function clean(value: string, max: number): string {
  const normalized = value.trim()
  if (normalized.length > max) {
    throw new Error('Validation: input is too long')
  }
  return normalized
}

export async function authorizedWorkspace(
  slug: string,
  action: 'admin' | 'entry' | 'recruit' = 'admin'
): Promise<{
  permission: 'admin' | 'recruiter' | 'interviewer' | 'manager' | 'none'
  workspaceId: string
  role: 'owner' | 'admin' | 'member'
  db: D1Database
  actorUserId: string
}> {
  if (!env.DB) {
    throw new Error('Recruitment requires a configured Cloudflare D1 database')
  }
  const session = await requireRequestSession()
  const result = await runWorkspaceCapabilities(
    slug,
    Effect.gen(function* () {
      const ctx = yield* WorkspaceContext
      if (ctx.actor?.role === 'member' && !ctx.actor.banned && action !== 'admin') {
        yield* requireWorkspaceAccess('product')
      } else {
        yield* requireWorkspacePermission({ organization: ['update'] })
      }
      const rawRole = ctx.actor?.role
      const role: 'owner' | 'admin' | 'member' =
        rawRole === 'owner' || rawRole === 'admin' ? rawRole : 'member'
      return { workspaceId: ctx.workspace.id, role }
    }),
    { userId: session.user.id }
  )
  const base = { ...result, actorUserId: session.user.id, db: env.DB }
  if (result.role !== 'member') {
    return { ...base, permission: 'admin' }
  }
  const assignment = await env.DB.prepare(`SELECT r.permission FROM recruitment_access r
    JOIN workspace_members m ON m.id=r.member_id AND m.workspaceId=r.workspace_id
    WHERE m.workspaceId=? AND m.userId=? AND m.role='member'`)
    .bind(result.workspaceId, session.user.id)
    .first<{ permission: 'recruiter' | 'manager' | 'interviewer' }>()
  const permission = assignment?.permission ?? 'none'
  if (action === 'admin' || (action === 'recruit' && permission !== 'recruiter')) {
    throw new Error('Recruitment access required')
  }
  return { ...base, permission }
}

export async function loadRecruitmentHandler(input: {
  workspaceSlug: string
  search?: string | undefined
  status?: string | undefined
  stage?: string | undefined
  jobPage?: number | undefined
  applicantPage?: number | undefined
  timeZone?: string | undefined
}): Promise<RecruitmentOverview> {
  const search = clean(input.search ?? '', 150)
  const stage = input.stage ?? 'all'
  const status = input.status ?? 'all'
  const pageSize = 40
  function offset(page = 0) {
    if (!Number.isSafeInteger(page) || page < 0 || page > 1_000_000) {
      throw new Error('Invalid page')
    }
    return page * pageSize
  }
  const { workspaceId, role, db } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const staleBefore = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()
  // Today filters reuse the Today metric predicates, so counts match the list.
  const followUps = stage === 'overdue' || stage === 'due'
  const todayFilter = stage === 'today' || stage === 'evaluation' || followUps
  const window =
    stage === 'today' || followUps ? await todayWindow(input.timeZone ?? '') : null
  let filterSql = ''
  let filterArgs: Array<string | null> = []
  if (window && followUps) {
    filterSql = `AND ${stage === 'due' ? dueFollowUpSql : overdueFollowUpSql}`
    filterArgs = [window.day, null, null]
  } else if (window) {
    filterSql = `AND ${interviewTodaySql}`
    filterArgs = [window.start, window.end, null, null]
  } else if (stage === 'evaluation') {
    filterSql = `AND ${pendingEvaluationSql}`
    filterArgs = [new Date().toISOString(), null, null, null, null]
  }
  type CountRow = {
    jobs_count: number
    published_count: number
    applications_count: number
    interviewing_count: number
    new_count: number
    stale_count: number
  }
  // oxlint-disable-next-line effect/noNewPromise -- D1 read-only queries run concurrently; Promise.all is the Cloudflare API boundary
  const [jobResult, applicationResult, countRow, settingsRow] = await Promise.all([
    db
      .prepare(`SELECT j.id,j.title,j.department,j.location,j.employment_type,j.description,
      j.status,j.created_at,j.updated_at,
      CASE WHEN j.status='published' THEN 1 + (
        SELECT COUNT(*) / 60 FROM recruitment_jobs newer
        WHERE newer.workspace_id=j.workspace_id AND newer.status='published'
        AND (newer.created_at,newer.id) > (j.created_at,j.id)
      ) ELSE 1 END AS public_page,
      (SELECT COUNT(*) FROM recruitment_applications a
        WHERE a.workspace_id=j.workspace_id AND a.job_id=j.id) AS application_count
      FROM recruitment_jobs j WHERE j.workspace_id=?
      AND (?='all' OR j.status=?)
      AND instr(lower(j.title || ' ' || j.department || ' ' || j.location),lower(?))>0
      ORDER BY j.created_at DESC,j.id DESC LIMIT ? OFFSET ?`)
      .bind(workspaceId, status, status, search, pageSize + 1, offset(input.jobPage))
      .all<RecruitmentJob>(),
    db
      .prepare(`SELECT a.id,a.candidate_id,c.full_name,c.email,c.phone,
      a.job_id,j.title AS job_title,a.stage,a.created_at,
      n.next_action AS follow_up_action,n.due_on AS follow_up_due,u.name AS follow_up_owner
      FROM recruitment_applications a
      JOIN recruitment_candidates c ON c.id=a.candidate_id AND c.workspace_id=a.workspace_id
      JOIN recruitment_jobs j ON j.id=a.job_id AND j.workspace_id=a.workspace_id
      LEFT JOIN recruitment_follow_ups n ON n.workspace_id=a.workspace_id
        AND n.application_id=a.id AND n.completed_at IS NULL
      LEFT JOIN workspace_members o ON o.id=n.owner_member_id AND o.workspaceId=n.workspace_id
      LEFT JOIN user u ON u.id=o.userId
      WHERE a.workspace_id=?
      AND (?='all' OR ?=1 OR a.stage=? OR (?='stale' AND a.stage='new' AND a.created_at<?))
      ${filterSql}
      AND instr(lower(c.full_name || ' ' || c.phone || ' ' || c.email || ' ' || j.title),lower(?))>0
      ORDER BY a.created_at DESC,a.id DESC LIMIT ? OFFSET ?`)
      .bind(
        workspaceId,
        stage,
        todayFilter ? 1 : 0,
        stage,
        stage,
        staleBefore,
        ...filterArgs,
        search,
        pageSize + 1,
        offset(input.applicantPage)
      )
      .all<RecruitmentApplication>(),
    db
      .prepare(`SELECT
      (SELECT COUNT(*) FROM recruitment_jobs WHERE workspace_id=?) AS jobs_count,
      (SELECT COUNT(*) FROM recruitment_jobs WHERE workspace_id=? AND status='published') AS published_count,
      (SELECT COUNT(*) FROM recruitment_applications WHERE workspace_id=?) AS applications_count,
      (SELECT COUNT(*) FROM recruitment_applications WHERE workspace_id=? AND stage='interview') AS interviewing_count,
      (SELECT COUNT(*) FROM recruitment_applications WHERE workspace_id=? AND stage='new') AS new_count,
      (SELECT COUNT(*) FROM recruitment_applications WHERE workspace_id=? AND stage='new' AND created_at < ?) AS stale_count
    `)
      .bind(
        workspaceId,
        workspaceId,
        workspaceId,
        workspaceId,
        workspaceId,
        workspaceId,
        staleBefore
      )
      .first<CountRow>(),
    db
      .prepare(`SELECT accept_applications,privacy_policy_url
      FROM recruitment_application_settings WHERE workspace_id=?`)
      .bind(workspaceId)
      .first<{ accept_applications: number; privacy_policy_url: string }>()
  ])
  const jobs = jobResult.results
  const applications = applicationResult.results
  return {
    jobs: jobs.slice(0, pageSize),
    applications: applications.slice(0, pageSize),
    moreJobs: jobs.length > pageSize,
    moreApplications: applications.length > pageSize,
    viewer: { role },
    staleBefore,
    settings: {
      acceptApplications: settingsRow?.accept_applications === 1,
      privacyPolicyUrl: settingsRow?.privacy_policy_url ?? '',
      runtimeConfigured:
        env.RECRUITMENT_PUBLIC_APPLY_ENABLED === 'true' &&
        Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY)
    },
    counts: {
      jobs: countRow?.jobs_count ?? 0,
      published: countRow?.published_count ?? 0,
      applications: countRow?.applications_count ?? 0,
      interviewing: countRow?.interviewing_count ?? 0,
      newApplications: countRow?.new_count ?? 0,
      staleApplications: countRow?.stale_count ?? 0
    }
  }
}

export async function createRecruitmentJobHandler(input: {
  workspaceSlug: string
  title: string
  department: string
  location: string
  description: string
  employmentType: string
}): Promise<{ id: string }> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const title = clean(input.title, 150)
  const department = clean(input.department, 100)
  const location = clean(input.location, 100)
  const description = clean(input.description, 10_000)
  if (title.length < 3 || !EMPLOYMENT_TYPES.has(input.employmentType)) {
    throw new Error('Validation: job title or employment type is invalid')
  }
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  const { planId, openJobs } = await recruitmentLimits(workspaceId)
  const insert = await db
    .prepare(`INSERT INTO recruitment_jobs
    (id,workspace_id,title,department,location,employment_type,description,status,created_at,updated_at)
    SELECT ?,?,?,?,?,?,?,'draft',?,? WHERE ${JOB_ROOM}`)
    .bind(
      id,
      workspaceId,
      title,
      department,
      location,
      input.employmentType,
      description,
      now,
      now,
      ...roomArgs(openJobs, workspaceId)
    )
    .run()
  if (insert.meta.changes === 0) {
    throw new PlanLimitError(planId, openJobs ?? 0)
  }
  return { id }
}

export async function editRecruitmentJobHandler(input: {
  workspaceSlug: string
  jobId: string
  title: string
  department: string
  location: string
  description: string
  employmentType: string
}): Promise<void> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const title = clean(input.title, 150)
  if (title.length < 3 || !EMPLOYMENT_TYPES.has(input.employmentType)) {
    throw new Error('Validation: job title or employment type is invalid')
  }
  const update = await db
    .prepare(`UPDATE recruitment_jobs
    SET title=?,department=?,location=?,employment_type=?,description=?,updated_at=?
    WHERE workspace_id=? AND id=?`)
    .bind(
      title,
      clean(input.department, 100),
      clean(input.location, 100),
      input.employmentType,
      clean(input.description, 10_000),
      new Date().toISOString(),
      workspaceId,
      input.jobId
    )
    .run()
  if (update.meta.changes === 0) {
    throw new Error('Job not found in this workspace')
  }
  await purgePublicCareers(db, workspaceId, input.workspaceSlug)
}

export async function updateRecruitmentJobStatusHandler(input: {
  workspaceSlug: string
  jobId: string
  status: string
}): Promise<void> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  if (!STATUSES.has(input.status)) {
    throw new Error('Validation: unsupported job status')
  }
  if (input.status === 'published') {
    const details = await db
      .prepare(
        'SELECT description,location FROM recruitment_jobs WHERE workspace_id=? AND id=?'
      )
      .bind(workspaceId, input.jobId)
      .first<{ description: string; location: string }>()
    if (!details) {
      throw new Error('Job not found in this workspace')
    }
    if (details.description.trim().length < 80 || !details.location.trim()) {
      throw new Error('PUBLISH_DETAILS_REQUIRED')
    }
  }
  // Reopening a closed job takes an open slot, like creating one.
  const { planId, openJobs } = await recruitmentLimits(workspaceId)
  const update = await db
    .prepare(`UPDATE recruitment_jobs SET status=?,updated_at=?
    WHERE workspace_id=? AND id=? AND (status<>'closed' OR ?='closed' OR ${JOB_ROOM})`)
    .bind(
      input.status,
      new Date().toISOString(),
      workspaceId,
      input.jobId,
      input.status,
      ...roomArgs(openJobs, workspaceId)
    )
    .run()
  if (update.meta.changes === 0) {
    const exists = await db
      .prepare('SELECT 1 FROM recruitment_jobs WHERE workspace_id=? AND id=?')
      .bind(workspaceId, input.jobId)
      .first()
    if (exists) {
      throw new PlanLimitError(planId, openJobs ?? 0)
    }
    throw new Error('Job not found in this workspace')
  }
  await purgePublicCareers(db, workspaceId, input.workspaceSlug)
}

export async function addRecruitmentCandidateHandler(input: {
  workspaceSlug: string
  jobId: string
  fullName: string
  email: string
  phone: string
}): Promise<{ alreadyExists: boolean }> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const fullName = clean(input.fullName, 150)
  const email = clean(input.email, 250).toLowerCase()
  const phone = clean(input.phone, 40).replaceAll(/[\s().-]/g, '')
  if (
    fullName.length < 2 ||
    (!email && !phone) ||
    (phone !== '' && !/^\+?\d{7,15}$/.test(phone)) ||
    (email !== '' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  ) {
    throw new Error('Validation: name and valid contact details are required')
  }
  const job = await db
    .prepare('SELECT id FROM recruitment_jobs WHERE id=? AND workspace_id=?')
    .bind(input.jobId, workspaceId)
    .first()
  if (!job) {
    throw new Error('Validation: the selected job is unavailable')
  }
  // Reuse a candidate within the same workspace when their email matches,
  // or when both normalized phone and name match. A shared family phone
  // alone must never merge two different people.
  const existingCandidate = await db
    .prepare(`SELECT id FROM recruitment_candidates
    WHERE workspace_id=? AND
    ((? <> '' AND email=?) OR (phone IN (SELECT value FROM json_each(?)) AND full_name=?))
    LIMIT 1`)
    .bind(workspaceId, email, email, JSON.stringify(phoneSpellings(phone)), fullName)
    .first<{ id: string }>()
  if (existingCandidate) {
    const previous = await db
      .prepare(`SELECT id FROM recruitment_applications
      WHERE workspace_id=? AND job_id=? AND candidate_id=? LIMIT 1`)
      .bind(workspaceId, input.jobId, existingCandidate.id)
      .first()
    if (previous) {
      return { alreadyExists: true }
    }
    const applicationId = crypto.randomUUID()
    const now = new Date().toISOString()
    const actorSession = await requireRequestSession()
    const actorUserId = actorSession.user.id
    await db.batch([
      db
        .prepare(`INSERT INTO recruitment_applications
        (id,workspace_id,job_id,candidate_id,stage,created_at,updated_at)
        VALUES (?,?,?,?,'new',?,?)`)
        .bind(applicationId, workspaceId, input.jobId, existingCandidate.id, now, now),
      db
        .prepare(`INSERT INTO recruitment_stage_history
        (id,workspace_id,application_id,from_stage,to_stage,actor_user_id,created_at)
        VALUES (?,?,?,NULL,'new',?,?)`)
        .bind(crypto.randomUUID(), workspaceId, applicationId, actorUserId, now)
    ])
    return { alreadyExists: false }
  }
  const candidateId = crypto.randomUUID()
  const now = new Date().toISOString()
  const applicationId = crypto.randomUUID()
  const actorSession = await requireRequestSession()
  const actorUserId = actorSession.user.id
  const limits = await recruitmentLimits(workspaceId)
  // The application and its history exist only if the candidate row does.
  const [created] = await db.batch([
    db
      .prepare(`INSERT INTO recruitment_candidates (id,workspace_id,full_name,email,phone,created_at)
      SELECT ?,?,?,?,?,? WHERE ${CANDIDATE_ROOM}`)
      .bind(
        candidateId,
        workspaceId,
        fullName,
        email,
        phone,
        now,
        ...roomArgs(limits.candidates, workspaceId)
      ),
    db
      .prepare(`INSERT INTO recruitment_applications
      (id,workspace_id,job_id,candidate_id,stage,created_at,updated_at)
      SELECT ?,workspace_id,?,id,'new',?,? FROM recruitment_candidates
      WHERE workspace_id=? AND id=?`)
      .bind(applicationId, input.jobId, now, now, workspaceId, candidateId),
    db
      .prepare(`INSERT INTO recruitment_stage_history
      (id,workspace_id,application_id,from_stage,to_stage,actor_user_id,created_at)
      SELECT ?,workspace_id,id,NULL,'new',?,? FROM recruitment_applications
      WHERE workspace_id=? AND id=?`)
      .bind(crypto.randomUUID(), actorUserId, now, workspaceId, applicationId)
  ])
  if (created?.meta.changes === 0) {
    throw new PlanLimitError(limits.planId, limits.candidates ?? 0)
  }
  return { alreadyExists: false }
}

/** What a postponed stage still owes, as the follow-up it opens names it. */
const POSTPONED_ACTIONS = {
  ar: { interview: 'تحديد موعد المقابلة المؤجلة', offer: 'تجهيز العرض المؤجل' },
  en: {
    interview: 'Schedule the postponed interview',
    offer: 'Prepare the postponed offer'
  }
}

/** What a move records besides the stage; every field maps to a column. */
type StageRecord = {
  reason: string | null
  note: string
  dueOn: string | null
  /** The note of a referral to HR. */
  handoff: string | null
  offer: OfferTerms | null
  interview: CheckedPlan | null
}
const ACTION_STAGES: Record<StageAction['kind'], ReadonlyArray<string>> = {
  reject: ['rejected'],
  interview: ['interview'],
  offer: ['offer'],
  postpone: ['interview', 'offer'],
  handoff: ['hired']
}

/** Checks the action against its stage, whichever screen sent the move. */
function stageRecord(stage: string, action: StageAction | undefined): StageRecord {
  const record: StageRecord = {
    reason: null,
    note: '',
    dueOn: null,
    handoff: null,
    offer: null,
    interview: null
  }
  if (!action) {
    if (stage === 'rejected' || stage === 'interview' || stage === 'offer') {
      throw new Error('Validation: this stage needs its action')
    }
    return record
  }
  if (!ACTION_STAGES[action.kind].includes(stage)) {
    throw new Error('Validation: the action does not belong to this stage')
  }
  switch (action.kind) {
    case 'reject': {
      const note = clean(action.note, 500)
      if (action.reason === 'other' && !note) {
        throw new Error('Validation: write the rejection reason')
      }
      return { ...record, reason: action.reason, note }
    }
    case 'postpone': {
      // Yesterday in UTC may still be today for a viewer west of it.
      const earliest = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
      if (
        !isStoredInstant(`${action.dueOn}T00:00:00.000Z`) ||
        action.dueOn < earliest
      ) {
        throw new Error('Validation: postponing needs a coming date')
      }
      return { ...record, dueOn: action.dueOn }
    }
    case 'interview': {
      return { ...record, interview: checkedPlan(action.plan) }
    }
    case 'offer': {
      return { ...record, offer: checkedOffer(action.offer) }
    }
    case 'handoff': {
      return { ...record, handoff: clean(action.details, 2000) }
    }
  }
}

export async function moveRecruitmentApplicationHandler(
  input: MoveApplicationInput
): Promise<StageMoveResult> {
  const { workspaceId, actorUserId, db } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  if (!STAGES.has(input.stage)) {
    throw new Error('Validation: unsupported recruitment stage')
  }
  const application = await db
    .prepare(`SELECT stage,job_id FROM recruitment_applications
    WHERE workspace_id=? AND id=? LIMIT 1`)
    .bind(workspaceId, input.applicationId)
    .first<{ stage: string; job_id: string }>()
  if (!application) {
    throw new Error('Application not found in this workspace')
  }
  if (application.stage !== input.expectedStage) {
    return { ok: false, reason: 'conflict' }
  }
  if (application.stage === input.stage) {
    return { ok: true }
  }
  const { reason, note, dueOn, handoff, offer, interview } = stageRecord(
    input.stage,
    input.action
  )

  const now = new Date().toISOString()
  // The conditional update is optimistic: simultaneous edits cannot silently
  // both claim the same old stage. A D1 batch is one transaction, and each
  // INSERT runs only when the statement before it wrote its row, so the stage,
  // its history and its activity are saved together, once, or not at all.
  const historyId = crypto.randomUUID()
  const interviewId = crypto.randomUUID()
  const changeId = crypto.randomUUID()
  // The interview claims its slot first, and the stage moves only with it.
  const booking =
    interview &&
    bookingStatements(db, {
      interviewId,
      changeId,
      workspaceId,
      jobId: application.job_id,
      actorUserId,
      now,
      round: null,
      plan: interview,
      applicationIds: [input.applicationId],
      fromStage: application.stage
    })
  const update = db
    .prepare(`UPDATE recruitment_applications
      SET stage=?,updated_at=? WHERE workspace_id=? AND id=? AND stage=?
      AND (? IS NULL OR EXISTS (SELECT 1 FROM recruitment_interviews WHERE id=?))`)
    .bind(
      input.stage,
      now,
      workspaceId,
      input.applicationId,
      application.stage,
      booking ? interviewId : null,
      interviewId
    )
  const statements = [
    update,
    db
      .prepare(`INSERT INTO recruitment_stage_history
      (id,workspace_id,application_id,from_stage,to_stage,actor_user_id,created_at,
       reason,note,due_on)
      SELECT ?,workspace_id,id,?,?,?,?,?,?,? FROM recruitment_applications
      WHERE workspace_id=? AND id=? AND stage=? AND changes()=1`)
      .bind(
        historyId,
        application.stage,
        input.stage,
        actorUserId,
        now,
        reason,
        note,
        dueOn,
        workspaceId,
        input.applicationId,
        input.stage
      )
  ]
  if (handoff !== null) {
    // An application is referred to HR once, even when it is hired again.
    statements.push(
      db
        .prepare(`INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,created_at)
        SELECT ?,workspace_id,id,?,'handoff',?,? FROM recruitment_applications
        WHERE workspace_id=? AND id=? AND changes()=1
        ON CONFLICT(workspace_id,application_id) WHERE kind='handoff' DO NOTHING`)
        .bind(
          crypto.randomUUID(),
          actorUserId,
          handoff,
          now,
          workspaceId,
          input.applicationId
        )
    )
  }
  if (input.action?.kind === 'postpone') {
    // A task already open keeps its words and owner; its day only moves earlier.
    statements.push(
      db
        .prepare(`INSERT INTO recruitment_follow_ups
        (id,workspace_id,application_id,owner_member_id,next_action,due_on,
         created_at,updated_at)
        SELECT ?,a.workspace_id,a.id,(SELECT m.id FROM workspace_members m
          WHERE m.workspaceId=a.workspace_id AND m.userId=?),?,?,?,?
        FROM recruitment_applications a
        WHERE a.workspace_id=? AND a.id=? AND changes()=1
        ON CONFLICT(workspace_id,application_id) WHERE completed_at IS NULL
        DO UPDATE SET due_on=excluded.due_on,revision=revision+1,
          updated_at=excluded.updated_at
        WHERE excluded.due_on<recruitment_follow_ups.due_on`)
        .bind(
          crypto.randomUUID(),
          actorUserId,
          POSTPONED_ACTIONS[input.action.lang][
            input.stage === 'offer' ? 'offer' : 'interview'
          ],
          input.action.dueOn,
          now,
          now,
          workspaceId,
          input.applicationId
        )
    )
  }
  if (offer) {
    statements.push(
      ...offerStatements(db, {
        offerId: crypto.randomUUID(),
        workspaceId,
        applicationId: input.applicationId,
        actorUserId,
        now,
        offer,
        changeNote: '',
        guard: { historyId }
      })
    )
  }
  if (input.stage === 'rejected' || input.stage === 'withdrawn') {
    statements.push(
      ...closingStatements(db, {
        historyId,
        workspaceId,
        applicationId: input.applicationId,
        actorUserId,
        now
      })
    )
  }
  const results = await db.batch(
    booking ? [booking.claim, ...statements, ...booking.record] : statements
  )
  if (results[booking ? 1 : 0]?.meta.changes) {
    return { ok: true }
  }
  const busy =
    interview && (await interviewersBusy(db, interviewId, workspaceId, interview))
  return { ok: false, reason: busy ? 'busy' : 'conflict' }
}

/** Only company owners/admins can enable intake, and only with HTTPS privacy URL. */
export async function saveRecruitmentApplicationSettingsHandler(input: {
  workspaceSlug: string
  privacyPolicyUrl: string
  acceptApplications: boolean
}): Promise<void> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug)
  const urlString = clean(input.privacyPolicyUrl, 1000)
  if (input.acceptApplications || urlString) {
    let url: URL
    try {
      url = new URL(urlString)
    } catch {
      throw new Error('Enter a valid HTTPS privacy policy URL')
    }
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.hash ||
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1'
    ) {
      throw new Error('Privacy policy must use an ordinary public HTTPS URL')
    }
  }
  await db
    .prepare(`INSERT INTO recruitment_application_settings
    (workspace_id,accept_applications,privacy_policy_url,updated_at)
    VALUES (?,?,?,?)
    ON CONFLICT(workspace_id) DO UPDATE SET
      accept_applications=excluded.accept_applications,
      privacy_policy_url=excluded.privacy_policy_url,
      updated_at=excluded.updated_at`)
    .bind(
      workspaceId,
      input.acceptApplications ? 1 : 0,
      urlString,
      new Date().toISOString()
    )
    .run()
  await purgePublicCareers(db, workspaceId, input.workspaceSlug)
}

/** Lazy, tenant-scoped timeline retrieval; no other company's history is exposed. */
export async function loadRecruitmentApplicationHistoryHandler(input: {
  workspaceSlug: string
  applicationId: string
}): Promise<Array<RecruitmentStageEvent>> {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const app = await db
    .prepare(
      'SELECT id FROM recruitment_applications WHERE workspace_id=? AND id=? LIMIT 1'
    )
    .bind(workspaceId, input.applicationId)
    .first()
  if (!app) {
    throw new Error('Application not found in this workspace')
  }
  const result = await db
    .prepare(`SELECT id,from_stage,to_stage,
      CASE WHEN actor_user_id IS NULL THEN 0 ELSE 1 END AS changed_by_team,created_at,
      reason,note,due_on
    FROM recruitment_stage_history
    WHERE workspace_id=? AND application_id=?
    ORDER BY created_at DESC,id DESC LIMIT 100`)
    .bind(workspaceId, input.applicationId)
    .all<RecruitmentStageEvent>()
  return result.results
}
