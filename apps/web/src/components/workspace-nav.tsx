import { type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronDownIcon, ChevronsUpDownIcon } from 'lucide-react'
import { adminSystemRole, type Viewer } from '@/lib/permissions'
import { type SidebarWorkspace } from '@/lib/workspace-directory'
import { WorkspaceSwitcher } from '@/components/workspace-switcher'
import {
  youNav,
  type RecruitmentAccess,
  type WorkspaceNavRow,
  type YouNavRow
} from '@/lib/workspace-nav'
import {
  isCurrentRow,
  pathMatches,
  useCurrentLocation,
  visibleWorkspaceRows
} from '@/lib/workspace-nav-state'
import { usePreview } from '@/lib/preview-context'
import { previewWorkspaceLocation } from '@/lib/preview-navigation'
import { cn } from '@/lib/utils'
import { m } from '@b2b-saas-starter/i18n/messages'
import { seedWorkspaceRecord } from '@b2b-saas-starter/capabilities/governance/workspace-identity.seed'

const rowClasses =
  'flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-1.5 text-sm text-sidebar-foreground/85 outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring data-[current=true]:bg-primary-soft data-[current=true]:font-medium data-[current=true]:text-primary-ink max-lg:min-h-11 [&_svg]:shrink-0'

/** The rail variant: a square icon target that names itself to assistive tech. */
const railRowClasses = 'size-10 min-h-10 justify-center px-0'

