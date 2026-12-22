/* oxlint-disable effect/noThrowStatement, effect/noNewError -- TanStack server-function boundary serializes failures as thrown errors; the permission gate runs before D1 access. */
import { checkedOffer } from './offer-record'
import {
  type OfferTemplate,
  type RemoveTemplateInput,
  type SaveTemplateInput,
  type TemplateResult,
  type TemplatesInput
} from './offer-templates'
import { type OfferTerms } from './offer-terms'
import { authorizedWorkspace, clean } from './recruitment.effects'

export async function loadOfferTemplatesHandler(
  input: TemplatesInput
): Promise<Array<OfferTemplate>> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug, 'recruit')
  const { results } = await db
    .prepare(`SELECT id,name,revision,offer AS stored FROM recruitment_offer_templates
      WHERE workspace_id=? ORDER BY name,id LIMIT 100`)
    .bind(workspaceId)
    .all<{ id: string; name: string; revision: number; stored: string }>()
  return results.map(({ stored, ...template }) => {
    const offer: OfferTerms = JSON.parse(stored)
    return Object.assign(template, { offer })
  })
}

export async function saveOfferTemplateHandler(
  input: SaveTemplateInput
): Promise<TemplateResult> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug)
  const name = clean(input.name, 120)
  if (!name) {
    throw new Error('Validation: a template needs a name')
  }
  // A start date belongs to one candidate, not to a template.
  const offer = JSON.stringify(checkedOffer({ ...input.offer, startOn: '' }))
  const now = new Date().toISOString()
  const { current } = input
  const write = current
    ? db
        .prepare(`UPDATE OR IGNORE recruitment_offer_templates
          SET name=?,offer=?,revision=revision+1,updated_at=?
          WHERE workspace_id=? AND id=? AND revision=?`)
        .bind(name, offer, now, workspaceId, current.id, current.revision)
    : db
        .prepare(`INSERT INTO recruitment_offer_templates
          (id,workspace_id,name,offer,created_at,updated_at) VALUES(?,?,?,?,?,?)
          ON CONFLICT(workspace_id,name) DO NOTHING`)
        .bind(crypto.randomUUID(), workspaceId, name, offer, now, now)
  const result = await write.run()
  if (result.meta.changes) {
    return { ok: true }
  }
  const taken = await db
    .prepare(
      'SELECT 1 FROM recruitment_offer_templates WHERE workspace_id=? AND name=? AND id<>?'
    )
    .bind(workspaceId, name, current?.id ?? '')
    .first()
  return { ok: false, reason: taken ? 'name' : 'stale' }
}

/** Offers already written from the template keep their own copy of the terms. */
export async function removeOfferTemplateHandler(
  input: RemoveTemplateInput
): Promise<TemplateResult> {
  const { db, workspaceId } = await authorizedWorkspace(input.workspaceSlug)
  const result = await db
    .prepare(
      'DELETE FROM recruitment_offer_templates WHERE workspace_id=? AND id=? AND revision=?'
    )
    .bind(workspaceId, input.current.id, input.current.revision)
    .run()
  return result.meta.changes ? { ok: true } : { ok: false, reason: 'stale' }
}
