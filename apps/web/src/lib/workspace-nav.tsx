import { type ReactNode } from 'react'
import {
  BadgeCheckIcon,
  BriefcaseBusinessIcon,
  Building2Icon,
  CalendarCheck2Icon,
  CreditCardIcon,
  HelpCircleIcon,
  HistoryIcon,
  KanbanIcon,
  KeyRoundIcon,
  LayoutDashboardIcon,
  ShieldIcon,
  SparklesIcon,
  UserRoundIcon,
  UsersIcon,
  UsersRoundIcon,
  WebhookIcon
} from 'lucide-react'
import { type PermissionRequest } from '@b2b-saas-starter/authz/client'
import { m } from '@b2b-saas-starter/i18n/messages'
import { type WorkspaceView } from '@/lib/workspace-view'

export type WorkspaceNavTarget =
  | '/workspaces/$workspaceSlug'
  | '/workspaces/$workspaceSlug/assistant'
  | '/workspaces/$workspaceSlug/recruitment'
  | '/workspaces/$workspaceSlug/api-tokens'
  | '/workspaces/$workspaceSlug/billing'
  | '/workspaces/$workspaceSlug/members'
  | '/workspaces/$workspaceSlug/settings'
  | '/workspaces/$workspaceSlug/audit'
  | '/workspaces/$workspaceSlug/webhooks'

/** Nav targets outside any workspace: the user-level rows. */
export type YouNavTarget = '/account' | '/admin' | '/help'

/**
 * The viewer's recruitment access in the workspace, as the server resolves it
 * (`authorizedWorkspace`): owners and admins are `admin`; a member carries the
 * assignment an admin gave them, or `none`. Presentation only — every
 * recruitment read and write is still authorized on the server.
 */
export type RecruitmentAccess =
  | 'admin'
  | 'recruiter'
  | 'manager'
  | 'interviewer'
  | 'none'

const everyRecruitmentRole: ReadonlyArray<RecruitmentAccess> = [
  'admin',
  'recruiter',
  'manager',
  'interviewer'
]
const recruitingRoles: ReadonlyArray<RecruitmentAccess> = ['admin', 'recruiter']
/** Members given a hiring role: their navigation is their hiring work only. */
const hiringMembers: ReadonlyArray<RecruitmentAccess> = [
  'recruiter',
  'manager',
  'interviewer'
]

/** The URL-held recruitment views a row deep-links to. */
type RecruitmentSearch = Pick<WorkspaceView, 'tab' | 'view' | 'action'>

/** Fields shared by every nav row, whichever surface it targets. */
type NavRow = {
  /** Stable identity: several rows can share one route and differ by view. */
  readonly key: string
  readonly label: string
  /**
   * The section label this row renders under. Rows sharing a group render
   * beneath one label, in table order: recruitment work first, then the
   * workspace tools, the company administration, the developer platform and
   * the user-level rows. Optional because the command palette defends on
   * `row.group === undefined`; every row below declares one.
   */
  readonly group?: string
  readonly icon: ReactNode
  /** For rows whose read is itself a permission: the viewer must hold it. */
  readonly permission?: PermissionRequest
  /**
   * The row steps aside for a viewer holding this permission, because another
   * row already leads them to the same place (Team inside Settings & team).
   */
  readonly hiddenWhen?: PermissionRequest
  /** Match the link exactly, or every subpage would also mark it current. */
  readonly exact?: boolean
  /**
   * Renders only for a system admin: /admin 404s for every other role (the
   * route keeps its own `requireAdmin` gate — this is presentation, not
   * enforcement).
   */
  readonly adminOnly?: boolean
}

export type WorkspaceNavRow = NavRow & {
  readonly to: WorkspaceNavTarget
  /**
   * The recruitment roles that see the row. Absent: every workspace member.
   * A row a role cannot use is absent rather than a dead end.
   */
  readonly recruitment?: ReadonlyArray<RecruitmentAccess>
  /**
   * Recruitment roles the row is left out for, to keep their navigation short.
   * Presentation only: the route behind it stays open to them.
   */
  readonly notFor?: ReadonlyArray<RecruitmentAccess>
  /**
   * The view the row opens. It is also the row's identity on the page: the
   * row is current only when every key here matches the URL (a missing key
   * must be missing), so "My day" and "Jobs" are never current together.
   */
  readonly search?: RecruitmentSearch
  /** In-page anchor scrolled to after navigating (the list under Today). */
  readonly hash?: string
  /** One of the five rows always in view; the rest fold under "More". */
  readonly primary?: boolean
  /** Listed under "Developer tools" inside the "More" group. */
  readonly developer?: boolean
  /** One of the four primary destinations of the mobile bottom bar. */
  readonly mobile?: boolean
  /** The bottom bar's label when the full one would not fit a phone column. */
  readonly shortLabel?: string
}

export type YouNavRow = NavRow & {
  readonly to: YouNavTarget
}

/** Whether the viewer's recruitment access admits the row. */
export function recruitmentAllows(
  row: WorkspaceNavRow,
  access: RecruitmentAccess | null
): boolean {
  if (access !== null && row.notFor?.includes(access) === true) {
    return false
  }
  if (row.recruitment === undefined) {
    return true
  }
  return access !== null && row.recruitment.includes(access)
}

/**
 * The workspace-scoped nav rows (Phase 2D.3, recruitment first): target,
 * label, section, the view a recruitment row deep-links to, and the gates a
 * viewer must pass — a workspace permission (`viewerCan`, the same pure
 * `authorize()` the server guard uses) and, for recruitment rows, the
 * recruitment roles that use them. Only implemented destinations appear:
 * Jobs, Candidates, Pipeline and Approvals are the existing recruitment views,
 * addressed through the URL. The command palette generates its workspace
 * entries from this same table.
 */
