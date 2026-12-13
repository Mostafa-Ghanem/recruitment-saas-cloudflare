import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/** The viewer's recruitment access that shaped this profile. */
export type CandidateProfileAccess = 'admin' | 'recruiter' | 'manager' | 'interviewer'

export type CandidateProfileStageEvent = {
  id: string
  fromStage: string | null
  toStage: string
  changedByTeam: boolean
  createdAt: string
}

export type CandidateProfileActivity = {
  id: string
  kind: 'note' | 'interview' | 'feedback' | 'offer' | 'handoff'
  details: string
  scheduledAt: string | null
  score: number | null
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
    createdAt: string
    /** Contact details are null unless the viewer is an administrator or recruiter. */
    email: string | null
    phone: string | null
  }
  /** Applications in this workspace the viewer may see, newest first. */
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
