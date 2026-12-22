import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/**
 * Recruitment results. Client-safe declarations.
 *
 * Every figure describes one cohort: the applications submitted in the chosen
 * period, with whatever happened to them until now. An application counts once
 * per figure however often it moved.
 */
export const ReportFilters = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  timeZone: Schema.NonEmptyString,
  /** First and last calendar day in the viewer's time zone. */
  from: Schema.String,
  to: Schema.String,
  /** Empty for every job. */
  jobId: Schema.String,
  /** A normalised utm_source, '' for no source, or null for every source. */
  source: Schema.NullOr(Schema.String)
})
export type ReportFilters = typeof ReportFilters.Type

export const funnelStages = [
  'new',
  'screening',
  'shortlisted',
  'interview',
  'offer'
] as const
export type FunnelStage = (typeof funnelStages)[number]

export type RecruitmentReport = {
  applications: number
  /** Applications without a creation event; conversion and time leave them out. */
  unrecorded: number
  hired: number
  /** Hired applications whose path is recorded: the funnel's last step. */
  hiredRecorded: number
  rejected: number
  withdrawn: number
  /** Recorded applications that reached the stage or a later one. */
  reached: Record<Exclude<FunnelStage, 'new'>, number>
  stageTimes: Array<{
    stage: string
    /** Applications that left the stage, and their average total days in it. */
    finished: number
    days: number | null
    /** Applications in it now; their time is not complete, so not averaged. */
    current: number
  }>
  firstAction: { count: number; days: number | null }
  timeToHire: { count: number; days: number | null }
  interviews: { attended: number; absent: number; unrecorded: number; upcoming: number }
  offers: { accepted: number; declined: number; waiting: number }
  jobs: Array<{ id: string; title: string }>
  moreJobs: boolean
  sources: Array<{ key: string; label: string }>
}

export type TeamMemberReport = {
  id: string
  name: string | null
  applications: number
  moves: number
  contacts: number
  interviews: number
  evaluations: number
  hires: number
}

export const loadRecruitmentReportServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ReportFilters))
  .handler(async ({ data }): Promise<RecruitmentReport> => {
    const { loadRecruitmentReportHandler } =
      await import('./recruitment-report.effects')
    return loadRecruitmentReportHandler(data)
  })

/** Names colleagues, so administrators only. */
export const loadTeamReportServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ReportFilters))
  .handler(async ({ data }): Promise<Array<TeamMemberReport>> => {
    const { loadTeamReportHandler } = await import('./recruitment-report.effects')
    return loadTeamReportHandler(data)
  })
