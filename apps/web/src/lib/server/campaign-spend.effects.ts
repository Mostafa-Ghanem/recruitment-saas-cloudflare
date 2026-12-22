/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import { isReportPeriod } from '@/lib/report-period'
import {
  type CampaignCost,
  type CampaignCosts,
  type ListSpendInput,
  type RemoveSpendInput,
  type SaveSpendInput,
  type SpendEntry
} from './campaign-spend'
import { calendarDay } from './follow-ups.effects'
import { campaignKeySql, periodBounds, reachSql } from './recruitment-cohort'
import { type ReportFilters } from './recruitment-report'
import { authorizedWorkspace, clean } from './recruitment.effects'

const MAX_ENTRIES = 300
const MAX_AMOUNT_MINOR = 100_000_000_000

/**
 * Cost of every campaign with spend touching the report's days. Each entry
 * counts whole, over its own days: splitting an amount by day would be a guess.
 * The job filter does not apply, because spend names a campaign, not a job.
 */
export async function loadCampaignCostsHandler(
  input: ReportFilters
): Promise<CampaignCosts> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  await periodBounds(input)
  const { source } = input
  const { results } = await db
    .prepare(`SELECT source,campaign,currency,amount_minor AS amountMinor,
      starts_on AS startsOn,ends_on AS endsOn
      FROM recruitment_campaign_spend
      WHERE workspace_id=? AND starts_on<=? AND ends_on>=?
      ${source === null ? '' : `AND ${campaignKeySql('source')}=?`}
      ORDER BY starts_on DESC,id LIMIT ${MAX_ENTRIES + 1}`)
    .bind(workspaceId, input.to, input.from, ...(source === null ? [] : [source]))
    .all<Omit<SpendEntry, 'id' | 'revision'>>()
  if (results.length > MAX_ENTRIES) {
    return { rows: null }
  }
  if (results.length === 0) {
    return { rows: [] }
  }
  // An entry's days are the viewer's calendar days, like the report's own.
  // oxlint-disable-next-line effect/noNewPromise -- pure date arithmetic behind an Effect runner
  const entries = await Promise.all(
    results.map(async (entry) => {
      const [first, last] = await periodBounds({
        from: entry.startsOn,
        to: entry.endsOn,
        timeZone: input.timeZone
      })
      return { entry, first, last }
    })
  )
  // `matched` is distinct, so overlapping entries never count a person twice.
  const costs = await db
    .prepare(`WITH entries AS MATERIALIZED (
        SELECT ${campaignKeySql("json_extract(value,'$.entry.source')")} AS source_key,
          ${campaignKeySql("json_extract(value,'$.entry.campaign')")} AS campaign_key,
          json_extract(value,'$.entry.source') AS source,
          json_extract(value,'$.entry.campaign') AS campaign,
          json_extract(value,'$.entry.currency') AS currency,
          json_extract(value,'$.entry.amountMinor') AS amount,
          json_extract(value,'$.entry.startsOn') AS starts_on,
          json_extract(value,'$.entry.endsOn') AS ends_on,
          json_extract(value,'$.first') AS first,json_extract(value,'$.last') AS last
        FROM json_each(?)),
      submitted AS MATERIALIZED (
        SELECT a.id,a.workspace_id,a.stage,a.created_at,
          ${campaignKeySql('a.utm_source')} AS source_key,
          ${campaignKeySql('a.utm_campaign')} AS campaign_key
        FROM recruitment_applications a
        WHERE a.workspace_id=? AND a.created_at>=(SELECT MIN(first) FROM entries)
          AND a.created_at<=(SELECT MAX(last) FROM entries)),
      matched AS MATERIALIZED (
        SELECT DISTINCT e.source_key,e.campaign_key,e.currency,s.id
        FROM submitted s JOIN entries e
          ON e.source_key=s.source_key AND e.campaign_key=s.campaign_key
          AND s.created_at>=e.first AND s.created_at<=e.last),
      cohort AS MATERIALIZED (
        SELECT id,workspace_id,stage,created_at FROM submitted
        WHERE id IN (SELECT id FROM matched)),
      ${reachSql},
      people AS (
        SELECT m.source_key,m.campaign_key,m.currency,COUNT(*) AS applicants,
          SUM(r.furthest>=1) AS qualified,SUM(r.stage='hired') AS hired,
          SUM(r.recorded=0 AND r.furthest=0) AS unknown
        FROM matched m JOIN reach r ON r.id=m.id
        GROUP BY m.source_key,m.campaign_key,m.currency)
      SELECT MIN(e.source) AS source,MIN(e.campaign) AS campaign,e.currency,
        SUM(e.amount) AS amountMinor,MIN(e.starts_on) AS startsOn,
        MAX(e.ends_on) AS endsOn,COALESCE(p.applicants,0) AS applicants,
        COALESCE(p.qualified,0) AS qualified,COALESCE(p.hired,0) AS hired,
        COALESCE(p.unknown,0) AS unknown
      FROM entries e LEFT JOIN people p ON p.source_key=e.source_key
        AND p.campaign_key=e.campaign_key AND p.currency=e.currency
      GROUP BY e.source_key,e.campaign_key,e.currency
      ORDER BY e.source_key,e.campaign_key,e.currency`)
    .bind(JSON.stringify(entries), workspaceId)
    .all<CampaignCost>()
  return { rows: costs.results }
}

