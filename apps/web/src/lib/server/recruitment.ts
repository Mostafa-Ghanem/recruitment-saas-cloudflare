import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { InterviewPlan } from './interview-plan'
import { OfferTerms } from './offer-terms'

/**
 * Recruitment ATS first slice. Client-safe functions: business logic and
 * Cloudflare bindings only in recruitment.effects.ts (dynamic imports).
 */
export type RecruitmentJob = {
  id: string
  title: string
  department: string
  location: string
  employment_type: string
  description: string
  public_page: number
  application_count: number
  status: 'draft' | 'published' | 'closed'
  created_at: string
  updated_at: string
}

/** One job with its own pipeline (2D.5). */
export type RecruitmentJobDetail = {
  job: RecruitmentJob
  stages: Record<string, number>
  applications: Array<{
    id: string
    full_name: string
    stage: string
    created_at: string
  }>
  moreApplications: boolean
}

/** Why an application was rejected. Stored as the key, shown translated. */
export const rejectReasons = [
  'experience',
  'skills',
  'salary',
  'location',
  'unreachable',
  'no_show',
  'filled',
  'other'
] as const
export type RejectReason = (typeof rejectReasons)[number]

/**
 * A move names the stage the viewer saw; a newer change by someone else wins.
 * `busy`: the interview's time is taken, so neither it nor the move was saved.
 */
export type StageMoveResult = { ok: true } | { ok: false; reason: 'conflict' | 'busy' }

export type RecruitmentApplication = {
  id: string
  average_score?: number | null
  score_count?: number
  candidate_id: string
  full_name: string
  email: string
  phone: string
  job_id: string
  job_title: string
  stage: string
  created_at: string
  /** The open follow-up, in the list view. */
  follow_up_action?: string | null
  follow_up_due?: string | null
  follow_up_owner?: string | null
}

export type RecruitmentOverview = {
  moreJobs: boolean
  moreApplications: boolean
  staleBefore: string
  jobs: Array<RecruitmentJob>
  applications: Array<RecruitmentApplication>
  settings: {
    acceptApplications: boolean
    privacyPolicyUrl: string
    runtimeConfigured: boolean
  }
  viewer: { role: 'owner' | 'admin' | 'member' }
  counts: {
    jobs: number
    published: number
    applications: number
    interviewing: number
    newApplications: number
    staleApplications: number
  }
}

const WorkspaceInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  search: Schema.optional(Schema.String),
  status: Schema.optional(Schema.String),
  stage: Schema.optional(Schema.String),
  jobPage: Schema.optional(Schema.Number),
  applicantPage: Schema.optional(Schema.Number),
  timeZone: Schema.optional(Schema.String)
})
const JobInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  jobId: Schema.NonEmptyString
})
const CreateJobInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  title: Schema.String,
  department: Schema.String,
  location: Schema.String,
  employmentType: Schema.String,
  description: Schema.String
})
const EditJobInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  jobId: Schema.NonEmptyString,
  title: Schema.String,
  department: Schema.String,
  location: Schema.String,
  employmentType: Schema.String,
  description: Schema.String
})
const JobStatusInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  jobId: Schema.NonEmptyString,
  status: Schema.String
})
const CreateCandidateInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  jobId: Schema.NonEmptyString,
  fullName: Schema.String,
  phone: Schema.String,
  email: Schema.String
})
/** What the target stage records with the move, in the same transaction. */
const StageActionInput = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal('reject'),
    reason: Schema.Literals(rejectReasons),
    note: Schema.String
  }),
  Schema.Struct({
    kind: Schema.Literal('interview'),
    plan: InterviewPlan
  }),
  /** Writes the next offer version; it still needs an administrator's approval. */
  Schema.Struct({ kind: Schema.Literal('offer'), offer: OfferTerms }),
  /** Interview or offer details come later, by this calendar day. */
  Schema.Struct({
    kind: Schema.Literal('postpone'),
    dueOn: Schema.String,
    /** The mover's screen language, for the follow-up the postponement opens. */
    lang: Schema.Literals(['ar', 'en'])
  }),
  /** Asks HR for approval; it never creates the employee. */
  Schema.Struct({ kind: Schema.Literal('handoff'), details: Schema.String })
])
const MoveApplicationInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  applicationId: Schema.NonEmptyString,
  stage: Schema.String,
  /** The stage the viewer saw. A newer change by someone else wins. */
  expectedStage: Schema.String,
  action: Schema.optional(StageActionInput)
})
export type StageAction = typeof StageActionInput.Type
export type MoveApplicationInput = typeof MoveApplicationInput.Type

export const loadRecruitmentServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(WorkspaceInput))
  .handler(async ({ data }): Promise<RecruitmentOverview> => {
    const { loadRecruitmentHandler } = await import('./recruitment.effects')
    return loadRecruitmentHandler(data)
  })

export const loadRecruitmentJobServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(JobInput))
  .handler(async ({ data }): Promise<RecruitmentJobDetail> => {
    const { loadRecruitmentJobHandler } = await import('./recruitment-job.effects')
    return loadRecruitmentJobHandler(data)
  })

export const createRecruitmentJobServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(CreateJobInput))
  .handler(async ({ data }): Promise<{ id: string }> => {
    const { createRecruitmentJobHandler } = await import('./recruitment.effects')
    return createRecruitmentJobHandler(data)
  })

export const editRecruitmentJobServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(EditJobInput))
  .handler(async ({ data }): Promise<void> => {
    const { editRecruitmentJobHandler } = await import('./recruitment.effects')
    return editRecruitmentJobHandler(data)
  })

export const updateRecruitmentJobStatusServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(JobStatusInput))
  .handler(async ({ data }): Promise<void> => {
    const { updateRecruitmentJobStatusHandler } = await import('./recruitment.effects')
    return updateRecruitmentJobStatusHandler(data)
  })

export const addRecruitmentCandidateServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(CreateCandidateInput))
  .handler(async ({ data }): Promise<{ alreadyExists: boolean }> => {
    const { addRecruitmentCandidateHandler } = await import('./recruitment.effects')
    return addRecruitmentCandidateHandler(data)
  })

export const moveRecruitmentApplicationServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(MoveApplicationInput))
  .handler(async ({ data }): Promise<StageMoveResult> => {
    const { moveRecruitmentApplicationHandler } = await import('./recruitment.effects')
    return moveRecruitmentApplicationHandler(data)
  })

const SaveApplicationSettingsInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  privacyPolicyUrl: Schema.String,
  acceptApplications: Schema.Boolean
})

export const saveRecruitmentApplicationSettingsServerFn = createServerFn({
  method: 'POST'
})
  .validator(Schema.decodeUnknownSync(SaveApplicationSettingsInput))
  .handler(async ({ data }): Promise<void> => {
    const { saveRecruitmentApplicationSettingsHandler } =
      await import('./recruitment.effects')
    return saveRecruitmentApplicationSettingsHandler(data)
  })

export type RecruitmentStageEvent = {
  id: string
  from_stage: string | null
  to_stage: string
  changed_by_team: number
  created_at: string
  reason: string | null
  note: string
  due_on: string | null
}

const ApplicationHistoryInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  applicationId: Schema.NonEmptyString
})

export const loadRecruitmentApplicationHistoryServerFn = createServerFn({
  method: 'GET'
})
  .validator(Schema.decodeUnknownSync(ApplicationHistoryInput))
  .handler(async ({ data }): Promise<Array<RecruitmentStageEvent>> => {
    const { loadRecruitmentApplicationHistoryHandler } =
      await import('./recruitment.effects')
    return loadRecruitmentApplicationHistoryHandler(data)
  })
