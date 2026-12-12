import { env } from 'cloudflare:workers'
import {
  type IssueInput,
  type ReadInput,
  type DecideInput,
  type OfferPreview
} from './offer-links'
import { authorizedWorkspace } from './recruitment.effects'

async function hash(token: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

// Only the newest draft or sent offer is shareable. An appended decision
// displaces the draft in the same atomic INSERT, making replay impossible.
const currentOffer = `
  JOIN recruitment_applications a ON a.workspace_id=h.workspace_id AND a.id=h.application_id
  WHERE a.stage='offer' AND h.kind='offer' AND h.offer_status IN ('draft','sent')
  AND h.rowid=(SELECT max(x.rowid) FROM recruitment_hiring_activities x
    WHERE x.workspace_id=h.workspace_id AND x.application_id=h.application_id AND x.kind='offer')`

export async function issueOffer(input: IssueInput) {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const token = crypto.randomUUID() + crypto.randomUUID()
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString()
  const result = await db
    .prepare(`INSERT INTO recruitment_offer_links
    (workspace_id,application_id,activity_id,token_hash,expires_at,issued_by)
    SELECT h.workspace_id,h.application_id,h.id,?,?,?
    FROM recruitment_hiring_activities h ${currentOffer}
    AND h.workspace_id=? AND h.application_id=? AND h.id=?
    ON CONFLICT(workspace_id,application_id) DO UPDATE SET
    activity_id=excluded.activity_id,token_hash=excluded.token_hash,
    expires_at=excluded.expires_at,issued_by=excluded.issued_by`)
    .bind(
      await hash(token),
      expiresAt,
      actorUserId,
      workspaceId,
      input.applicationId,
      input.activityId
    )
    .run()
  return result.meta.changes === 1 ? { token, expiresAt } : null
}

const eligible = `FROM recruitment_offer_links l
  JOIN workspaces w ON w.id=l.workspace_id
  JOIN recruitment_hiring_activities h ON h.id=l.activity_id
  AND h.workspace_id=l.workspace_id AND h.application_id=l.application_id
  ${currentOffer}
  AND w.suspensionStatus='active' AND w.slug=? AND l.token_hash=? AND l.expires_at>?`

export async function lookupOffer(input: ReadInput): Promise<OfferPreview | null> {
  if (!env.DB || input.token.length !== 72) {
    return null
  }
  return env.DB.prepare(`SELECT w.name AS company,
    (SELECT title FROM recruitment_jobs j WHERE j.workspace_id=a.workspace_id AND j.id=a.job_id) AS job,
    h.details,l.expires_at AS expiresAt ${eligible}`)
    .bind(input.workspaceSlug, await hash(input.token), new Date().toISOString())
    .first<OfferPreview>()
}

export async function respondOffer(input: DecideInput) {
  if (!env.DB || input.token.length !== 72) {
    return false
  }
  const now = new Date().toISOString()
  const result = await env.DB.prepare(`INSERT INTO recruitment_hiring_activities
    (id,workspace_id,application_id,actor_user_id,kind,details,offer_status,created_at)
    SELECT ?,l.workspace_id,l.application_id,'candidate:'||a.candidate_id,'offer',
    'Candidate response / رد المرشح',?,? ${eligible}`)
    .bind(
      crypto.randomUUID(),
      input.decision,
      now,
      input.workspaceSlug,
      await hash(input.token),
      now
    )
    .run()
  return result.meta.changes === 1
}
