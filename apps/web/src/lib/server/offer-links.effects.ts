import { env } from 'cloudflare:workers'
import {
  type IssueInput,
  type ReadInput,
  type DecideInput,
  type OfferPreview
} from './offer-links'
import { answerStatements, newestOfferSql } from './offer-record'
import { authorizedWorkspace } from './recruitment.effects'

async function hash(token: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, '0')).join('')
}

// Only the newest version can be shared, and only once an administrator has
// approved it. A newer version or a recorded answer ends the link by itself.
const shareable = `JOIN recruitment_applications a ON a.workspace_id=o.workspace_id AND a.id=o.application_id
  WHERE a.stage='offer' AND o.state='approved' AND ${newestOfferSql}`

export async function issueOffer(input: IssueInput) {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const token = crypto.randomUUID() + crypto.randomUUID()
  const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString()
  const result = await db
    .prepare(`INSERT INTO recruitment_offer_links
    (workspace_id,application_id,offer_id,token_hash,expires_at,issued_by)
    SELECT o.workspace_id,o.application_id,o.id,?,?,?
    FROM recruitment_offers o ${shareable} AND o.workspace_id=? AND o.id=?
    ON CONFLICT(workspace_id,application_id) DO UPDATE SET
    offer_id=excluded.offer_id,token_hash=excluded.token_hash,
    expires_at=excluded.expires_at,issued_by=excluded.issued_by`)
    .bind(await hash(token), expiresAt, actorUserId, workspaceId, input.offerId)
    .run()
  return result.meta.changes === 1 ? { token, expiresAt } : null
}

const eligible = `FROM recruitment_offer_links l
  JOIN workspaces w ON w.id=l.workspace_id
  JOIN recruitment_offers o ON o.id=l.offer_id AND o.workspace_id=l.workspace_id
  ${shareable}
  AND w.suspensionStatus='active' AND w.slug=? AND l.token_hash=? AND l.expires_at>?`

/** Null for every link that no longer works, so the page can say nothing more. */
export async function lookupOffer(input: ReadInput): Promise<OfferPreview | null> {
  if (!env.DB || input.token.length !== 72) {
    return null
  }
  const row = await env.DB.prepare(`SELECT w.name AS company,
    (SELECT title FROM recruitment_jobs j WHERE j.workspace_id=a.workspace_id AND j.id=a.job_id) AS job,
    o.currency,o.basic,o.housing,o.transport,o.other,o.terms,o.start_on AS startOn,
    (SELECT json_group_array(label) FROM (SELECT label FROM recruitment_offer_conditions
      WHERE offer_id=o.id ORDER BY position)) AS conditionList,
    l.expires_at AS expiresAt ${eligible}`)
    .bind(input.workspaceSlug, await hash(input.token), new Date().toISOString())
    .first<Omit<OfferPreview, 'conditions'> & { conditionList: string }>()
  if (!row) {
    return null
  }
  const { conditionList, ...offer } = row
  const conditions: Array<string> = JSON.parse(conditionList)
  return { ...offer, conditions }
}

export async function respondOffer(input: DecideInput) {
  if (!env.DB || input.token.length !== 72) {
    return false
  }
  const now = new Date().toISOString()
  const link = [input.workspaceSlug, await hash(input.token), now]
  const offer = await env.DB.prepare(
    `SELECT o.id,o.workspace_id AS workspaceId ${eligible}`
  )
    .bind(...link)
    .first<{ id: string; workspaceId: string }>()
  if (!offer) {
    return false
  }
  // The link is checked again where the answer is written, so a version or a
  // link that replaced it in between refuses the answer.
  const [answer] = await env.DB.batch(
    answerStatements(
      env.DB,
      {
        offerId: offer.id,
        workspaceId: offer.workspaceId,
        state: input.decision,
        now,
        actorUserId: null,
        details: 'Candidate response / رد المرشح'
      },
      {
        sql: `o.id=(SELECT l.offer_id FROM recruitment_offer_links l
          JOIN workspaces w ON w.id=l.workspace_id
          WHERE w.suspensionStatus='active' AND w.slug=?5 AND l.token_hash=?6 AND l.expires_at>?7)`,
        args: link
      }
    )
  )
  return answer?.meta.changes === 1
}
