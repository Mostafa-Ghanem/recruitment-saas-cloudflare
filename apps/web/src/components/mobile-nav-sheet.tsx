import { getLocale } from '@b2b-saas-starter/i18n/runtime'
import { MenuIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/components/ui/sheet'
import { SearchButton } from '@/components/command-palette'
import { WorkspaceNav } from '@/components/workspace-nav'
import { type Viewer } from '@/lib/permissions'
import { type SidebarWorkspace } from '@/lib/workspace-directory'
import { type RecruitmentAccess } from '@/lib/workspace-nav'
import { m } from '@b2b-saas-starter/i18n/messages'

/**
 * The narrow-viewport half of the workspace sidebar: the same nav the wide
 * layout renders inline, behind a trigger, plus the search
 * controls the wide header carries on its own. Shared by the signed-in shell
 * and the `/demo` preview shell, which differ only in the nav's inputs.
 */
export function MobileNavSheet({
  open,
  onOpenChange,
  workspace,
  viewer,
  systemRole,
  recruitmentAccess,
  showTrigger = true
}: {
  readonly open: boolean
  readonly onOpenChange: (next: boolean) => void
  readonly workspace: SidebarWorkspace | null
  readonly viewer: Viewer
  readonly systemRole?: string | null | undefined
  readonly recruitmentAccess?: RecruitmentAccess | null | undefined
  /**
   * The header trigger. The signed-in shell opens the sheet from the bottom
   * bar's "More" instead and hides it; the `/demo` preview keeps it.
   */
  readonly showTrigger?: boolean
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {showTrigger ? (
        <SheetTrigger
          render={
            <Button variant="ghost" size="icon" className="lg:hidden">
              <MenuIcon className="size-5" />
              <span className="sr-only">{m.common_open_navigation()}</span>
            </Button>
          }
        />
      ) : null}
      <SheetContent
        side={getLocale() === 'ar' ? 'right' : 'left'}
        className="flex min-h-0 flex-col gap-0 overflow-hidden bg-sidebar text-sidebar-foreground border-sidebar-border"
      >
        <SheetHeader>
          <SheetTitle className="sr-only">{m.common_workspace_navigation()}</SheetTitle>
          <SheetDescription className="sr-only">
            {m.switch_workspace_sections()}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          <WorkspaceNav
            workspace={workspace}
            viewer={viewer}
            systemRole={systemRole}
            recruitmentAccess={recruitmentAccess}
            onNavigate={() => onOpenChange(false)}
          />
          <div className="mt-6 grid gap-4 border-t border-sidebar-border pt-4">
            <SearchButton />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
