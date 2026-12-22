import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { type CriterionScore } from './evaluations'

/** The viewer's recruitment access that shaped this profile. */
export type CandidateProfileAccess = 'admin' | 'recruiter' | 'manager' | 'interviewer'

export type CandidateProfileStageEvent = {
  id: string
  fromStage: string | null
  toStage: string
  changedByTeam: boolean
  createdAt: string
  /** Why it was rejected, and the date its action was postponed to. */
  reason: string | null
  note: string
  dueOn: string | null
}

export type CandidateProfileActivity = {
  id: string
  kind: 'note' | 'interview' | 'feedback' | 'offer' | 'handoff'
  details: string
  /** The time an interview entry set or cancelled; history, not the plan. */
  scheduledAt: string | null
  interviewEvent: 'booked' | 'rescheduled' | 'cancelled' | null
  score: number | null
  criteria: Array<CriterionScore>
  offerStatus: string | null
  createdAt: string
  /** Written by the viewer. Assignees only ever receive their own feedback. */
  mine: boolean
}

/** One application, kept apart from the person and from other applications. */
export type CandidateProfileApplication = {
  id: string
  jobId: string
  jobTitle: string
  stage: string
  createdAt: string
  history: Array<CandidateProfileStageEvent>
  activities: Array<CandidateProfileActivity>
  /** Interviews still on; their details load on their own. */
  interviews: number
  /** Whether a CV is attached; null when the viewer cannot handle CVs. */
  cv: boolean | null
}

export type CandidateProfileEmployee = {
  id: string
  applicationId: string
  title: string
  department: string
  startDate: string
  createdAt: string
  documents: boolean
  access: boolean
  orientation: boolean
}

export type CandidateProfile = {
  access: CandidateProfileAccess
  person: {
    id: string
    fullName: string
    /**
     * When the person entered the candidate pool, and their contact details:
     * null unless the viewer is an administrator or recruiter.
     */
    createdAt: string | null
    email: string | null
    phone: string | null
  }
  /**
   * Applications in this workspace the viewer may see, newest first. A manager
   * or interviewer receives only the one they opened, with an empty history.
   */
  applications: Array<CandidateProfileApplication>
  /** The approved employee record, for administrators only. */
  employee: CandidateProfileEmployee | null
}

const ProfileInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  applicationId: Schema.NonEmptyString
})

export type CandidateProfileInput = typeof ProfileInput.Type

export const loadCandidateProfileServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ProfileInput))
  .handler(async ({ data }): Promise<CandidateProfile> => {
    const { loadCandidateProfileHandler } =
      await import('./recruitment-profile.effects')
    return loadCandidateProfileHandler(data)
  })
