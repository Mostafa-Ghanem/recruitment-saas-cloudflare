import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/** A metric is null when the viewer's role cannot act on it. */
export type RecruitmentToday = {
  timeZone: string
  day: string
  nextInterview: string | null
  metrics: {
    interviewsToday: number | null
    pendingEvaluations: number | null
    pendingApprovals: number | null
  }
}

/** List filters opened from the Today metrics. */
export type TodayFilter = 'today' | 'evaluation'

const TodayInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  timeZone: Schema.NonEmptyString
})

export const loadRecruitmentTodayServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(TodayInput))
  .handler(async ({ data }): Promise<RecruitmentToday> => {
    const { loadRecruitmentTodayHandler } = await import('./recruitment-today.effects')
    return loadRecruitmentTodayHandler(data)
  })
