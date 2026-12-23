import { PROCESSING_TERMS_VERSION } from '../privacy-versions'
import { env } from 'cloudflare:workers'

import { viewerCan } from '@/lib/permissions'
import { cvScanConfigured } from './cv-scan-config'
import { authorizedWorkspace } from './recruitment.effects'
import { team } from './recruitment-team.effects'
import {
  type RecruitmentRoleRow,
  type RecruitmentSettingsSegment,
  type SettingsHubInput,
  type SettingsHubPayload
} from './settings-hub'
import { loadWorkspaceMembersHandler } from './workspace-members.effects'
import { loadWorkspaceSettingsHandler } from './workspace-settings.effects'

/**
 * Server-only half of `settings-hub.ts`, reached through dynamic `import()`.
 * Every read reuses an existing guarded handler; nothing here widens access.
 */

function rolePermission(value: string): RecruitmentRoleRow['permission'] {
  switch (value) {
    case 'recruiter':
    case 'manager':
    case 'interviewer': {
      return value
    }
    default: {
      return 'none'
    }
  }
}

async function recruitmentSegment(
  workspaceSlug: string
): Promise<RecruitmentSettingsSegment | null> {
  if (!env.DB) {
    return null
  }
  // The same owner/admin gate as saving the intake settings and assigning roles.
  const { db, workspaceId } = await authorizedWorkspace(workspaceSlug)
  const settingsRow = await db
    .prepare(`SELECT accept_applications,privacy_policy_url
      FROM recruitment_application_settings WHERE workspace_id=?`)
    .bind(workspaceId)
    .first<{ accept_applications: number; privacy_policy_url: string }>()
  const terms = await db
    .prepare(
      'SELECT 1 AS ok FROM recruitment_privacy_settings WHERE workspace_id=? AND terms_version=?'
    )
    .bind(workspaceId, PROCESSING_TERMS_VERSION)
    .first()
  const jobRows = await db
    .prepare(`SELECT id,title,status FROM recruitment_jobs
      WHERE workspace_id=? AND status IN ('draft','published')
      ORDER BY title COLLATE NOCASE,id LIMIT 200`)
    .bind(workspaceId)
    .all<{ id: string; title: string; status: 'draft' | 'published' | 'closed' }>()
  const roster = await team(workspaceSlug)
  return {
    acceptApplications: settingsRow?.accept_applications === 1,
    privacyPolicyUrl: settingsRow?.privacy_policy_url ?? '',
    conditions: {
      serverEnabled: env.RECRUITMENT_PUBLIC_APPLY_ENABLED === 'true',
      termsAccepted: terms !== null,
      turnstileConfigured: Boolean(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY),
      cvUploadsConfigured: Boolean(
        env.RECRUITMENT_CV_BUCKET &&
        cvScanConfigured(env.RECRUITMENT_CV_SCAN_URL, env.RECRUITMENT_CV_SCAN_TOKEN)
      )
    },
    roles: roster.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      jobs: row.jobs,
      permission: rolePermission(row.permission)
    })),
    jobs: jobRows.results
  }
}

export async function loadSettingsHubHandler(
  input: SettingsHubInput
): Promise<SettingsHubPayload> {
  const settings = await loadWorkspaceSettingsHandler(input)
  if (!viewerCan(settings.viewer, { organization: ['update'] })) {
    return { settings, team: null, recruitment: null }
  }
  const teamPayload = await loadWorkspaceMembersHandler(input)
  const recruitment = await recruitmentSegment(input.workspaceSlug)
  return { settings, team: teamPayload, recruitment }
}
