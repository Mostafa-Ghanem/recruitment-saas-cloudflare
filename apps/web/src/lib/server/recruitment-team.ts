import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
const scope = { workspaceSlug: Schema.NonEmptyString }
const workspace = Schema.Struct(scope)
const assignment = Schema.Struct({
  ...scope,
  memberId: Schema.NonEmptyString,
  permission: Schema.Literals(['recruiter', 'manager', 'interviewer', 'none']),
  jobId: Schema.String
})
const review = Schema.Struct({
  ...scope,
  applicationId: Schema.NonEmptyString,
  score: Schema.Number,
  details: Schema.NonEmptyString
})
export type Assignment = typeof assignment.Type
export type Review = typeof review.Type
export const accessForViewer = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(workspace))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-team.effects')
    return handlers.access(data.workspaceSlug)
  })
export const roster = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(workspace))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-team.effects')
    return handlers.team(data.workspaceSlug)
  })
export const assign = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(assignment))
  .handler(async ({ data }) => {
    const handlers = await import('./recruitment-team.effects')
    return handlers.change(data)
  })
const reviewPage = Schema.Struct({
  ...scope,
  page: Schema.Number,
  filter: Schema.optional(Schema.Literals(['today', 'evaluation'])),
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
