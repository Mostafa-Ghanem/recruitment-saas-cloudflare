import { EmailDeliveryPanel } from '@/components/email-delivery-panel'
import { InvitationPanel } from '@/components/invitation-panel'
import { InviteMemberForm } from '@/components/invite-member-form'
import { MembersPanel } from '@/components/members-panel'
import { CreateAction, Panel } from '@/components/page/panel'
import { WorkspaceLink } from '@/components/workspace-link'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { viewerCan } from '@/lib/permissions'
import { type WorkspaceMembersPayload } from '@/lib/server/workspace-members'
import { m } from '@b2b-saas-starter/i18n/messages'

/**
 * The team tab of the settings hub (Phase 2D.7): the roster with role changes
 * and removal, the invite sheet and the pending invitations, stacked rather
 * than tabbed so the page holds one level of tabs. Each panel is the members
 * page's own, with its in-app confirmations and server-checked actions.
 */
export function SettingsTeam({
  workspaceSlug,
  team,
  actorUserId,
  ar,
  showRolesLink
}: {
  readonly workspaceSlug: string
  readonly team: WorkspaceMembersPayload
  readonly actorUserId: string
  readonly ar: boolean
  readonly showRolesLink: boolean
}) {
  const { viewer, members, invitations, emailDeliveries, seatUsage } = team
  return (
    <div className="grid min-w-0 gap-6">
      <Panel
        title={m.nav_members()}
        description={m.page_members_description()}
        actions={
          viewerCan(viewer, { invitation: ['create'] }) ? (
            <CreateAction action="invite" title={m.form_invite_member()}>
              <InviteMemberForm workspaceSlug={workspaceSlug} />
            </CreateAction>
          ) : null
        }
      >
        {seatUsage.overLimit ? (
          <Alert>
            <AlertDescription>
              {m.members_seat_limit({
                used: seatUsage.used,
                included: seatUsage.included ?? 0
              })}{' '}
              <WorkspaceLink
                to="/workspaces/$workspaceSlug/billing"
                workspaceSlug={workspaceSlug}
                className="font-medium text-foreground underline underline-offset-4"
              >
                {m.upgrade_plan_to_cover_team()}
              </WorkspaceLink>
            </AlertDescription>
          </Alert>
        ) : null}
        {showRolesLink ? (
          <p className="text-sm text-muted-foreground">
            {ar
              ? 'الدور في الشركة يحدد الإدارة والفوترة. ما يراه العضو في التوظيف يحدده دوره في '
              : 'The company role governs administration and billing. What a member sees in recruitment is set in '}
            <WorkspaceLink
              to="/workspaces/$workspaceSlug/settings"
              workspaceSlug={workspaceSlug}
              search={{ tab: 'roles' }}
              className="font-medium text-primary-ink underline underline-offset-4"
            >
              {ar ? 'أدوار التوظيف' : 'Recruitment roles'}
            </WorkspaceLink>
            .
          </p>
        ) : null}
        <MembersPanel
          workspaceSlug={workspaceSlug}
          members={members}
          viewer={viewer}
          actorUserId={actorUserId}
        />
      </Panel>
      {invitations === null ? null : (
        <InvitationPanel
          workspaceSlug={workspaceSlug}
          viewer={viewer}
          invitations={invitations}
          emailDeliveries={emailDeliveries ?? []}
        />
      )}
      {emailDeliveries === null ? null : (
        <EmailDeliveryPanel records={emailDeliveries} />
      )}
    </div>
  )
}
