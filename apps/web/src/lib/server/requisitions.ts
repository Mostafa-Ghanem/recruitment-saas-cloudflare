import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/** Hiring requisitions and job templates. Client-safe declarations. */
export type Requisition = {
  id: string
  title: string
  department: string
  branch: string
  employment_type: string
  headcount: number
  budget: number | null
  currency: 'EGP' | 'SAR'
  owner_member_id: string | null
  owner_name: string | null
  needs_approval: number
  status: 'pending' | 'approved' | 'returned'
  review_note: string
  revision: number
  job_id: string | null
}

export type JobTemplate = {
  id: string
  name: string
  title: string
  department: string
  location: string
  employment_type: string
  description: string
}

export type RequisitionBoard = {
  rows: Array<Requisition>
  more: boolean
  canDecide: boolean
  members: Array<{ id: string; name: string }>
  templates: Array<JobTemplate>
}

/** `stale` means someone else changed the request after the viewer loaded it. */
export type RequisitionResult =
  | { ok: true }
  | { ok: false; reason: 'stale' | 'duplicate-name' }

const Slug = { workspaceSlug: Schema.NonEmptyString }

const ListInput = Schema.Struct({ ...Slug, page: Schema.Number })
export const RequisitionFields = Schema.Struct({
  ...Slug,
  requisitionId: Schema.optional(Schema.NonEmptyString),
  revision: Schema.optional(Schema.Number),
  title: Schema.String,
  department: Schema.String,
  branch: Schema.String,
  employmentType: Schema.String,
  headcount: Schema.Number,
  budget: Schema.NullOr(Schema.Number),
  currency: Schema.String,
  ownerMemberId: Schema.NullOr(Schema.String),
  needsApproval: Schema.Boolean
})
const DecideInput = Schema.Struct({
  ...Slug,
  requisitionId: Schema.NonEmptyString,
  revision: Schema.Number,
  decision: Schema.Literals(['approved', 'returned']),
  note: Schema.String
})
const CreateJobInput = Schema.Struct({
  ...Slug,
  requisitionId: Schema.NonEmptyString,
  templateId: Schema.optional(Schema.NonEmptyString)
})
const SaveTemplateInput = Schema.Struct({
  ...Slug,
  jobId: Schema.NonEmptyString,
  name: Schema.String
})
const DeleteTemplateInput = Schema.Struct({
  ...Slug,
  templateId: Schema.NonEmptyString
})

export const loadRequisitionsServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ListInput))
  .handler(async ({ data }): Promise<RequisitionBoard> => {
    const { loadRequisitionsHandler } = await import('./requisitions.effects')
    return loadRequisitionsHandler(data)
  })

export const saveRequisitionServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(RequisitionFields))
  .handler(async ({ data }): Promise<RequisitionResult> => {
    const { saveRequisitionHandler } = await import('./requisitions.effects')
    return saveRequisitionHandler(data)
  })

export const decideRequisitionServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(DecideInput))
  .handler(async ({ data }): Promise<RequisitionResult> => {
    const { decideRequisitionHandler } = await import('./requisitions.effects')
    return decideRequisitionHandler(data)
  })

export const createJobFromRequisitionServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(CreateJobInput))
  .handler(async ({ data }): Promise<{ id: string }> => {
    const { createJobFromRequisitionHandler } = await import('./requisitions.effects')
    return createJobFromRequisitionHandler(data)
  })

export const saveJobTemplateServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SaveTemplateInput))
  .handler(async ({ data }): Promise<RequisitionResult> => {
    const { saveJobTemplateHandler } = await import('./requisitions.effects')
    return saveJobTemplateHandler(data)
  })

export const deleteJobTemplateServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(DeleteTemplateInput))
  .handler(async ({ data }): Promise<void> => {
    const { deleteJobTemplateHandler } = await import('./requisitions.effects')
    return deleteJobTemplateHandler(data)
  })
