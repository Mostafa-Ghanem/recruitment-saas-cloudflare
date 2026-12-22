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
    .prepare(`WITH ${cohort.sql},paid AS MATERIALIZED (
        SELECT DISTINCT ${campaignKeySql('source')} AS source_key,
          ${campaignKeySql('campaign')} AS campaign_key
        FROM recruitment_campaign_spend
        WHERE workspace_id=? AND starts_on<=? AND ends_on>=?),
      grouped AS (
      SELECT ${campaignKeySql('utm_source')} AS source_key,
        ${campaignKeySql('utm_campaign')} AS campaign_key,
        MIN(trim(utm_source)) AS source,MIN(trim(utm_campaign)) AS campaign,
      COUNT(*) AS applications, SUM(stage='interview') AS interviewing,
      SUM(stage='hired') AS hired, SUM(stage='rejected') AS rejected
      FROM cohort
      GROUP BY 1,2)
      SELECT source,campaign,applications,interviewing,hired,rejected,
        (source_key,campaign_key) IN (SELECT source_key,campaign_key FROM paid) AS spend
      FROM grouped
      ORDER BY applications DESC,source,campaign LIMIT 21 OFFSET ?`)
    .bind(...cohort.args, workspaceId, input.to, input.from, offset)
    .all<RecruitmentSource>()
  return { rows: results.slice(0, 20), more: results.length > 20 }
}
