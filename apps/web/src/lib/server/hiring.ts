import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { evaluationInput } from './evaluation-input'
import { type CriterionScore } from './evaluations'

const applicationFields = {
  workspaceSlug: Schema.NonEmptyString,
  applicationId: Schema.NonEmptyString
}
const Application = Schema.Struct(applicationFields)
const Activity = Schema.Struct({
  ...applicationFields,
  /** Interviews are booked on their own; their history entries only read. */
  kind: Schema.Literals(['note', 'feedback', 'offer', 'handoff']),
  ...evaluationInput,
  offerStatus: Schema.String
})

export type HiringApplication = typeof Application.Type
export type HiringInput = typeof Activity.Type
export type HiringActivity = {
  id: string
  kind: HiringInput['kind'] | 'interview'
  details: string
  /** The time an interview entry set or cancelled. */
  scheduledAt: string | null
  interviewEvent: 'booked' | 'rescheduled' | 'cancelled' | null
  score: number | null
  criteria: Array<CriterionScore>
  offerStatus: string | null
  createdAt: string
}

export const loadHiringActivities = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(Application))
  .handler(async ({ data }): Promise<Array<HiringActivity>> => {
    const { loadHiringActivitiesHandler } = await import('./hiring.effects')
    return loadHiringActivitiesHandler(data)
  })

export const addHiringActivity = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(Activity))
  .handler(async ({ data }): Promise<void> => {
    const { addHiringActivityHandler } = await import('./hiring.effects')
    return addHiringActivityHandler(data)
  })
