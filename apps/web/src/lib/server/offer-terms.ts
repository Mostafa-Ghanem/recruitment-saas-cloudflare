import { Schema } from 'effect'

// Imported only by server-function files; see interview-plan.ts.

/** What the offer form holds. Amounts are whole piastres or halalas a month. */
export const OfferTerms = Schema.Struct({
  currency: Schema.Literals(['EGP', 'SAR']),
  basic: Schema.Number,
  housing: Schema.Number,
  transport: Schema.Number,
  other: Schema.Number,
  /** The proposed start day, or empty. */
  startOn: Schema.String,
  terms: Schema.String,
  conditions: Schema.Array(Schema.String)
})
export type OfferTerms = typeof OfferTerms.Type
