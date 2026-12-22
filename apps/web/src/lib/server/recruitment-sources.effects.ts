import { campaignKeySql, reportCohort } from './recruitment-cohort'
import { authorizedWorkspace } from './recruitment.effects'
import { type RecruitmentSource, type SourceInput } from './recruitment-sources'

/** The report's applications by source and campaign, at their current stage. */
export async function readRecruitmentSources(input: SourceInput) {
  const { workspaceId, db } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const cohort = await reportCohort(input, workspaceId)
  const { page } = input
  const offset =
    Number.isSafeInteger(page) && page >= 0 && page < 1_000_000 ? page * 20 : 0
  const { results } = await db
    .prepare(`WITH ${cohort.sql}
      SELECT MIN(trim(utm_source)) AS source,MIN(trim(utm_campaign)) AS campaign,
      COUNT(*) AS applications, SUM(stage='interview') AS interviewing,
      SUM(stage='hired') AS hired, SUM(stage='rejected') AS rejected
      FROM cohort
      GROUP BY ${campaignKeySql('utm_source')},${campaignKeySql('utm_campaign')}
      ORDER BY applications DESC,source,campaign LIMIT 21 OFFSET ?`)
    .bind(...cohort.args, offset)
    .all<RecruitmentSource>()
  return { rows: results.slice(0, 20), more: results.length > 20 }
}