export async function listSpendHandler(input: ListSpendInput) {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const { page } = input
  const offset =
    Number.isSafeInteger(page) && page >= 0 && page < 1_000_000 ? page * 20 : 0
  const { results } = await db
    .prepare(`SELECT id,source,campaign,currency,amount_minor AS amountMinor,
      starts_on AS startsOn,ends_on AS endsOn,revision
      FROM recruitment_campaign_spend WHERE workspace_id=?
      ORDER BY starts_on DESC,id LIMIT 21 OFFSET ?`)
    .bind(workspaceId, offset)
    .all<SpendEntry>()
  return { rows: results.slice(0, 20), more: results.length > 20 }
}

export async function saveSpendHandler(input: SaveSpendInput): Promise<boolean> {
  const { db, workspaceId, actorUserId } = await authorizedWorkspace(
    input.workspaceSlug,
    'recruit'
  )
  const source = clean(input.source, 120)
  const campaign = clean(input.campaign, 120)
  const startsOn = calendarDay(input.startsOn)
  const endsOn = calendarDay(input.endsOn)
  const { amountMinor, currency, entry } = input
  if (
    !source ||
    !Number.isSafeInteger(amountMinor) ||
    amountMinor < 1 ||
    amountMinor > MAX_AMOUNT_MINOR ||
    !isReportPeriod(startsOn, endsOn)
  ) {
    throw new Error('Validation: spend needs a source, an amount and a period')
  }
  const now = new Date().toISOString()
  const values = [source, campaign, currency, amountMinor, startsOn, endsOn]
  const statement = entry
    ? db
        .prepare(`UPDATE recruitment_campaign_spend SET source=?,campaign=?,currency=?,
          amount_minor=?,starts_on=?,ends_on=?,recorded_by_user_id=?,updated_at=?,
          revision=revision+1
          WHERE workspace_id=? AND id=? AND revision=?`)
        .bind(...values, actorUserId, now, workspaceId, entry.id, entry.revision)
    : db
        .prepare(`INSERT INTO recruitment_campaign_spend
          (source,campaign,currency,amount_minor,starts_on,ends_on,
           recorded_by_user_id,updated_at,created_at,id,workspace_id)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(...values, actorUserId, now, now, crypto.randomUUID(), workspaceId)
  const result = await statement.run()
  return result.meta.changes === 1
}

export async function removeSpendHandler(input: RemoveSpendInput): Promise<boolean> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const result = await db
    .prepare(`DELETE FROM recruitment_campaign_spend
      WHERE workspace_id=? AND id=? AND revision=?`)
    .bind(workspaceId, input.id, input.revision)
    .run()
  return result.meta.changes === 1
}
