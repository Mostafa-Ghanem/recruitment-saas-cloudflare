import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { OfferTerms } from './offer-terms'

/** Job offers, their versions and the conditions before joining. Client-safe. */

export type Currency = OfferTerms['currency']
export const currencies: ReadonlyArray<Currency> = ['EGP', 'SAR']
export const amountKeys = ['basic', 'housing', 'transport', 'other'] as const

export type OfferState = 'pending' | 'approved' | 'returned' | 'accepted' | 'declined'
export type ConditionState = 'open' | 'met' | 'waived'
export type OfferCondition = { id: string; label: string; state: ConditionState }

export type Offer = Omit<OfferTerms, 'conditions' | 'startOn'> & {
  id: string
  version: number
  startOn: string | null
  state: OfferState
  /** Why this version differs from the one before. Internal. */
  changeNote: string
  /** What the administrator wrote with the decision. Internal. */
  decisionNote: string
  createdBy: string | null
  createdAt: string
  decidedBy: string | null
  conditions: Array<OfferCondition>
}
export type ApplicationOffers = {
  canApprove: boolean
  stage: string
  /** Newest first. Only the first one counts; the others are kept as they were. */
  offers: Array<Offer>
  /** When the newest version's link stops working, if one is out. */
  linkExpiresAt: string | null
}
export type PendingOffer = Offer & {
  applicationId: string
  name: string
  jobTitle: string
}
export type OfferResult = { ok: true } | { ok: false; reason: 'stale' }

const scope = { workspaceSlug: Schema.NonEmptyString }
const WorkspaceInput = Schema.Struct(scope)
const ApplicationInput = Schema.Struct({
  ...scope,
  applicationId: Schema.NonEmptyString
})
const SaveOfferInput = Schema.Struct({
  ...scope,
  applicationId: Schema.NonEmptyString,
  /** The newest version the writer saw; an answer or version since then wins. */
  expected: Schema.NullOr(
    Schema.Struct({ version: Schema.Number, state: Schema.String })
  ),
  offer: OfferTerms,
  changeNote: Schema.String
})
const DecideOfferInput = Schema.Struct({
  ...scope,
  offerId: Schema.NonEmptyString,
  decision: Schema.Literals(['approved', 'returned']),
  note: Schema.String
})
const AnswerOfferInput = Schema.Struct({
  ...scope,
  offerId: Schema.NonEmptyString,
  answer: Schema.Literals(['accepted', 'declined']),
  note: Schema.String
})
const ConditionInput = Schema.Struct({
  ...scope,
  conditionId: Schema.NonEmptyString,
  expected: Schema.Literals(['open', 'met', 'waived']),
  state: Schema.Literals(['open', 'met', 'waived'])
})
export type OffersInput = typeof ApplicationInput.Type
export type SaveOfferInput = typeof SaveOfferInput.Type
export type DecideOfferInput = typeof DecideOfferInput.Type
export type AnswerOfferInput = typeof AnswerOfferInput.Type
export type ConditionInput = typeof ConditionInput.Type

export const loadOffersServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ApplicationInput))
  .handler(async ({ data }): Promise<ApplicationOffers> => {
    const { loadOffersHandler } = await import('./offers.effects')
    return loadOffersHandler(data)
  })

/** Offers waiting for an administrator, across the company. */
export const loadPendingOffersServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(WorkspaceInput))
  .handler(async ({ data }): Promise<Array<PendingOffer>> => {
    const { loadPendingOffersHandler } = await import('./offers.effects')
    return loadPendingOffersHandler(data)
  })

export const saveOfferServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SaveOfferInput))
  .handler(async ({ data }): Promise<OfferResult> => {
    const { saveOfferHandler } = await import('./offers.effects')
    return saveOfferHandler(data)
  })

export const decideOfferServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(DecideOfferInput))
  .handler(async ({ data }): Promise<OfferResult> => {
    const { decideOfferHandler } = await import('./offers.effects')
    return decideOfferHandler(data)
  })

/** Records an answer the candidate gave outside the link. */
export const answerOfferServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(AnswerOfferInput))
  .handler(async ({ data }): Promise<OfferResult> => {
    const { answerOfferHandler } = await import('./offers.effects')
    return answerOfferHandler(data)
  })

export const setConditionServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(ConditionInput))
  .handler(async ({ data }): Promise<OfferResult> => {
    const { setConditionHandler } = await import('./offers.effects')
    return setConditionHandler(data)
  })
