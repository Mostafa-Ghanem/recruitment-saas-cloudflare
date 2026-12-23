import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { rejectReasons, type RejectReason } from './recruitment'

/**
 * Talent pool, saved filters, bulk actions and export. Client-safe functions:
 * D1 work only in talent.effects.ts.
 */
export type TalentList = 'applications' | 'pool'
/** An empty stage or job means every one. Stage applies to applications only. */
export type TalentFilter = {
  list: TalentList
  search: string
  stage: string
  jobId: string
}
/** An application, or a pool candidate; `id` is what a bulk action acts on. */
export type TalentRow = {
  id: string
  candidate_id: string
  full_name: string
  email: string
  phone: string
  job_title: string
  stage: string
  in_pool: number
  /** Jobs this pool candidate was marked as invited to, comma separated. */
  invited_to: string | null
}
export type SavedFilter = TalentFilter & { id: string; name: string }
export type TalentData = {
  rows: Array<TalentRow>
  more: boolean
  jobs: Array<{ id: string; title: string; status: string }>
  saved: Array<SavedFilter>
}

/** Targets that need no more than a reason; the others are moved one by one. */
export const bulkStages = [
  'new',
  'screening',
  'shortlisted',
  'rejected',
  'withdrawn'
] as const
export type BulkStage = (typeof bulkStages)[number]

export type BulkAction =
  | { kind: 'move'; stage: BulkStage; reason: RejectReason | null; note: string }
  | { kind: 'invite'; jobId: string }
  | { kind: 'pool' }
  | { kind: 'unpool' }
export type BulkProblem = 'unavailable' | 'conflict' | 'no_contact' | 'closed' | 'error'
/** Why there was nothing to do; not a failure and not worth retrying. */
export type BulkSkip = 'stage' | 'applied' | 'invited' | 'pooled' | 'absent'
/** `expected` is the stage the preview saw, sent back when the move runs. */
export type BulkRecord = { id: string; name: string; expected: string } & (
  | { status: 'ready' | 'done' }
  | { status: 'unchanged'; reason: BulkSkip }
  | { status: 'failed'; reason: BulkProblem }
)

const scope = { workspaceSlug: Schema.NonEmptyString }
const filter = {
  list: Schema.Literals(['applications', 'pool']),
  search: Schema.String,
  stage: Schema.String,
  jobId: Schema.String
}
const action = Schema.Union([
  Schema.Struct({
    kind: Schema.Literal('move'),
    stage: Schema.Literals(bulkStages),
    reason: Schema.NullOr(Schema.Literals(rejectReasons)),
    note: Schema.String
  }),
  Schema.Struct({ kind: Schema.Literal('invite'), jobId: Schema.NonEmptyString }),
  Schema.Struct({ kind: Schema.Literal('pool') }),
  Schema.Struct({ kind: Schema.Literal('unpool') })
])
const listInput = Schema.Struct({ ...scope, ...filter })
const previewInput = Schema.Struct({
  ...scope,
  action,
  ids: Schema.Array(Schema.NonEmptyString)
})
const runInput = Schema.Struct({
  ...scope,
  action,
  items: Schema.Array(
    Schema.Struct({ id: Schema.NonEmptyString, expected: Schema.String })
  )
})
const saveInput = Schema.Struct({ ...scope, ...filter, name: Schema.String })
const removeInput = Schema.Struct({ ...scope, id: Schema.NonEmptyString })
/** No ids exports everyone the filter matches. */
const exportInput = Schema.Struct({
  ...scope,
  ...filter,
  ids: Schema.Array(Schema.NonEmptyString),
  lang: Schema.Literals(['ar', 'en'])
})
export type ListInput = typeof listInput.Type
export type PreviewInput = typeof previewInput.Type
export type RunInput = typeof runInput.Type
export type SaveFilterInput = typeof saveInput.Type
export type RemoveFilterInput = typeof removeInput.Type
export type ExportInput = typeof exportInput.Type

export const loadTalentServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(listInput))
  .handler(async ({ data }): Promise<TalentData> => {
    const handlers = await import('./talent.effects')
    return handlers.load(data)
  })
export const previewBulkServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(previewInput))
  .handler(async ({ data }): Promise<Array<BulkRecord>> => {
    const handlers = await import('./talent.effects')
    return handlers.preview(data)
  })
export const runBulkServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(runInput))
  .handler(async ({ data }): Promise<Array<BulkRecord>> => {
    const handlers = await import('./talent.effects')
    return handlers.run(data)
  })
export const saveTalentFilterServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(saveInput))
  .handler(async ({ data }): Promise<void> => {
    const handlers = await import('./talent.effects')
    return handlers.saveFilter(data)
  })
export const removeTalentFilterServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(removeInput))
  .handler(async ({ data }): Promise<void> => {
    const handlers = await import('./talent.effects')
    return handlers.removeFilter(data)
  })
export const exportTalentServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(exportInput))
  .handler(async ({ data }): Promise<{ csv: string; count: number }> => {
    const handlers = await import('./talent.effects')
    return handlers.exportCsv(data)
  })
