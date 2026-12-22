/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import {
  type Market,
  type MarketInput,
  type MarketResult,
  type MarketSettings,
  type SaveMarketInput
} from './market-settings'
import { authorizedWorkspace } from './recruitment.effects'

export async function loadMarketSettingsHandler(
  input: MarketInput
): Promise<MarketSettings | null> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'entry')
  const row = await db
    .prepare(
      'SELECT home,markets,revision FROM recruitment_market_settings WHERE workspace_id=?'
    )
    .bind(workspaceId)
    .first<{ home: MarketSettings['home']; markets: string; revision: number }>()
  if (!row) {
    return null
  }
  const markets: MarketSettings['markets'] = JSON.parse(row.markets)
  return { home: row.home, markets, revision: row.revision }
}

/** Within the limits an offer's conditions have, so the defaults always save. */
function checkedMarket(market: Market): Market {
  const documents = [
    ...new Set(market.documents.flatMap((label) => label.trim() || []))
  ]
  const workingDays = [...new Set(market.workingDays)].toSorted((a, b) => a - b)
  if (
    !workingDays.length ||
    workingDays.some((day) => !Number.isInteger(day) || day < 0 || day > 6) ||
    documents.length > 15 ||
    documents.some((label) => label.length > 200)
  ) {
    throw new Error('Validation: working days or documents are not valid')
  }
  return { ...market, workingDays, documents }
}

export async function saveMarketSettingsHandler(
  input: SaveMarketInput
): Promise<MarketResult> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug)
  const markets = JSON.stringify({
    EG: checkedMarket(input.markets.EG),
    SA: checkedMarket(input.markets.SA)
  })
  const now = new Date().toISOString()
  const write = input.revision
    ? db
        .prepare(`UPDATE recruitment_market_settings
          SET home=?,markets=?,revision=revision+1,updated_at=?
          WHERE workspace_id=? AND revision=?`)
        .bind(input.home, markets, now, workspaceId, input.revision)
    : db
        .prepare(`INSERT INTO recruitment_market_settings
          (workspace_id,home,markets,updated_at) VALUES(?,?,?,?)
          ON CONFLICT(workspace_id) DO NOTHING`)
        .bind(workspaceId, input.home, markets, now)
  const result = await write.run()
  return result.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}
