import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { evaluationInput } from './evaluation-input'
const scope = { workspaceSlug: Schema.NonEmptyString }
const workspace = Schema.Struct(scope)
const access = {
  permission: Schema.Literals(['recruiter', 'manager', 'interviewer', 'none']),
  /** Every job of a manager or interviewer; empty for the other roles. */
  jobIds: Schema.Array(Schema.NonEmptyString)
}
const assignment = Schema.Struct({
  ...scope,
  memberId: Schema.NonEmptyString,
  ...access,
  /** The access the administrator saw. A newer change by someone else wins. */
  expected: Schema.Struct(access)
})
const review = Schema.Struct({
  ...scope,
  applicationId: Schema.NonEmptyString,
  ...evaluationInput
})
export type Assignment = typeof assignment.Type
export type AssignmentResult = { ok: true } | { ok: false; reason: 'stale' }
export type Review = typeof review.Type
export const accessForViewer = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(workspace))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-team.effects')
    return handlers.access(data.workspaceSlug)
  })
export const assign = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(assignment))
  .handler(async ({ data }): Promise<AssignmentResult> => {
    const handlers = await import('./recruitment-team.effects')
    return handlers.change(data)
  })
const reviewPage = Schema.Struct({
  ...scope,
  page: Schema.Number,
  filter: Schema.optional(Schema.Literals(['today', 'evaluation', 'overdue', 'due'])),
  timeZone: Schema.optional(Schema.String)
})
export const reviews = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(reviewPage))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-team.effects')
    return handlers.list(data.workspaceSlug, data.page, {
      filter: data.filter,
      timeZone: data.timeZone
    })
  })
export const evaluateCandidate = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(review))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-team.effects')
    return handlers.evaluate(data)
  })
