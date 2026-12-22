import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { InterviewPlan } from './interview-plan'

/** Interviews as slots of their own. Client-safe declarations. */

export type InterviewMode = InterviewPlan['mode']
export const interviewModes: ReadonlyArray<InterviewMode> = [
  'in_person',
  'phone',
  'video'
]

export type Interview = {
  id: string
  jobId: string
  jobTitle: string
  round: number
  startsAt: string
  endsAt: string
  timeZone: string
  mode: InterviewMode
  details: string
  state: 'scheduled' | 'cancelled'
  revision: number
  updatedAt: string
  /** 1 while the time is still ahead, by the server's clock. */
  upcoming: 0 | 1
  interviewers: Array<{ memberId: string; name: string }>
  /** Only the candidates the viewer may open. */
  participants: Array<{
    applicationId: string
    name: string
    stage: string
    /** 1 came, 0 did not, null not recorded. Always null for an assignee. */
    attended: 0 | 1 | null
  }>
}
export type InterviewList = { canManage: boolean; interviews: Array<Interview> }

export type InterviewOptions = {
  jobs: Array<{ id: string; title: string }>
  interviewers: Array<{ id: string; name: string }>
  candidates: Array<{ id: string; name: string; stage: string }>
}

/** `busy`: an interviewer has another interview then. `stale`: it changed first. */
export type InterviewResult = { ok: true } | { ok: false; reason: 'busy' | 'stale' }

const scope = { workspaceSlug: Schema.NonEmptyString }
const ListInput = Schema.Struct({
  ...scope,
  /** One application's interviews, or those overlapping a range of instants. */
  show: Schema.Union([
    Schema.Struct({ applicationId: Schema.NonEmptyString }),
    Schema.Struct({ from: Schema.String, to: Schema.String })
  ])
})
const OptionsInput = Schema.Struct({
  ...scope,
  /** Null lists the jobs to choose from. */
  about: Schema.NullOr(
    Schema.Union([
      Schema.Struct({ jobId: Schema.NonEmptyString }),
      Schema.Struct({ applicationId: Schema.NonEmptyString })
    ])
  )
})
const Seen = Schema.Struct({ id: Schema.NonEmptyString, revision: Schema.Number })
const SaveInput = Schema.Struct({
  ...scope,
  /** The interview the viewer edited, or null to book one. */
  current: Schema.NullOr(Seen),
  jobId: Schema.NonEmptyString,
  applicationIds: Schema.Array(Schema.NonEmptyString),
  /** Null continues from the candidates' last round. */
  round: Schema.NullOr(Schema.Number),
  plan: InterviewPlan
})
const CancelInput = Schema.Struct({ ...scope, current: Seen, reason: Schema.String })
export type ListInterviewsInput = typeof ListInput.Type
export type InterviewOptionsInput = typeof OptionsInput.Type
export type SaveInterviewInput = typeof SaveInput.Type
export type CancelInterviewInput = typeof CancelInput.Type

export const loadInterviewsServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ListInput))
  .handler(async ({ data }): Promise<InterviewList> => {
    const { loadInterviewsHandler } = await import('./interviews.effects')
    return loadInterviewsHandler(data)
  })

export const loadInterviewOptionsServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(OptionsInput))
  .handler(async ({ data }): Promise<InterviewOptions> => {
    const { loadInterviewOptionsHandler } = await import('./interviews.effects')
    return loadInterviewOptionsHandler(data)
  })

export const saveInterviewServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SaveInput))
  .handler(async ({ data }): Promise<InterviewResult> => {
    const { saveInterviewHandler } = await import('./interviews.effects')
    return saveInterviewHandler(data)
  })

export const cancelInterviewServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(CancelInput))
  .handler(async ({ data }): Promise<InterviewResult> => {
    const { cancelInterviewHandler } = await import('./interviews.effects')
    return cancelInterviewHandler(data)
  })
