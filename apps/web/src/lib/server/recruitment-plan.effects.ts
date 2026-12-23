import { recruitmentLimits } from './recruitment-plan-limits'
import { type PlanUsage } from './recruitment-plan'
import { authorizedWorkspace } from './recruitment.effects'

export async function loadPlanUsage(workspaceSlug: string): Promise<PlanUsage> {
  const { workspaceId, db } = await authorizedWorkspace(workspaceSlug, 'recruit')
  const limits = await recruitmentLimits(workspaceId)
  const used = await db
    .prepare(`SELECT
      (SELECT count(*) FROM recruitment_jobs WHERE workspace_id=?1 AND status<>'closed') AS jobs,
      (SELECT count(*) FROM recruitment_candidates WHERE workspace_id=?1) AS candidates`)
    .bind(workspaceId)
    .first<{ jobs: number; candidates: number }>()
  return {
    planId: limits.planId,
    openJobs: { used: used?.jobs ?? 0, limit: limits.openJobs },
    candidates: { used: used?.candidates ?? 0, limit: limits.candidates }
  }
}
