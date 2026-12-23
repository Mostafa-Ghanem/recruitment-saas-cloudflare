import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/** The task owed on one application. Client-safe declarations. */

/** `done` closes a task that was not a contact attempt. */
export type FollowUpOutcome = 'done' | 'reached' | 'no_answer' | 'wrong_number'

export type OpenFollowUp = {
  id: string
  nextAction: string
  dueOn: string
  ownerMemberId: string | null
  ownerName: string | null
  revision: number
}

export type FollowUpBoard = {
  /** The viewer's calendar day; an earlier due day is overdue. */
  today: string
  /** Recruiters and administrators plan tasks; an assignee only closes theirs. */
  canPlan: boolean
  open: OpenFollowUp | null
  closed: Array<{
    id: string
    nextAction: string
    outcome: FollowUpOutcome
    ownerName: string | null
    completedAt: string
  }>
  owners: Array<{ id: string; name: string }>
}

/** `stale` means someone else changed the task after the viewer loaded it. */
export type FollowUpResult = { ok: true } | { ok: false; reason: 'stale' }

const Application = {
  workspaceSlug: Schema.NonEmptyString,
  applicationId: Schema.NonEmptyString
}
const LoadInput = Schema.Struct({ ...Application, timeZone: Schema.NonEmptyString })
const SaveInput = Schema.Struct({
  ...Application,
  /** The task the viewer edited, or null to open one. */
  current: Schema.NullOr(
    Schema.Struct({ id: Schema.NonEmptyString, revision: Schema.Number })
  ),
  nextAction: Schema.String,
  dueOn: Schema.String,
  ownerMemberId: Schema.NullOr(Schema.NonEmptyString)
})
const CompleteInput = Schema.Struct({
  ...Application,
  followUpId: Schema.NonEmptyString,
  revision: Schema.Number,
  outcome: Schema.Literals(['done', 'reached', 'no_answer', 'wrong_number'])
})
export type LoadFollowUpInput = typeof LoadInput.Type
export type SaveFollowUpInput = typeof SaveInput.Type
export type CompleteFollowUpInput = typeof CompleteInput.Type

export const loadFollowUpServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(LoadInput))
  .handler(async ({ data }): Promise<FollowUpBoard> => {
    const { loadFollowUpHandler } = await import('./follow-ups.effects')
    return loadFollowUpHandler(data)
  })

export const saveFollowUpServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SaveInput))
  .handler(async ({ data }): Promise<FollowUpResult> => {
    const { saveFollowUpHandler } = await import('./follow-ups.effects')
    return saveFollowUpHandler(data)
  })

export const completeFollowUpServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(CompleteInput))
  .handler(async ({ data }): Promise<FollowUpResult> => {
    const { completeFollowUpHandler } = await import('./follow-ups.effects')
    return completeFollowUpHandler(data)
  })
