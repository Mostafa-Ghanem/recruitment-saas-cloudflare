import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { evaluationInput } from './evaluation-input'

/** What a job is evaluated on, and test results. Client-safe declarations. */

const Evaluation = Schema.Struct(evaluationInput)
export type Evaluation = typeof Evaluation.Type
export type CriterionScore = Evaluation['criteria'][number]

export type JobCriteria = { labels: Array<string>; revision: number }
export type TestResult = {
  id: string
  name: string
  score: number
  maxScore: number
  createdAt: string
}
export type SaveResult = { ok: true } | { ok: false; reason: 'stale' }

const scope = { workspaceSlug: Schema.NonEmptyString }
const CriteriaInput = Schema.Struct({
  ...scope,
  about: Schema.Union([
    Schema.Struct({ jobId: Schema.NonEmptyString }),
    Schema.Struct({ applicationId: Schema.NonEmptyString })
  ])
})
const SaveCriteriaInput = Schema.Struct({
  ...scope,
  jobId: Schema.NonEmptyString,
  labels: Schema.Array(Schema.String),
  /** The revision the viewer saw; 0 when the job had none. */
  revision: Schema.Number
})
const ApplicationInput = Schema.Struct({
  ...scope,
  applicationId: Schema.NonEmptyString
})
const AddTestInput = Schema.Struct({
  ...scope,
  applicationId: Schema.NonEmptyString,
  name: Schema.String,
  score: Schema.Number,
  maxScore: Schema.Number
})
const RemoveTestInput = Schema.Struct({ ...scope, testId: Schema.NonEmptyString })
export type CriteriaInput = typeof CriteriaInput.Type
export type SaveCriteriaInput = typeof SaveCriteriaInput.Type
export type TestsInput = typeof ApplicationInput.Type
export type AddTestInput = typeof AddTestInput.Type
export type RemoveTestInput = typeof RemoveTestInput.Type

export const loadCriteriaServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(CriteriaInput))
  .handler(async ({ data }): Promise<JobCriteria> => {
    const { loadCriteriaHandler } = await import('./evaluations.effects')
    return loadCriteriaHandler(data)
  })

export const saveCriteriaServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SaveCriteriaInput))
  .handler(async ({ data }): Promise<SaveResult> => {
    const { saveCriteriaHandler } = await import('./evaluations.effects')
    return saveCriteriaHandler(data)
  })

export const loadTestsServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ApplicationInput))
  .handler(async ({ data }): Promise<Array<TestResult>> => {
    const { loadTestsHandler } = await import('./evaluations.effects')
    return loadTestsHandler(data)
  })

export const addTestServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(AddTestInput))
  .handler(async ({ data }): Promise<void> => {
    const { addTestHandler } = await import('./evaluations.effects')
    return addTestHandler(data)
  })

export const removeTestServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(RemoveTestInput))
  .handler(async ({ data }): Promise<void> => {
    const { removeTestHandler } = await import('./evaluations.effects')
    return removeTestHandler(data)
  })
