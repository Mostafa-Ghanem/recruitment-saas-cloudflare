import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

const applicationFields = {
  workspaceSlug: Schema.NonEmptyString,
  applicationId: Schema.NonEmptyString
}
const Application = Schema.Struct(applicationFields)
const Activity = Schema.Struct({
  ...applicationFields,
  kind: Schema.Literals(['note', 'interview', 'feedback', 'offer', 'handoff']),
  details: Schema.String,
  scheduledAt: Schema.String,
  score: Schema.Number,
  offerStatus: Schema.String
})

export type HiringApplication = typeof Application.Type
export type HiringInput = typeof Activity.Type
export type HiringActivity = {
  id: string
  kind: HiringInput['kind']
  details: string
  scheduledAt: string | null
  score: number | null
  offerStatus: string | null
  /** Interviews only: 1 came, 0 did not, null not recorded. */
  attended: 0 | 1 | null
  /** 1 while the interview time is still ahead. */
  upcoming: 0 | 1 | null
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
