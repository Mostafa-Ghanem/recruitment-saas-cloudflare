import { Fragment, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { ChevronDownIcon, ChevronsUpDownIcon } from 'lucide-react'
import { adminSystemRole, type Viewer } from '@/lib/permissions'
import { type SidebarWorkspace } from '@/lib/workspace-directory'
import { SidebarSearch } from '@/components/command-palette'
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
  'flex min-h-8 items-center gap-2 rounded-md px-2 py-1 text-sm text-sidebar-foreground/85 outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring data-[current=true]:bg-sidebar-accent data-[current=true]:font-medium data-[current=true]:text-foreground data-[current=true]:[&_svg]:text-primary-ink max-lg:min-h-11 [&_svg]:shrink-0'

/** The rail variant: a square icon target that names itself to assistive tech. */
const railRowClasses = 'size-9 min-h-9 justify-center px-0'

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
  // The five hiring destinations stay in view; everything else folds away.
  const primaryRows = rows.filter((row) => row.primary === true)
  const moreRows = rows.filter((row) => row.primary !== true && row.developer !== true)
  const developerRows = rows.filter((row) => row.developer === true)
  const youRows = youNav().filter(
    (row) => !(row.adminOnly === true && (preview || systemRole !== adminSystemRole))
  )
  const slug = workspace?.slug ?? ''
  // Open when the current page is inside it, or when it is all there is.
  const moreOpen =
    primaryRows.length === 0 ||
    [...moreRows, ...developerRows].some((row) =>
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
      {/* One quiet top row: the mark leads home, the switcher names the company. */}
      <div className="flex items-center gap-2">
        <Link
          to="/"
          onClick={onNavigate}
          aria-label="HireFlow"
          className="shrink-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
        >
          <img
            src="/assets/starter-logo.png"
            alt=""
            width={24}
            height={24}
            className="size-6"
          />
        </Link>
        {collapsed ? null : (
          // The mobile sheet renders the same component, so both close on pick.
          // Without a workspace in play the slot becomes the picker's doorway.
          <div className="min-w-0 flex-1">
            {preview ? (
              <div className="truncate px-2 py-1 text-sm font-medium">
                {seedWorkspaceRecord.name}
              </div>
            ) : (
              <WorkspaceChoice workspace={workspace} onNavigate={onNavigate} />
            )}
          </div>
        )}
      </div>
      <div className="mt-2">
        <SidebarSearch collapsed={collapsed} onOpen={onNavigate} />
      </div>
      <nav
        aria-label={m.main_navigation()}
        className={cn('mt-4 flex flex-1 flex-col', collapsed && 'items-center')}
      >
        <div className="grid gap-px">{primaryRows.map(workspaceRow)}</div>
        <MoreRows
          rows={moreRows}
          developerRows={developerRows}
          open={moreOpen}
          collapsed={collapsed}
          render={workspaceRow}
        />
        <div
          className={cn(
            'mt-auto grid gap-px pt-6',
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
    <p className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">{label}</p>
  )
}

/**
 * Overview, assistant, company administration and the developer integrations,
 * folded behind one disclosure so they never crowd the hiring work. The rows
 * stay permission gated. The rail lists them as icons after a divider.
 */
function MoreRows({
  rows,
  developerRows,
  open,
  collapsed,
  render
}: {
  readonly rows: ReadonlyArray<WorkspaceNavRow>
  readonly developerRows: ReadonlyArray<WorkspaceNavRow>
  readonly open: boolean
  readonly collapsed: boolean
  readonly render: (row: WorkspaceNavRow) => ReactNode
}) {
  if (rows.length + developerRows.length === 0) {
    return null
  }
  const content = (
    <>
      {rows.map((row, index) => (
        <Fragment key={row.key}>
          {row.group === rows[index - 1]?.group ? null : (
            <GroupLabel label={row.group ?? ''} collapsed={collapsed} />
          )}
          {render(row)}
        </Fragment>
      ))}
      {developerRows.length === 0 ? null : (
        <>
          <GroupLabel label={m.nav_developer_tools()} collapsed={collapsed} />
          {developerRows.map(render)}
        </>
      )}
    </>
  )
  if (collapsed) {
    return (
      <div className="grid gap-px">
        <GroupLabel label={m.nav_more()} collapsed />
        {content}
      </div>
    )
  }
  return (
    <details className="group/more mt-3" open={open}>
      <summary className="flex min-h-8 cursor-pointer list-none items-center gap-2 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-sidebar-ring max-lg:min-h-11 [&::-webkit-details-marker]:hidden">
        <ChevronDownIcon
          aria-hidden="true"
          className="size-4 transition-transform group-not-open/more:-rotate-90 motion-reduce:transition-none rtl:group-not-open/more:rotate-90"
        />
        {m.nav_more()}
      </summary>
      <div className="mt-px grid gap-px">{content}</div>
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
      className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-sm font-medium text-sidebar-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
    >
      {m.workspace_choose()}
      <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  )
}
