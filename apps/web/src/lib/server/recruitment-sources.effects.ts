import { authorizedWorkspace } from './recruitment.effects'
import { type RecruitmentSource } from './recruitment-sources'

export async function readRecruitmentSources(workspaceSlug: string, page: number) {
  const { workspaceId, db } = await authorizedWorkspace(workspaceSlug, 'recruit')
  const offset =
    Number.isSafeInteger(page) && page >= 0 && page < 1_000_000 ? page * 20 : 0
  const { results } = await db
    .prepare(`SELECT utm_source AS source, utm_campaign AS campaign,
      COUNT(*) AS applications, SUM(stage='interview') AS interviewing,
      SUM(stage='hired') AS hired, SUM(stage='rejected') AS rejected
      FROM recruitment_applications WHERE workspace_id=?
      GROUP BY utm_source,utm_campaign
      ORDER BY applications DESC,utm_source,utm_campaign LIMIT 21 OFFSET ?`)
    .bind(workspaceId, offset)
    .all<RecruitmentSource>()
  return { rows: results.slice(0, 20), more: results.length > 20 }
}
