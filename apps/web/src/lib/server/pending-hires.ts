import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

const scope = { workspaceSlug: Schema.NonEmptyString }
const queue = Schema.Struct({
  ...scope,
  employees: Schema.Boolean,
  page: Schema.Number
})
const conversion = Schema.Struct({
  ...scope,
  applicationId: Schema.NonEmptyString,
  startDate: Schema.NonEmptyString
})
const checklist = Schema.Struct({
  ...scope,
  employeeId: Schema.NonEmptyString,
  task: Schema.Literals(['documents', 'access', 'orientation']),
  done: Schema.Boolean
})

export type QueueInput = typeof queue.Type
export type ConversionInput = typeof conversion.Type
export type ChecklistInput = typeof checklist.Type
export type Hire = {
  id: string
  name: string
  phone: string
  email: string
  title: string
  department: string
  startDate: string
  documents: number
  access: number
  orientation: number
}

export const fetchHireQueue = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(queue))
  .handler(async ({ data }) => {
    const { loadHires } = await import('./pending-hires.effects')
    return loadHires(data)
  })

export const approveHire = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(conversion))
  .handler(async ({ data }) => {
    const { convertHire } = await import('./pending-hires.effects')
    return convertHire(data)
  })

export const updateOnboarding = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(checklist))
  .handler(async ({ data }) => {
    const { setOnboardingTask } = await import('./pending-hires.effects')
    return setOnboardingTask(data)
  })