export function workspaceNav(): ReadonlyArray<WorkspaceNavRow> {
  const recruitment = '/workspaces/$workspaceSlug/recruitment'
  return [
    {
      key: 'my-day',
      primary: true,
      to: recruitment,
      label: m.nav_my_day(),
      group: m.nav_group_daily(),
      icon: <CalendarCheck2Icon className="size-4" />,
      recruitment: everyRecruitmentRole,
      search: { tab: undefined, view: undefined, action: undefined },
      mobile: true
    },
    {
      key: 'jobs',
      primary: true,
      to: recruitment,
      label: m.nav_jobs(),
      group: m.nav_group_daily(),
      icon: <BriefcaseBusinessIcon className="size-4" />,
      recruitment: recruitingRoles,
      search: { tab: 'jobs', view: undefined, action: undefined },
      hash: 'ats-list'
    },
    {
      key: 'candidates',
      primary: true,
      to: recruitment,
      label: m.nav_candidates(),
      group: m.nav_group_daily(),
      icon: <UsersRoundIcon className="size-4" />,
      recruitment: recruitingRoles,
      search: { tab: 'candidates', view: undefined, action: undefined },
      hash: 'ats-list',
      mobile: true
    },
    {
      key: 'pipeline',
      primary: true,
      to: recruitment,
      label: m.nav_pipeline(),
      group: m.nav_group_daily(),
      icon: <KanbanIcon className="size-4" />,
      recruitment: recruitingRoles,
      search: { tab: 'candidates', view: 'board', action: undefined },
      hash: 'ats-list',
      mobile: true,
      shortLabel: m.nav_short_pipeline()
    },
    {
      // The pending-hires panel is rendered for owners and admins only.
      key: 'approvals',
      primary: true,
      to: recruitment,
      label: m.nav_approvals(),
      group: m.nav_group_decisions(),
      icon: <BadgeCheckIcon className="size-4" />,
      recruitment: ['admin'],
      search: { tab: undefined, view: undefined, action: 'hires' },
      hash: 'ats-hires',
      mobile: true,
      shortLabel: m.nav_short_approvals()
    },
    {
      key: 'overview',
      to: '/workspaces/$workspaceSlug',
      label: m.nav_overview(),
      notFor: hiringMembers,
      group: m.nav_workspace_group(),
      icon: <LayoutDashboardIcon className="size-4" />,
      exact: true
    },
    {
      key: 'assistant',
      to: '/workspaces/$workspaceSlug/assistant',
      label: m.nav_assistant(),
      notFor: hiringMembers,
      group: m.nav_workspace_group(),
      icon: <SparklesIcon className="size-4" />
    },
    {
      // A member reads the roster here. Owners and admins manage the team,
      // invitations and recruitment roles from Settings & team (2D.7), so the
      // row steps aside for them; the route itself is unchanged.
      key: 'members',
      to: '/workspaces/$workspaceSlug/members',
      label: m.nav_team(),
      notFor: hiringMembers,
      group: m.nav_group_company(),
      icon: <UsersIcon className="size-4" />,
      hiddenWhen: { organization: ['update'] }
    },
    {
      // Company administration is an owner/admin task: a member could only
      // read these pages, so the rows stay out of their navigation. The
      // routes themselves are unchanged and keep their own guards.
      key: 'settings',
      to: '/workspaces/$workspaceSlug/settings',
      label: m.nav_company_settings(),
      group: m.nav_group_company(),
      icon: <Building2Icon className="size-4" />,
      permission: { organization: ['update'] }
    },
    {
      key: 'billing',
      to: '/workspaces/$workspaceSlug/billing',
      label: m.nav_billing(),
      group: m.nav_group_company(),
      icon: <CreditCardIcon className="size-4" />,
      permission: { organization: ['update'] }
    },
    {
      key: 'audit',
      to: '/workspaces/$workspaceSlug/audit',
      label: m.nav_audit_trail(),
      group: m.nav_group_company(),
      icon: <HistoryIcon className="size-4" />,
      permission: { auditLog: ['read'] }
    },
    {
      key: 'api-tokens',
      to: '/workspaces/$workspaceSlug/api-tokens',
      label: m.nav_api_tokens(),
      group: m.nav_developer_tools(),
      icon: <KeyRoundIcon className="size-4" />,
      permission: { apiToken: ['list'] },
      developer: true
    },
    {
      key: 'webhooks',
      to: '/workspaces/$workspaceSlug/webhooks',
      label: m.nav_webhook_endpoints(),
      group: m.nav_developer_tools(),
      icon: <WebhookIcon className="size-4" />,
      permission: { webhook: ['list'] },
      developer: true
    }
  ]
}

/**
 * The user-level rows that close the sidebar. The sidebar and the command
 * palette both render them from this table, so the two surfaces cannot drift
 * on label, target, or the admin gate.
 */
export function youNav(): ReadonlyArray<YouNavRow> {
  return [
    {
      key: 'account',
      to: '/account',
      label: m.nav_account(),
      group: m.nav_you_group(),
      icon: <UserRoundIcon className="size-4" />,
      exact: true
    },
    {
      key: 'admin',
      to: '/admin',
      label: m.nav_system_admin(),
      group: m.nav_you_group(),
      icon: <ShieldIcon className="size-4" />,
      exact: true,
      adminOnly: true
    },
    {
      key: 'help',
      to: '/help',
      label: m.public_meta_support(),
      group: m.nav_you_group(),
      icon: <HelpCircleIcon className="size-4" />,
      exact: true
    }
  ]
}
