import { SectionTabs } from '@/components/page/section-tabs'
import { PageHeader } from '@/components/page/page-header'
import { Panel } from '@/components/page/panel'
import { WorkspaceCrumb } from '@/components/page/workspace-crumb'
import { SsoPanel } from '@/components/sso-panel'
import { WorkspaceShell } from '@/components/workspace-shell'
import {
  WorkspaceGeneralSettings,
  type DeleteWorkspace,
  type RenameWorkspace
} from '@/components/workspace-general-settings'
import {
  WorkspaceExportPanel,
  type RequestWorkspaceExport
} from '@/components/workspace-export-panel'
import { DataRequests } from '@/components/recruitment/data-requests'
import { PrivacySettings } from '@/components/recruitment/privacy-settings'
import { MarketSettings } from '@/components/recruitment/market-settings'
import { OfferTemplates } from '@/components/recruitment/offer-templates'
import { SettingsRecruitment } from '@/components/settings/settings-recruitment'
import { SettingsRoles } from '@/components/settings/settings-roles'
import { SettingsTeam } from '@/components/settings/settings-team'
import { WorkspaceLink } from '@/components/workspace-link'
import { viewerCan } from '@/lib/permissions'
import { type WorkspaceNavTarget } from '@/lib/workspace-nav'
import { type RecruitmentSettingsSegment } from '@/lib/server/settings-hub'
import { type WorkspaceMembersPayload } from '@/lib/server/workspace-members'
import { type WorkspaceSettingsPayload } from '@/lib/server/workspace-settings'
import { m } from '@b2b-saas-starter/i18n/messages'
import { getLocale } from '@b2b-saas-starter/i18n/runtime'

/**
 * The workspace settings page. Lives beside the route file (not in it) so the
 * route module stays a thin shell the router's code splitting can reduce to
 * `createFileRoute` + lazy segments — an exported page in a route file pins
 * its whole import graph into the route tree every page preloads.
 *
 * Takes its params and payload as props so a test renders it without a route
 * tree and no mocked router.
 *
 * Phase 2D.7 makes it the one settings and team hub: company, recruitment
 * intake, team and recruitment roles, each a tab addressed by `?tab=` so deep
 * links, Back and reload keep the view. `team` and `recruitment` arrive only
 * for a viewer who may update the organization; for anyone else the tabs are
 * absent, and every action is still checked by its own server function.
 */
function companyLink(to: WorkspaceNavTarget, label: string, allowed: boolean) {
  return { to, label, allowed }
}

