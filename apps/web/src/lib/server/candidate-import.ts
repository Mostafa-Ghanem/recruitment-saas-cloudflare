import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { type RowProblem } from '../candidate-import'

/** Candidate import from a spreadsheet. Client-safe declarations. */
export type ImportJob = { id: string; title: string; status: string }

/** An existing candidate the row matches, or may match. */
export type ImportMatch = {
  id: string
  fullName: string
  email: string
  applied: boolean
}

/**
 * What a row is, or became:
 * `new` a new candidate; `existing` a known candidate new to this job;
 * `applied` already in this job; `review` shares only a phone and needs the
 * user's decision; `added` written by this request.
 */
export type ImportRowResult =
  | { row: number; status: 'invalid'; problem: RowProblem }
  | {
      row: number
      status: 'new' | 'existing' | 'applied' | 'review' | 'added'
      matches: Array<ImportMatch>
    }

const RowInput = Schema.Struct({
  row: Schema.Number,
  fullName: Schema.String,
  email: Schema.String,
  phone: Schema.String,
  /** For a shared phone: `new` person, or the id of the same candidate. */
  decision: Schema.optional(
    Schema.Union([
      Schema.Struct({ kind: Schema.Literal('new') }),
      Schema.Struct({
        kind: Schema.Literal('same'),
        candidateId: Schema.NonEmptyString
      })
    ])
  )
})
const ImportRequest = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString,
  jobId: Schema.NonEmptyString,
  /** False only checks the rows. */
  commit: Schema.Boolean,
  /** At most IMPORT_BATCH; the handler refuses more. */
  rows: Schema.Array(RowInput)
})
// Only the type is exported: an exported schema stays in the browser bundle.
export type ImportInput = typeof ImportRequest.Type
const JobsInput = Schema.Struct({ workspaceSlug: Schema.NonEmptyString })

export const loadImportJobsServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(JobsInput))
  .handler(async ({ data }): Promise<Array<ImportJob>> => {
    const { loadImportJobsHandler } = await import('./candidate-import.effects')
    return loadImportJobsHandler(data)
  })

export const importCandidatesServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(ImportRequest))
  .handler(async ({ data }): Promise<Array<ImportRowResult>> => {
    const { importCandidatesHandler } = await import('./candidate-import.effects')
    return importCandidatesHandler(data)
  })
