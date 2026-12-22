import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { OfferTerms } from './offer-terms'

/** Reusable offer terms. Administrators keep them; recruiters start from them. */
export type OfferTemplate = {
  id: string
  name: string
  revision: number
  offer: OfferTerms
}
export type TemplateResult = { ok: true } | { ok: false; reason: 'stale' | 'name' }

const scope = { workspaceSlug: Schema.NonEmptyString }
const Current = Schema.Struct({ id: Schema.NonEmptyString, revision: Schema.Number })
const ListInput = Schema.Struct(scope)
const SaveInput = Schema.Struct({
  ...scope,
  current: Schema.NullOr(Current),
  name: Schema.String,
  offer: OfferTerms
})
const RemoveInput = Schema.Struct({ ...scope, current: Current })
export type TemplatesInput = typeof ListInput.Type
export type SaveTemplateInput = typeof SaveInput.Type
export type RemoveTemplateInput = typeof RemoveInput.Type

export const loadOfferTemplatesServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ListInput))
  .handler(async ({ data }): Promise<Array<OfferTemplate>> => {
    const { loadOfferTemplatesHandler } = await import('./offer-templates.effects')
    return loadOfferTemplatesHandler(data)
  })

export const saveOfferTemplateServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SaveInput))
  .handler(async ({ data }): Promise<TemplateResult> => {
    const { saveOfferTemplateHandler } = await import('./offer-templates.effects')
    return saveOfferTemplateHandler(data)
  })

export const removeOfferTemplateServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(RemoveInput))
  .handler(async ({ data }): Promise<TemplateResult> => {
    const { removeOfferTemplateHandler } = await import('./offer-templates.effects')
    return removeOfferTemplateHandler(data)
  })
