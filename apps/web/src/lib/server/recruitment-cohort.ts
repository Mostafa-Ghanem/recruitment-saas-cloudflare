/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server function validation follows recruitment.effects.ts. */
import { Effect } from 'effect'
import { isReportPeriod } from '@/lib/report-period'
import { type ReportFilters } from './recruitment-report'
import { zonedDayBoundary } from './zoned-day-boundary'

/** One source or campaign name whatever its letter case or extra spaces. */
export function campaignKeySql(column: string): string {
  return `lower(replace(replace(replace(trim(${column}),' ',char(1)||char(2)),
    char(2)||char(1),''),char(1)||char(2),' '))`
}

/** The chosen days as UTC instants, in the viewer's time zone. */
async function periodBounds(input: Pick<ReportFilters, 'from' | 'to' | 'timeZone'>) {
  const [start, end] = await Effect.runPromise(
    Effect.all([
      zonedDayBoundary(input.from, 'start', input.timeZone),
      zonedDayBoundary(input.to, 'end', input.timeZone)
    ])
  )
  if (!isReportPeriod(input.from, input.to)) {
    throw new Error('Validation: choose a period of one day to one year')
  }
  return [start, end]
}

/**
 * The applications a report describes, read through the (workspace_id,
 * created_at) index: materialized, so no later GROUP BY widens the scan to the
 * whole company. Bind `args` first: the workspace comes from the gate.
 */
export async function reportCohort(input: ReportFilters, workspaceId: string) {
  const [start, end] = await periodBounds(input)
  const { source, jobId } = input
  return {
    sql: `cohort AS MATERIALIZED (
      SELECT a.id,a.workspace_id,a.stage,a.created_at,a.utm_source,a.utm_campaign
      FROM recruitment_applications a
      WHERE a.workspace_id=? AND a.created_at>=? AND a.created_at<=?
      ${jobId ? 'AND a.job_id=?' : ''}
      ${source === null ? '' : `AND ${campaignKeySql('a.utm_source')}=?`})`,
    args: [
      workspaceId,
      start,
      end,
      ...(jobId ? [jobId] : []),
      ...(source === null ? [] : [source])
    ]
  }
}
