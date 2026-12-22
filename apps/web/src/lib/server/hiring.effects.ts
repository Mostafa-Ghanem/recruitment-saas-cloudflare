/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server function validation follows recruitment.effects.ts. */
import { type HiringActivity, type HiringApplication, type HiringInput } from './hiring'
import { isStoredInstant } from './recruitment-today-window'
import { authorizedWorkspace } from './recruitment.effects'

export async function loadHiringActivitiesHandler(
  input: HiringApplication
): Promise<Array<HiringActivity>> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const result = await db
    .prepare(`SELECT h.id,h.kind,h.details,h.scheduled_at AS scheduledAt,
      h.score,h.offer_status AS offerStatus,t.attended,h.scheduled_at>? AS upcoming,
      h.created_at AS createdAt
      FROM recruitment_hiring_activities h
      LEFT JOIN recruitment_interview_attendance t
        ON t.activity_id=h.id AND t.workspace_id=h.workspace_id
      WHERE h.workspace_id=? AND h.application_id=?
      ORDER BY h.created_at DESC,h.rowid DESC LIMIT 100`)
    .bind(new Date().toISOString(), workspaceId, input.applicationId)
    .all<HiringActivity>()
  return result.results
}

export async function addHiringActivityHandler(input: HiringInput): Promise<void> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const details = input.details.trim()
  const { kind, scheduledAt, score, offerStatus } = input
  if (details.length > 2000 || (!details && kind !== 'handoff')) {
    throw new Error('Invalid activity details')
  }
  if (kind === 'interview' && !isStoredInstant(scheduledAt)) {
    throw new Error('Invalid interview time')
  }
  if (kind === 'feedback' && (!Number.isInteger(score) || score < 1 || score > 5)) {
    throw new Error('Invalid interview score')
  }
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
      (id,workspace_id,application_id,actor_user_id,kind,details,scheduled_at,
       score,offer_status,created_at)
      SELECT ?,workspace_id,id,?,?,?,?,?,?,?
      FROM recruitment_applications
      WHERE workspace_id=? AND id=? AND (? <> 'handoff' OR stage='hired')
      ON CONFLICT(workspace_id,application_id) WHERE kind='handoff' DO NOTHING`)
    .bind(
      crypto.randomUUID(),
      actorUserId,
      kind,
      details,
      kind === 'interview' ? scheduledAt : null,
      kind === 'feedback' ? score : null,
      kind === 'offer' ? offerStatus : null,
      new Date().toISOString(),
      workspaceId,
      input.applicationId,
      kind
    )
    .run()
  if (result.meta.changes !== 1) {
    throw new Error('Application unavailable or handoff already recorded')
  }
}
