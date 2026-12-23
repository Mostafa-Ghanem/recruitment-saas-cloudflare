import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

export type TodayItemKind =
  | 'approval'
  | 'overdue'
  | 'evaluation'
  | 'interview'
  | 'due'
  | 'new'

/** One application waiting on the viewer: a name and job they can already open. */
export type TodayItem = {
  applicationId: string
  name: string
  jobTitle: string
  kind: TodayItemKind
}

/** A metric is null when the viewer's role cannot act on it. */
export type RecruitmentToday = {
  timeZone: string
  day: string
  /** The hour in the viewer's zone, for the greeting. */
  hour: number
  nextInterview: string | null
  items: ReadonlyArray<TodayItem>
  metrics: {
    interviewsToday: number | null
    pendingEvaluations: number | null
    pendingApprovals: number | null
    overdueFollowUps: number | null
    dueFollowUps: number | null
  }
}

/** List filters opened from the Today metrics. */
export type TodayFilter = 'today' | 'evaluation' | 'overdue' | 'due'

/** The list each Today metric opens; approvals open the hires panel instead. */
export const todayFilters = {
  interviews: 'today',
  evaluations: 'evaluation',
  overdue: 'overdue',
  due: 'due'
} as const satisfies Record<string, TodayFilter>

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