export function WorkspaceSettingsPage({
  workspaceSlug,
  data,
  systemRole,
  ports,
  team = null,
  recruitment = null,
  actorUserId = ''
}: {
  readonly workspaceSlug: string
  readonly data: WorkspaceSettingsPayload
  /** The members payload, for owners and admins; `null` hides the Team tab. */
  readonly team?: WorkspaceMembersPayload | null
  /** Recruitment intake and roles; `null` without access or without D1. */
  readonly recruitment?: RecruitmentSettingsSegment | null
  /** The signed-in user's id, for the roster's own-row verb. */
  readonly actorUserId?: string
  /** The signed-in user's Better Auth system role, for the shell's admin link. */
  readonly systemRole?: string | null
  /**
   * The server calls this page's children make, forwarded so a test supplies
   * them instead of replacing the ports they live in. Omitted everywhere but
   * a test, where each child falls back to its production default.
   */
  readonly ports?: {
    readonly renameWorkspace?: RenameWorkspace
    readonly deleteWorkspace?: DeleteWorkspace
    readonly requestExport?: RequestWorkspaceExport
  }
}) {
  const { viewer, workspaceName, unreadCount, ssoConnections, exports } = data
  // Rename and delete are gated per action, not per page: an admin may rename
  // but never delete, a member sees neither. The server functions enforce the
  // same statements.
  const canRename = viewerCan(viewer, { organization: ['update'] })
  const canDelete = viewerCan(viewer, { organization: ['delete'] })
  const ar = getLocale() === 'ar'
  // Company administration that keeps its own page, linked from the company
  // tab so the hub is the one place to start from. Each link follows the
  // same permission as its sidebar row.
  const companyLinks = [
    companyLink(
      '/workspaces/$workspaceSlug/billing',
      m.nav_billing(),
      viewerCan(viewer, { organization: ['update'] })
    ),
    companyLink(
      '/workspaces/$workspaceSlug/audit',
      m.nav_audit_trail(),
      viewerCan(viewer, { auditLog: ['read'] })
    ),
    companyLink(
      '/workspaces/$workspaceSlug/api-tokens',
      m.nav_api_tokens(),
      viewerCan(viewer, { apiToken: ['list'] })
    ),
    companyLink(
      '/workspaces/$workspaceSlug/webhooks',
      m.nav_webhook_endpoints(),
      viewerCan(viewer, { webhook: ['list'] })
    )
  ]
  const adminLinks = companyLinks.filter((entry) => entry.allowed)
  const companyAr = ar ? 'الشركة' : 'Company'
  const generalLabel = team === null ? m.nav_general() : companyAr

  return (
    <WorkspaceShell
      workspaceSlug={workspaceSlug}
      systemRole={systemRole}
      unreadCount={unreadCount}
      viewer={viewer}
      layout={team === null ? undefined : 'wide'}
    >
      <PageHeader
        breadcrumb={<WorkspaceCrumb workspaceSlug={workspaceSlug} />}
        title={m.workspace_settings()}
        description={m.workspace_settings_description()}
      />
      <SectionTabs
        defaultValue={recruitment === null ? 'general' : 'recruitment'}
        sections={[
          ...(recruitment === null
            ? []
            : [
                {
                  value: 'recruitment',
                  label: ar ? 'التوظيف' : 'Recruitment',
                  content: (
                    <div className="grid min-w-0 gap-6">
                      <SettingsRecruitment
                        workspaceSlug={workspaceSlug}
                        segment={recruitment}
                        ar={ar}
                      />
                      <OfferTemplates workspaceSlug={workspaceSlug} ar={ar} />
                      <MarketSettings workspaceSlug={workspaceSlug} ar={ar} />
                      <PrivacySettings
                        workspaceSlug={workspaceSlug}
                        actorId={actorUserId}
                        ar={ar}
                      />
                      <DataRequests
                        workspaceSlug={workspaceSlug}
                        actorId={actorUserId}
                        ar={ar}
                      />
                    </div>
                  )
                }
              ]),
          ...(team === null
            ? []
            : [
                {
                  value: 'team',
                  label: ar ? 'الفريق' : 'Team',
                  content: (
                    <SettingsTeam
                      workspaceSlug={workspaceSlug}
                      team={team}
                      actorUserId={actorUserId}
                      ar={ar}
                      showRolesLink={recruitment !== null}
                    />
                  )
                }
              ]),
          ...(recruitment === null
            ? []
            : [
                {
                  value: 'roles',
                  label: ar ? 'أدوار التوظيف' : 'Recruitment roles',
                  content: (
                    <SettingsRoles
                      workspaceSlug={workspaceSlug}
                      segment={recruitment}
                      ar={ar}
                    />
                  )
                }
              ]),
          {
            value: 'general',
            label: generalLabel,
            content: (
              <div className="grid min-w-0 gap-6">
                <Panel>
                  {canRename || canDelete ? (
                    <WorkspaceGeneralSettings
                      workspaceSlug={workspaceSlug}
                      currentName={workspaceName}
                      canRename={canRename}
                      canDelete={canDelete}
                      {...(ports === undefined
                        ? {}
                        : {
                            ports: {
                              rename: ports.renameWorkspace,
                              remove: ports.deleteWorkspace
                            }
                          })}
                    />
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      {m.workspace_manage_denied()}
                    </p>
                  )}
                </Panel>
                {adminLinks.length === 0 ? null : (
                  <Panel title={ar ? 'إدارة الشركة' : 'Company administration'}>
                    <ul className="grid gap-2 sm:grid-cols-2">
                      {adminLinks.map((entry) => (
                        <li key={entry.to}>
                          <WorkspaceLink
                            to={entry.to}
                            workspaceSlug={workspaceSlug}
                            className="flex min-h-11 items-center rounded-md border border-border px-3 text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                          >
                            {entry.label}
                          </WorkspaceLink>
                        </li>
                      ))}
                    </ul>
                  </Panel>
                )}
              </div>
            )
          },
          ...(ssoConnections === null
            ? []
            : [
                {
                  value: 'sso',
                  label: m.sso_title(),
                  content: (
                    <Panel title={m.sso_title()}>
                      <div className="grid gap-3">
                        <p className="text-sm text-muted-foreground">
                          {m.sso_description()}
                        </p>
                        <SsoPanel
                          workspaceSlug={workspaceSlug}
                          connections={ssoConnections}
                          viewer={viewer}
                        />
                      </div>
                    </Panel>
                  )
                }
              ]),
          ...(exports === null
            ? []
            : [
                {
                  value: 'exports',
                  label: m.data_export(),
                  content: (
                    <Panel title={m.data_export()}>
                      <WorkspaceExportPanel
                        workspaceSlug={workspaceSlug}
                        segment={exports}
                        {...(ports?.requestExport === undefined
                          ? {}
                          : { requestExport: ports.requestExport })}
                      />
                    </Panel>
                  )
                }
              ])
        ]}
      />
    </WorkspaceShell>
  )
}
