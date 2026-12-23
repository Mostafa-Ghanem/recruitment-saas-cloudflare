import { Billing } from '@b2b-saas-starter/billing/billing'
import { Effect } from 'effect'

import { runCapabilities } from '../capabilities'

/**
 * The recruitment ceilings of Billing's effective plan, read at request time.
 * It never comes from the client or from a stored workspace context.
 */
export async function recruitmentLimits(workspaceId: string) {
  const plan = await runCapabilities(
    Effect.flatMap(Billing, (billing) => billing.currentPlanForWorkspace(workspaceId))
  )
  const { openJobs, candidates } = plan.limits
  return { planId: plan.id, openJobs, candidates }
}
