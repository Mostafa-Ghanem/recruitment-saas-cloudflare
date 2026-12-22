import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import { type OnboardingTask, type TaskOwner } from './onboarding'

const scope = { workspaceSlug: Schema.NonEmptyString }
const queue = Schema.Struct({
  ...scope,
  employees: Schema.Boolean,
  page: Schema.Number
})
const conversion = Schema.Struct({
  ...scope,
  applicationId: Schema.NonEmptyString,
  startDate: Schema.NonEmptyString,
  /** The approver's screen language, for the first onboarding tasks. */
  lang: Schema.Literals(['ar', 'en'])
})

export type QueueInput = typeof queue.Type
export type ConversionInput = typeof conversion.Type
export type Hire = {
  id: string
  name: string
  phone: string
  email: string
  title: string
  department: string
  /** An employee's start day; before approval, the day the offer proposed. */
  startDate: string
  /** Offer conditions neither met nor waived. Approval waits for them. */
  openConditions: number
  tasks: Array<OnboardingTask>
}
export type HireQueue = {
  rows: Array<Hire>
  more: boolean
  /** Who may own an onboarding task. */
  owners: Array<TaskOwner>
}

export const fetchHireQueue = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(queue))
  .handler(async ({ data }): Promise<HireQueue> => {
    const { loadHires } = await import('./pending-hires.effects')
    return loadHires(data)
  })

export const approveHire = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(conversion))
  .handler(async ({ data }) => {
    const { convertHire } = await import('./pending-hires.effects')
    return convertHire(data)
  })
