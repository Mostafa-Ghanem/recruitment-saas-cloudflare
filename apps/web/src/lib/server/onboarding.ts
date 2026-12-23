import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

/** A new employee's onboarding tasks, for administrators. Client-safe. */
export type OnboardingTask = {
  id: string
  title: string
  /** Null after the owner left the company. */
  ownerId: string | null
  ownerName: string | null
  dueOn: string
  done: boolean
  revision: number
}
export type TaskOwner = { id: string; name: string }
export type TaskResult = { ok: true } | { ok: false; reason: 'stale' }

const scope = { workspaceSlug: Schema.NonEmptyString }
const Current = Schema.Struct({ id: Schema.NonEmptyString, revision: Schema.Number })
const SaveInput = Schema.Struct({
  ...scope,
  employeeId: Schema.NonEmptyString,
  current: Schema.NullOr(Current),
  title: Schema.String,
  ownerId: Schema.NonEmptyString,
  dueOn: Schema.String
})
const DoneInput = Schema.Struct({ ...scope, current: Current, done: Schema.Boolean })
const RemoveInput = Schema.Struct({ ...scope, current: Current })
export type SaveTaskInput = typeof SaveInput.Type
export type TaskDoneInput = typeof DoneInput.Type
export type RemoveTaskInput = typeof RemoveInput.Type

export const saveTaskServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SaveInput))
  .handler(async ({ data }): Promise<TaskResult> => {
    const { saveTaskHandler } = await import('./onboarding.effects')
    return saveTaskHandler(data)
  })

export const setTaskDoneServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(DoneInput))
  .handler(async ({ data }): Promise<TaskResult> => {
    const { setTaskDoneHandler } = await import('./onboarding.effects')
    return setTaskDoneHandler(data)
  })

export const removeTaskServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(RemoveInput))
  .handler(async ({ data }): Promise<TaskResult> => {
    const { removeTaskHandler } = await import('./onboarding.effects')
    return removeTaskHandler(data)
  })
