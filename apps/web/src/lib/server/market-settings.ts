import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/**
 * A company's defaults for hiring in Egypt and in Saudi Arabia. Client-safe.
 * They only fill new forms; what a record stored stays as it was entered.
 */

export const countries = ['EG', 'SA'] as const
export const contractTypes = ['indefinite', 'fixed_term'] as const
export const marketZones = ['Africa/Cairo', 'Asia/Riyadh'] as const

export type Country = (typeof countries)[number]

const Market = Schema.Struct({
  currency: Schema.Literals(['EGP', 'SAR']),
  timeZone: Schema.Literals(marketZones),
  contractType: Schema.Literals(contractTypes),
  /** 0 is Sunday. */
  workingDays: Schema.Array(Schema.Number),
  /** Default labels for the conditions before joining. */
  documents: Schema.Array(Schema.String)
})
export type Market = typeof Market.Type

const scope = { workspaceSlug: Schema.NonEmptyString }
const WorkspaceInput = Schema.Struct(scope)
const SaveInput = Schema.Struct({
  ...scope,
  home: Schema.Literals(countries),
  markets: Schema.Struct({ EG: Market, SA: Market }),
  /** The revision the writer saw; 0 before the first save. */
  revision: Schema.Number
})
export type MarketInput = typeof WorkspaceInput.Type
export type SaveMarketInput = typeof SaveInput.Type
export type MarketSettings = Pick<SaveMarketInput, 'home' | 'markets' | 'revision'>
export type MarketResult = { ok: true } | { ok: false; reason: 'stale' }

/** Null until an administrator saves them: forms then keep their own defaults. */
export const loadMarketSettingsServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(WorkspaceInput))
  .handler(async ({ data }): Promise<MarketSettings | null> => {
    const { loadMarketSettingsHandler } = await import('./market-settings.effects')
    return loadMarketSettingsHandler(data)
  })

export const saveMarketSettingsServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SaveInput))
  .handler(async ({ data }): Promise<MarketResult> => {
    const { saveMarketSettingsHandler } = await import('./market-settings.effects')
    return saveMarketSettingsHandler(data)
  })
