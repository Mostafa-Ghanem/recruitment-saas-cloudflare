/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server function validation follows recruitment.effects.ts. */
import { type HiringActivity, type HiringApplication, type HiringInput } from './hiring'
import { checkedEvaluation, sameCriteriaSql } from './evaluation-record'
import { authorizedWorkspace } from './recruitment.effects'

export async function loadHiringActivitiesHandler(
  input: HiringApplication
): Promise<Array<HiringActivity>> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const result = await db
    .prepare(`SELECT id,kind,details,scheduled_at AS scheduledAt,
      interview_event AS interviewEvent,score,criteria AS scored,offer_status AS offerStatus,created_at AS createdAt
      FROM recruitment_hiring_activities
      WHERE workspace_id=? AND application_id=?
      ORDER BY created_at DESC,rowid DESC LIMIT 100`)
    .bind(workspaceId, input.applicationId)
    .all<Omit<HiringActivity, 'criteria'> & { scored: string | null }>()
  return result.results.map((row) => {
    const criteria: HiringActivity['criteria'] = row.scored
      ? JSON.parse(row.scored)
      : []
    return Object.assign(row, { criteria })
  })
}

export async function addHiringActivityHandler(input: HiringInput): Promise<void> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const details = input.details.trim()
  const { kind, offerStatus } = input
  if (details.length > 2000 || (!details && kind !== 'handoff')) {
    throw new Error('Invalid activity details')
  }
  const evaluation = kind === 'feedback' ? checkedEvaluation(input) : null
  if (
    kind === 'offer' &&
    !['draft', 'sent', 'accepted', 'declined'].includes(offerStatus)
  ) {
    throw new Error('Invalid offer status')
  }

  // Each entry is its own immutable history record. Check eligibility and
  // append in one statement, even when two people request a handoff at once.
  const result = await db
    .prepare(`INSERT INTO recruitment_hiring_activities
      (id,workspace_id,application_id,actor_user_id,kind,details,
       score,criteria,offer_status,created_at)
      SELECT ?,a.workspace_id,a.id,?,?,?,?,?,?,?
      FROM recruitment_applications a
      WHERE a.workspace_id=? AND a.id=? AND (? <> 'handoff' OR a.stage='hired')
      AND (? <> 'feedback' OR ${sameCriteriaSql})
      ON CONFLICT(workspace_id,application_id) WHERE kind='handoff' DO NOTHING`)
    .bind(
      crypto.randomUUID(),
      actorUserId,
      kind,
      details,
      evaluation?.score ?? null,
      evaluation?.criteria ?? null,
      kind === 'offer' ? offerStatus : null,
      new Date().toISOString(),
      workspaceId,
      input.applicationId,
      kind,
      kind,
      evaluation?.labels ?? '[]'
    )
    .run()
  if (result.meta.changes !== 1) {
    throw new Error('Application unavailable or handoff already recorded')
  }
}
