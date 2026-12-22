/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server function validation follows recruitment.effects.ts. */
import { type OfferTerms } from './offer-terms'
import { isStoredInstant } from './recruitment-today-window'

/** How an offer version is checked and written, for a stage move and a new version alike. */

const MAX_AMOUNT = 99_999_999_999
const MAX_CONDITIONS = 15

export function isCalendarDay(day: string): boolean {
  return isStoredInstant(`${day}T00:00:00.000Z`)
}

/** The offer as stored, or a refusal. Amounts stay whole minor units throughout. */
export function checkedOffer(input: OfferTerms): OfferTerms {
  const terms = input.terms.trim()
  const conditions = [
    ...new Set(input.conditions.flatMap((label) => label.trim() || []))
  ]
  if (
    [input.basic, input.housing, input.transport, input.other].some(
      (amount) => !Number.isSafeInteger(amount) || amount < 0 || amount > MAX_AMOUNT
    ) ||
    input.basic === 0
  ) {
    throw new Error('Validation: an offer needs a basic salary and exact amounts')
  }
  if (input.startOn && !isCalendarDay(input.startOn)) {
    throw new Error('Validation: the start date is not a date')
  }
  if (
    terms.length > 2000 ||
    conditions.length > MAX_CONDITIONS ||
    conditions.some((label) => label.length > 200)
  ) {
    throw new Error('Validation: the offer terms are too long')
  }
  return { ...input, terms, conditions }
}

/** Expects `o` to be a recruitment_offers row. Earlier versions never count again. */
export const newestOfferSql = `o.version=(SELECT max(x.version) FROM recruitment_offers x
  WHERE x.workspace_id=o.workspace_id AND x.application_id=o.application_id)`

type Save = {
  offerId: string
  workspaceId: string
  applicationId: string
  actorUserId: string
  now: string
  offer: OfferTerms
  changeNote: string
  /**
   * What must still hold for the version to be written: the stage-history row
   * of the move that carries it, or the newest version the writer saw.
   */
  guard: { historyId: string } | { newest: string }
}

/** `version:state` of an application's newest offer, empty when it has none. */
const newestSql = `coalesce((SELECT o.version||':'||o.state FROM recruitment_offers o
  WHERE o.workspace_id=a.workspace_id AND o.application_id=a.id
  ORDER BY o.version DESC LIMIT 1),'')`

/**
 * The first statement holds every condition; the rest run only when it wrote
 * the version. The link of the version before is removed in the same batch.
 */
export function offerStatements(
  db: D1Database,
  save: Save
): Array<D1PreparedStatement> {
  const { offerId, workspaceId, applicationId, actorUserId, now, offer, guard } = save
  const written = 'EXISTS (SELECT 1 FROM recruitment_offers WHERE id=?1)'
  return [
    db
      .prepare(`INSERT INTO recruitment_offers
        (id,workspace_id,application_id,version,currency,basic,housing,transport,other,
         start_on,terms,change_note,created_by_user_id,created_at)
        SELECT ?1,a.workspace_id,a.id,
          1+coalesce((SELECT max(x.version) FROM recruitment_offers x
            WHERE x.workspace_id=a.workspace_id AND x.application_id=a.id),0),
          ?4,?5,?6,?7,?8,?9,?10,?11,?12,?13
        FROM recruitment_applications a
        WHERE a.workspace_id=?2 AND a.id=?3 AND a.stage='offer' AND ${
          'historyId' in guard
            ? 'EXISTS (SELECT 1 FROM recruitment_stage_history WHERE id=?14)'
            : `${newestSql}=?14`
        }`)
      .bind(
        offerId,
        workspaceId,
        applicationId,
        offer.currency,
        offer.basic,
        offer.housing,
        offer.transport,
        offer.other,
        offer.startOn || null,
        offer.terms,
        save.changeNote,
        actorUserId,
        now,
        'historyId' in guard ? guard.historyId : guard.newest
      ),
    db
      .prepare(`INSERT INTO recruitment_offer_conditions
        (id,workspace_id,offer_id,position,label,updated_at)
        SELECT ?1||'-'||key,?2,?1,key,value,?3 FROM json_each(?4) WHERE ${written}`)
      .bind(offerId, workspaceId, now, JSON.stringify(offer.conditions)),
    db
      .prepare(`INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,offer_status,created_at)
        SELECT ?2,o.workspace_id,o.application_id,?3,'offer',
          'الإصدار '||o.version||' / Version '||o.version||' · '||
          printf('%d.%02d',(o.basic+o.housing+o.transport+o.other)/100,
            (o.basic+o.housing+o.transport+o.other)%100)||' '||o.currency||
          CASE WHEN o.change_note='' THEN '' ELSE char(10)||o.change_note END,
          'draft',?4
        FROM recruitment_offers o WHERE o.id=?1`)
      .bind(offerId, crypto.randomUUID(), actorUserId, now),
    db
      .prepare(`DELETE FROM recruitment_offer_links
        WHERE workspace_id=?2 AND application_id=?3 AND ${written}`)
      .bind(offerId, workspaceId, applicationId)
  ]
}

/**
 * Saves the candidate's answer to a version once, with its history entry.
 * `condition` is what else the UPDATE needs; its parameters start at ?5.
 */
export function answerStatements(
  db: D1Database,
  answer: {
    offerId: string
    workspaceId: string
    state: 'accepted' | 'declined'
    now: string
    /** Null when the candidate answered through the link. */
    actorUserId: string | null
    details: string
  },
  condition?: { sql: string; args: Array<string> }
): Array<D1PreparedStatement> {
  return [
    db
      .prepare(`UPDATE recruitment_offers AS o SET state=?1,answered_at=?2
        WHERE o.id=?3 AND o.workspace_id=?4 AND o.state='approved' AND ${newestOfferSql}
        AND EXISTS (SELECT 1 FROM recruitment_applications a
          WHERE a.workspace_id=o.workspace_id AND a.id=o.application_id AND a.stage='offer')
        ${condition ? `AND ${condition.sql}` : ''}`)
      .bind(
        answer.state,
        answer.now,
        answer.offerId,
        answer.workspaceId,
        ...(condition?.args ?? [])
      ),
    db
      .prepare(`INSERT INTO recruitment_hiring_activities
        (id,workspace_id,application_id,actor_user_id,kind,details,offer_status,created_at)
        SELECT ?1,o.workspace_id,o.application_id,coalesce(?2,'candidate:'||a.candidate_id),
          'offer',?3,o.state,?4
        FROM recruitment_offers o
        JOIN recruitment_applications a ON a.workspace_id=o.workspace_id AND a.id=o.application_id
        WHERE o.id=?5 AND o.workspace_id=?6 AND changes()=1`)
      .bind(
        crypto.randomUUID(),
        answer.actorUserId,
        answer.details,
        answer.now,
        answer.offerId,
        answer.workspaceId
      )
  ]
}
