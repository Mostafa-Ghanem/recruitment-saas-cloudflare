/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import {
  answerStatements,
  checkedOffer,
  newestOfferSql,
  offerStatements
} from './offer-record'
import {
  type AnswerOfferInput,
  type ApplicationOffers,
  type ConditionInput,
  type DecideOfferInput,
  type Offer,
  type OfferCondition,
  type OfferResult,
  type OffersInput,
  type PendingOffer,
  type SaveOfferInput
} from './offers'
import { pendingOfferSql } from './recruitment-today-window'
import { authorizedWorkspace, clean } from './recruitment.effects'

type Row<Version> = Omit<Version, 'conditions'> & { conditionList: string }

/** Pay is read only by recruiters and administrators, who hold 'recruit'. */
const offerColumns = `o.id,o.version,o.currency,o.basic,o.housing,o.transport,o.other,
  o.start_on AS startOn,o.terms,o.state,o.change_note AS changeNote,
  o.decision_note AS decisionNote,o.created_at AS createdAt,
  (SELECT u.name FROM user u WHERE u.id=o.created_by_user_id) AS createdBy,
  (SELECT u.name FROM user u WHERE u.id=o.decided_by_user_id) AS decidedBy,
  (SELECT json_group_array(json_object('id',c.id,'label',c.label,'state',c.state))
    FROM (SELECT * FROM recruitment_offer_conditions
      WHERE offer_id=o.id AND workspace_id=o.workspace_id ORDER BY position) c) AS conditionList`

function withConditions<Version extends Row<Offer>>({
  conditionList,
  ...offer
}: Version) {
  const conditions: Array<OfferCondition> = JSON.parse(conditionList)
  return Object.assign(offer, { conditions })
}

export async function loadOffersHandler(
  input: OffersInput
): Promise<ApplicationOffers> {
  const { db, workspaceId, permission } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const application = await db
    .prepare(`SELECT a.stage,(SELECT l.expires_at FROM recruitment_offer_links l
        WHERE l.workspace_id=a.workspace_id AND l.application_id=a.id AND l.expires_at>?) AS link
      FROM recruitment_applications a WHERE a.workspace_id=? AND a.id=?`)
    .bind(new Date().toISOString(), workspaceId, input.applicationId)
    .first<{ stage: string; link: string | null }>()
  if (!application) {
    throw new Error('Application not found in this workspace')
  }
  const { results } = await db
    .prepare(`SELECT ${offerColumns} FROM recruitment_offers o
      WHERE o.workspace_id=? AND o.application_id=? ORDER BY o.version DESC LIMIT 50`)
    .bind(workspaceId, input.applicationId)
    .all<Row<Offer>>()
  return {
    canApprove: permission === 'admin',
    stage: application.stage,
    offers: results.map(withConditions),
    linkExpiresAt: application.link
  }
}

export async function loadPendingOffersHandler(input: {
  workspaceSlug: string
}): Promise<Array<PendingOffer>> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug)
  const { results } = await db
    .prepare(`SELECT ${offerColumns},a.id AS applicationId,c.full_name AS name,
        j.title AS jobTitle
      FROM recruitment_offers o
      JOIN recruitment_applications a ON a.workspace_id=o.workspace_id AND a.id=o.application_id
      JOIN recruitment_candidates c ON c.workspace_id=a.workspace_id AND c.id=a.candidate_id
      JOIN recruitment_jobs j ON j.workspace_id=a.workspace_id AND j.id=a.job_id
      WHERE o.workspace_id=? AND ${newestOfferSql} AND ${pendingOfferSql}
      ORDER BY o.created_at,o.id LIMIT 100`)
    .bind(workspaceId)
    .all<Row<PendingOffer>>()
  return results.map(withConditions)
}

export async function saveOfferHandler(input: SaveOfferInput): Promise<OfferResult> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const { expected } = input
  const [version] = await db.batch(
    offerStatements(db, {
      offerId: crypto.randomUUID(),
      workspaceId,
      applicationId: input.applicationId,
      actorUserId,
      now: new Date().toISOString(),
      offer: checkedOffer(input.offer),
      changeNote: clean(input.changeNote, 500),
      guard: { newest: expected ? `${expected.version}:${expected.state}` : '' }
    })
  )
  return version?.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}

/** An administrator approves or returns the newest version; nobody else can. */
export async function decideOfferHandler(
  input: DecideOfferInput
): Promise<OfferResult> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug
  )
  const note = clean(input.note, 500)
  if (input.decision === 'returned' && !note) {
    throw new Error('Validation: write what should change')
  }
  const result = await db
    .prepare(`UPDATE recruitment_offers AS o
      SET state=?,decided_by_user_id=?,decided_at=?,decision_note=?
      WHERE o.id=? AND o.workspace_id=? AND o.state='pending' AND ${newestOfferSql}
      AND EXISTS (SELECT 1 FROM recruitment_applications a
        WHERE a.workspace_id=o.workspace_id AND a.id=o.application_id AND a.stage='offer')`)
    .bind(
      input.decision,
      actorUserId,
      new Date().toISOString(),
      note,
      input.offerId,
      workspaceId
    )
    .run()
  return result.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}

export async function answerOfferHandler(
  input: AnswerOfferInput
): Promise<OfferResult> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const note = clean(input.note, 500)
  const [saved] = await db.batch(
    answerStatements(db, {
      offerId: input.offerId,
      workspaceId,
      state: input.answer,
      now: new Date().toISOString(),
      actorUserId,
      details: ['سجّله فريق التوظيف / Recorded by the recruiting team', note]
        .filter(Boolean)
        .join('\n')
    })
  )
  return saved?.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}

/** Waiving a condition, or undoing that, is an administrator's decision. */
export async function setConditionHandler(input: ConditionInput): Promise<OfferResult> {
  const { db, workspaceId, actorUserId, permission } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  if ([input.state, input.expected].includes('waived') && permission !== 'admin') {
    throw new Error('Only an administrator can waive a condition')
  }
  const result = await db
    .prepare(`UPDATE recruitment_offer_conditions
      SET state=?,updated_by_user_id=?,updated_at=?
      WHERE id=? AND workspace_id=? AND state=? AND EXISTS (
        SELECT 1 FROM recruitment_offers o
        WHERE o.id=recruitment_offer_conditions.offer_id AND ${newestOfferSql})`)
    .bind(
      input.state,
      actorUserId,
      new Date().toISOString(),
      input.conditionId,
      workspaceId,
      input.expected
    )
    .run()
  return result.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}
