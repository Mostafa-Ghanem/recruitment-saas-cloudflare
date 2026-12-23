import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { type OfferTerms } from './offer-terms'

const scope = { workspaceSlug: Schema.NonEmptyString }
const Issue = Schema.Struct({ ...scope, offerId: Schema.NonEmptyString })
const token = { ...scope, token: Schema.NonEmptyString }
const Read = Schema.Struct(token)
const Decide = Schema.Struct({
  ...token,
  decision: Schema.Literals(['accepted', 'declined'])
})
export type IssueInput = typeof Issue.Type
export type ReadInput = typeof Read.Type
export type DecideInput = typeof Decide.Type
/** What the candidate reads: the terms, never the internal notes or versions. */
export type OfferPreview = Omit<OfferTerms, 'startOn' | 'conditions'> & {
  company: string
  job: string
  startOn: string | null
  conditions: Array<string>
  expiresAt: string
}

export const issueOfferLink = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(Issue))
  .handler(async ({ data }) => {
    const { issueOffer } = await import('./offer-links.effects')
    return issueOffer(data)
  })
export const previewOfferLink = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(Read))
  .handler(async ({ data }) => {
    const { lookupOffer } = await import('./offer-links.effects')
    return lookupOffer(data)
  })
export const decideOfferLink = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(Decide))
  .handler(async ({ data }) => {
    const { respondOffer } = await import('./offer-links.effects')
    return respondOffer(data)
  })
