import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/** What a company's plan allows in recruitment and how much is used. Client-safe. */
export type PlanUsage = {
  planId: string
  openJobs: { used: number; limit: number | null }
  candidates: { used: number; limit: number | null }
}

const PlanInput = Schema.Struct({ workspaceSlug: Schema.NonEmptyString })

export const loadRecruitmentPlanServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.toStandardSchemaV1(PlanInput))
  .handler(async ({ data }): Promise<PlanUsage> => {
    const { loadPlanUsage } = await import('./recruitment-plan.effects')
    return loadPlanUsage(data.workspaceSlug)
  })
