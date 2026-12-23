import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'
import {
  workflowKeys,
  type WorkflowKey,
  type WorkflowStep
} from '@/lib/workflow-templates'

/** A job's hiring workflow and the version each application keeps. Client-safe. */
export type JobWorkflow = {
  /** 0 while the job has no workflow. */
  version: number
  template: WorkflowKey | null
  steps: Array<WorkflowStep>
  /** Applications of this job that keep an earlier version. */
  onEarlier: number
}

/** The version one application started with and the steps already done. */
export type ApplicationWorkflow = {
  version: number
  template: WorkflowKey
  steps: Array<WorkflowStep>
  done: Array<string>
}

/** `stale` means someone else changed the workflow after the viewer loaded it. */
export type WorkflowResult = { ok: true } | { ok: false; reason: 'stale' }

const Slug = { workspaceSlug: Schema.NonEmptyString }
const JobInput = Schema.Struct({ ...Slug, jobId: Schema.NonEmptyString })
const SetInput = Schema.Struct({
  ...Slug,
  jobId: Schema.NonEmptyString,
  template: Schema.Literals(workflowKeys),
  expectedVersion: Schema.Number
})
const ApplicationInput = Schema.Struct({
  ...Slug,
  applicationId: Schema.NonEmptyString
})
const StepInput = Schema.Struct({
  ...Slug,
  applicationId: Schema.NonEmptyString,
  stepKey: Schema.NonEmptyString,
  done: Schema.Boolean
})
export type SetWorkflowInput = typeof SetInput.Type
export type StepInput = typeof StepInput.Type

export const loadJobWorkflowServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(JobInput))
  .handler(async ({ data }): Promise<JobWorkflow> => {
    const { loadJobWorkflowHandler } = await import('./workflows.effects')
    return loadJobWorkflowHandler(data)
  })

export const setJobWorkflowServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(SetInput))
  .handler(async ({ data }): Promise<WorkflowResult> => {
    const { setJobWorkflowHandler } = await import('./workflows.effects')
    return setJobWorkflowHandler(data)
  })

export const loadApplicationWorkflowServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(ApplicationInput))
  .handler(async ({ data }): Promise<ApplicationWorkflow | null> => {
    const { loadApplicationWorkflowHandler } = await import('./workflows.effects')
    return loadApplicationWorkflowHandler(data)
  })

export const setWorkflowStepServerFn = createServerFn({ method: 'POST' })
  .validator(Schema.decodeUnknownSync(StepInput))
  .handler(async ({ data }): Promise<void> => {
    const { setWorkflowStepHandler } = await import('./workflows.effects')
    return setWorkflowStepHandler(data)
  })
