import { MenuIcon } from 'lucide-react'
import { m } from '@b2b-saas-starter/i18n/messages'
import { Button } from '@/components/ui/button'
import { WorkspaceRowLink } from '@/components/workspace-nav'
import {
  isCurrentRow,
  useCurrentLocation,
  visibleWorkspaceRows
} from '@/lib/workspace-nav-state'
import { type Viewer } from '@/lib/permissions'
import { usePreview } from '@/lib/preview-context'
import { type SidebarWorkspace } from '@/lib/workspace-directory'
import { type RecruitmentAccess } from '@/lib/workspace-nav'
import { cn } from '@/lib/utils'

const itemClasses =
  'flex min-h-14 min-w-0 flex-1 basis-0 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 text-[0.65625rem] leading-tight font-medium text-muted-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[current=true]:text-primary-ink text-center [&_svg]:size-5 [&>span]:line-clamp-2 [&>span]:max-w-full [&>span]:whitespace-normal'

/**
 * The phone and tablet navigation (below `lg`): up to four primary
 * destinations the viewer's role can use, then "More", which opens the full
 * navigation sheet. The four come from the same filtered table as the sidebar
 * (`mobile` rows), so a role never sees a destination it cannot open; a
 * member without recruitment access gets the workspace rows instead.
 */
export function MobileBottomNav({
  workspace,
  viewer,
  recruitmentAccess,
  moreOpen,
  onMore
}: {
  readonly workspace: SidebarWorkspace | null
  readonly viewer: Viewer
  readonly recruitmentAccess: RecruitmentAccess | null
  readonly moreOpen: boolean
  readonly onMore: () => void
}) {
  const preview = usePreview()
  const location = useCurrentLocation()
  if (workspace === null) {
    return null
  }
  const rows = visibleWorkspaceRows(
    viewer ?? workspace.viewer ?? null,
    preview ? null : (recruitmentAccess ?? workspace.recruitmentAccess ?? null)
  )
  const primary = rows.filter((row) => row.mobile === true)
  const shown = (
    primary.length > 0
      ? primary
      : rows.filter((row) => row.key === 'overview' || row.key === 'assistant')
  ).slice(0, 4)
  return (
    <nav
      aria-label={m.nav_quick_navigation()}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-safe-area backdrop-blur-sm lg:hidden"
    >
      <div className="mx-auto flex max-w-xl items-stretch p-1">
        {shown.map((row) => (
          <WorkspaceRowLink
            key={row.key}
            row={row}
            workspaceSlug={workspace.slug}
            current={isCurrentRow(row, location, workspace.slug, preview)}
            short
            className={itemClasses}
          />
        ))}
        <Button
          type="button"
          variant="ghost"
          onClick={onMore}
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          className={cn(
            itemClasses,
            'h-auto hover:bg-transparent aria-expanded:bg-transparent aria-expanded:text-primary-ink'
          )}
        >
          <MenuIcon aria-hidden="true" />
          <span>{m.nav_more()}</span>
        </Button>
      </div>
    </nav>
  )
}