export function WorkspaceNav({
  workspace,
  viewer,
  systemRole,
  recruitmentAccess,
  collapsed = false,
  onNavigate
}: {
  /** The workspace the nav anchors to, or null in the degenerate state. */
  readonly workspace: SidebarWorkspace | null
  readonly viewer: Viewer
  readonly systemRole?: string | null | undefined
  /** The viewer's recruitment role there; null when unknown (no recruitment rows). */
  readonly recruitmentAccess?: RecruitmentAccess | null | undefined
  /** Desktop rail: icons only, labels kept as accessible names. */
  readonly collapsed?: boolean
  readonly onNavigate?: (() => void) | undefined
}) {
  const preview = usePreview()
  const location = useCurrentLocation()
  const access = preview
    ? null
    : (recruitmentAccess ?? workspace?.recruitmentAccess ?? null)

  // Surfaces without a workspace of their own (/account) pass no viewer:
  // the remembered workspace carries the role the rows were filtered by.
  const rows =
    workspace === null
      ? []
      : visibleWorkspaceRows(viewer ?? workspace.viewer ?? null, access)
  const groups: Array<{
    readonly label: string
    readonly rows: Array<WorkspaceNavRow>
  }> = []
  const developerRows: Array<WorkspaceNavRow> = []
  for (const row of rows) {
    if (row.developer === true) {
      developerRows.push(row)
      continue
    }
    const label = row.group ?? ''
    const last = groups.at(-1)
    if (last?.label === label) {
      last.rows.push(row)
    } else {
      groups.push({ label, rows: [row] })
    }
  }
  const youRows = youNav().filter(
    (row) => !(row.adminOnly === true && (preview || systemRole !== adminSystemRole))
  )
  const slug = workspace?.slug ?? ''
  const developerCurrent = developerRows.some((row) =>
    isCurrentRow(row, location, slug, preview)
  )

  function workspaceRow(row: WorkspaceNavRow) {
    return (
      <WorkspaceRowLink
        key={row.key}
        row={row}
        workspaceSlug={slug}
        current={isCurrentRow(row, location, slug, preview)}
        collapsed={collapsed}
        onNavigate={onNavigate}
      />
    )
  }

  return (
    <div className="flex min-h-full flex-col">
      <Link
        to="/"
        onClick={onNavigate}
        aria-label={collapsed ? 'HireFlow' : undefined}
        className={cn(
          'flex items-center gap-2 rounded-md font-semibold outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
          collapsed && 'justify-center'
        )}
      >
        <img
          src="/assets/starter-logo.png"
          alt=""
          width={32}
          height={32}
          className="size-8 shrink-0"
        />
        {collapsed ? null : <span>HireFlow</span>}
      </Link>
      {collapsed ? null : (
        // The switcher sits above the nav on every surface; the mobile sheet
        // renders the same component, so both close on pick. Without a
        // workspace in play the slot becomes the picker's doorway.
        <div className="mt-5">
          {preview ? (
            <div className="truncate rounded-md border border-sidebar-border px-3 py-2 text-sm font-medium">
              {seedWorkspaceRecord.name}
            </div>
          ) : (
            <WorkspaceChoice workspace={workspace} onNavigate={onNavigate} />
          )}
        </div>
      )}
      <nav
        aria-label={m.main_navigation()}
        className={cn('mt-4 flex flex-1 flex-col', collapsed && 'items-center')}
      >
        {groups.map((group) => (
          <div key={group.label} className="grid gap-0.5">
            <GroupLabel label={group.label} collapsed={collapsed} />
            {group.rows.map(workspaceRow)}
          </div>
        ))}
        <DeveloperRows
          rows={developerRows}
          open={developerCurrent}
          collapsed={collapsed}
          render={workspaceRow}
        />
        <div
          className={cn(
            'mt-auto grid gap-0.5 pt-6',
            collapsed && 'justify-items-center'
          )}
        >
          {youRows.map((row) => (
            <YouRowLink
              key={row.key}
              row={row}
              current={pathMatches(location.pathname, row.to, row.exact ?? false)}
              collapsed={collapsed}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </nav>
    </div>
  )
}

/** A section's visible label, or a hairline divider in the rail. */
function GroupLabel({
  label,
  collapsed
}: {
  readonly label: string
  readonly collapsed: boolean
}) {
  if (collapsed) {
    return (
      <div aria-hidden="true" className="mx-auto my-2 h-px w-6 bg-sidebar-border" />
    )
  }
  return (
    <p className="px-2.5 pt-4 pb-1 text-xs font-medium text-muted-foreground">
      {label}
    </p>
  )
}

/**
 * API tokens and webhooks: owner/admin integrations (the rows are permission
 * gated), folded behind a disclosure so they never crowd the recruiting work.
 * The rail lists them as icons after a divider.
 */
function DeveloperRows({
  rows,
  open,
  collapsed,
  render
}: {
  readonly rows: ReadonlyArray<WorkspaceNavRow>
  readonly open: boolean
  readonly collapsed: boolean
  readonly render: (row: WorkspaceNavRow) => ReactNode
}) {
  if (rows.length === 0) {
    return null
  }
  if (collapsed) {
    return (
      <div className="grid gap-0.5">
        <GroupLabel label={m.nav_developer_tools()} collapsed />
        {rows.map(render)}
      </div>
    )
  }
  return (
    <details className="group/dev mt-3" open={open}>
      <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between rounded-md px-2.5 py-1.5 text-xs font-medium text-muted-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring max-lg:min-h-11 [&::-webkit-details-marker]:hidden">
        {m.nav_developer_tools()}
        <ChevronDownIcon
          aria-hidden="true"
          className="size-4 transition-transform group-open/dev:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="mt-0.5 grid gap-0.5">{rows.map(render)}</div>
    </details>
  )
}

function RowContent({
  icon,
  label,
  collapsed
}: {
  readonly icon: ReactNode
  readonly label: string
  readonly collapsed: boolean
}) {
  return (
    <>
      {icon}
      <span className={collapsed ? 'sr-only' : 'min-w-0 truncate'}>{label}</span>
    </>
  )
}

/**
 * One workspace row. It threads the slug and the view the row addresses (the
 * preview shell maps it onto its synthetic locations instead), and marks
 * itself current from the URL rather than from the router's default match,
 * which cannot tell views of one route apart.
 */
export function WorkspaceRowLink({
  row,
  workspaceSlug,
  current,
  collapsed = false,
  short = false,
  className,
  onNavigate
}: {
  readonly row: WorkspaceNavRow
  /** The bottom bar: the short label shows, the full one names the link. */
  readonly short?: boolean
  readonly workspaceSlug: string
  readonly current: boolean
  readonly collapsed?: boolean
  readonly className?: string
  readonly onNavigate?: (() => void) | undefined
}) {
  const preview = usePreview()
  const location = preview
    ? previewWorkspaceLocation(row.to)
    : { to: row.to, params: { workspaceSlug } }
  return (
    <Link
      {...location}
      search={row.search ?? {}}
      {...(row.hash === undefined ? {} : { hash: row.hash })}
      onClick={onNavigate}
      title={collapsed ? row.label : undefined}
      aria-label={short && row.shortLabel !== undefined ? row.label : undefined}
      aria-current={current ? 'page' : undefined}
      data-current={current}
      data-nav-key={row.key}
      className={className ?? cn(rowClasses, collapsed && railRowClasses)}
    >
      <RowContent
        icon={row.icon}
        label={short ? (row.shortLabel ?? row.label) : row.label}
        collapsed={collapsed}
      />
    </Link>
  )
}

/** A user-level row; in the preview, Account sends to sign-in instead. */
function YouRowLink({
  row,
  current,
  collapsed,
  onNavigate
}: {
  readonly row: YouNavRow
  readonly current: boolean
  readonly collapsed: boolean
  readonly onNavigate?: (() => void) | undefined
}) {
  const preview = usePreview()
  const accountExit = preview && row.to === '/account'
  const label = accountExit ? m.demo_try_sign_in() : row.label
  return (
    <Link
      to={accountExit ? '/sign-in' : row.to}
      reloadDocument={row.to === '/help'}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      aria-current={current ? 'page' : undefined}
      data-current={current}
      className={cn(rowClasses, collapsed && railRowClasses)}
    >
      <RowContent icon={row.icon} label={label} collapsed={collapsed} />
    </Link>
  )
}

function WorkspaceChoice({
  workspace,
  onNavigate
}: {
  readonly workspace: SidebarWorkspace | null
  readonly onNavigate?: (() => void) | undefined
}) {
  if (workspace !== null) {
    return (
      <WorkspaceSwitcher
        workspaceSlug={workspace.slug}
        fallbackName={workspace.name}
        onNavigate={onNavigate}
      />
    )
  }
  return (
    <Link
      to="/workspaces"
      onClick={onNavigate}
      className="flex w-full items-center justify-between gap-2 rounded-md border border-sidebar-border bg-sidebar-accent/50 px-3 py-2 text-sm font-medium text-sidebar-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
    >
      {m.workspace_choose()}
      <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  )
}
