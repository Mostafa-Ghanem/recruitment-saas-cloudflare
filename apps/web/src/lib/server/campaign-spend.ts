import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { ReportFilters } from './recruitment-report'

/** Hand-entered campaign spend and what it cost per applicant. Client-safe. */
export const spendCurrencies = ['EGP', 'SAR'] as const
export type SpendCurrency = (typeof spendCurrencies)[number]

export type SpendEntry = {
  id: string
  source: string
  campaign: string
  currency: SpendCurrency
  amountMinor: number
  startsOn: string
  endsOn: string
  revision: number
}

/** One campaign in one currency; amounts in two currencies are never added. */
export type CampaignCost = {
  source: string
  campaign: string
  currency: SpendCurrency
  amountMinor: number
  startsOn: string
  endsOn: string
  /** Distinct applications submitted on any day an entry covers. */
  applicants: number
  /** Reached Screening or a later stage at any time. */
  qualified: number
  hired: number
  /** Applicants whose stage history is missing, so qualification is unknown. */
  unknown: number
}

/** `null` rows: more entries touch the period than one report may read. */
export type CampaignCosts = { rows: Array<CampaignCost> | null }

const Workspace = { workspaceSlug: Schema.NonEmptyString }
const ListInput = Schema.Struct({ ...Workspace, page: Schema.Number })
const SaveInput = Schema.Struct({
  ...Workspace,
  /** The entry being corrected and the revision seen, or null for a new one. */
  entry: Schema.NullOr(
    Schema.Struct({ id: Schema.NonEmptyString, revision: Schema.Number })
  ),
  source: Schema.String,
  campaign: Schema.String,
  currency: Schema.Literals(spendCurrencies),
  amountMinor: Schema.Number,
  startsOn: Schema.String,
  endsOn: Schema.String
})
const RemoveInput = Schema.Struct({
  ...Workspace,
  id: Schema.NonEmptyString,
  revision: Schema.Number
})
export type ListSpendInput = typeof ListInput.Type
export type SaveSpendInput = typeof SaveInput.Type
export type RemoveSpendInput = typeof RemoveInput.Type

export const loadCampaignCostsServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ReportFilters))
  .handler(async ({ data }): Promise<CampaignCosts> => {
    const { loadCampaignCostsHandler } = await import('./campaign-spend.effects')
    return loadCampaignCostsHandler(data)
  })

export const listSpendServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ListInput))
  .handler(async ({ data }): Promise<{ rows: Array<SpendEntry>; more: boolean }> => {
    const { listSpendHandler } = await import('./campaign-spend.effects')
    return listSpendHandler(data)
  })

/** Resolves false when the entry changed or was deleted meanwhile. */
export const saveSpendServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SaveInput))
  .handler(async ({ data }): Promise<boolean> => {
    const { saveSpendHandler } = await import('./campaign-spend.effects')
    return saveSpendHandler(data)
  })

export const removeSpendServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(RemoveInput))
  .handler(async ({ data }): Promise<boolean> => {
    const { removeSpendHandler } = await import('./campaign-spend.effects')
    return removeSpendHandler(data)
  })
