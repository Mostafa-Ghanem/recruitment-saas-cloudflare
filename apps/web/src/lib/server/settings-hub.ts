import { createServerFn } from '@tanstack/react-start'
import { Schema } from 'effect'

import { type WorkspaceMembersPayload } from './workspace-members'
import { type WorkspaceSettingsPayload } from './workspace-settings'

/**
 * The settings and team hub (Phase 2D.7), in a **client-safe** module: the
 * client-safe half of `settings-hub.effects.ts` (see apps/web/AGENTS.md and
 * `assert-client-boundary.mjs`).
 *
 * One page holds the company settings, the recruitment intake settings, the
 * team roster and the recruitment roles. The payload composes the existing
 * loaders rather than re-implementing them: `settings` is the settings page's
 * own payload for every role, while `team` and `recruitment` are segments
 * read only for a viewer who may update the organization. For anyone else
 * they are `null` and the reads never ran, so the tabs are absent. The server
 * functions that change any of it keep their own guards.
 */

/** A member of the workspace and the recruitment role an admin gave them. */
export type RecruitmentRoleRow = {
  readonly id: string
  readonly name: string
  readonly email: string
  readonly permission: 'recruiter' | 'manager' | 'interviewer' | 'none'
  /** The jobs a manager or interviewer is assigned to, closed ones included. */
  readonly jobs: ReadonlyArray<{ readonly id: string; readonly title: string }>
}

/** Each condition the public application form needs before it opens. */
export type RecruitmentIntakeConditions = {
  /** `RECRUITMENT_PUBLIC_APPLY_ENABLED` is `true` on this deployment. */
  readonly serverEnabled: boolean
  /** Both Turnstile keys are configured on this deployment. */
  readonly turnstileConfigured: boolean
  /** CV uploads have a bucket and a malware scanner configured. */
  readonly cvUploadsConfigured: boolean
  /** An administrator accepted the current processing terms. */
  readonly termsAccepted: boolean
}

export type RecruitmentSettingsSegment = {
  readonly acceptApplications: boolean
  readonly privacyPolicyUrl: string
  readonly conditions: RecruitmentIntakeConditions
  readonly roles: ReadonlyArray<RecruitmentRoleRow>
  /** Draft and published jobs a manager or interviewer can be assigned to. */
  readonly jobs: ReadonlyArray<{
    readonly id: string
    readonly title: string
    readonly status: 'draft' | 'published' | 'closed'
  }>
}

export type SettingsHubPayload = {
  readonly settings: WorkspaceSettingsPayload
  readonly team: WorkspaceMembersPayload | null
  /** `null` also when the deployment has no D1 database (recruitment off). */
  readonly recruitment: RecruitmentSettingsSegment | null
}

const SettingsHubInput = Schema.Struct({
  workspaceSlug: Schema.NonEmptyString
})

export type SettingsHubInput = typeof SettingsHubInput.Type

export const loadSettingsHubServerFn = createServerFn({ method: 'GET' })
  .validator(Schema.decodeUnknownSync(SettingsHubInput))
  .handler(async ({ data }): Promise<SettingsHubPayload> => {
    const { loadSettingsHubHandler } = await import('./settings-hub.effects')
    return loadSettingsHubHandler(data)
  })
