import { cn } from '@/lib/utils'
import { SupportDetails } from '@/components/support-details'
import { type ComponentProps, type ReactNode, useEffect, useState } from 'react'
import { Link, useMatch, useRouter } from '@tanstack/react-router'
import {
  BellIcon,
  LogOutIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  ShieldIcon,
  UserRoundIcon
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSubmenu,
  DropdownMenuSubmenuContent,
  DropdownMenuSubmenuTrigger,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useServerAction } from '@/hooks/use-server-action'
import { authClient } from '@/lib/auth-client'
import { SearchButton, CommandPaletteProvider } from '@/components/command-palette'
import { ImpersonationBanner } from '@/components/impersonation-banner'
import { ActionFeedback } from '@/components/page/action-feedback'
import { useImpersonation, type StopImpersonating } from '@/lib/impersonation'
import { adminSystemRole, type Viewer } from '@/lib/permissions'
import {
  findWorkspace,
  lastVisitedWorkspace,
  rememberWorkspace,
  useWorkspaceDirectory,
  type SidebarWorkspace
} from '@/lib/workspace-directory'
import { WorkspaceNav } from '@/components/workspace-nav'
import { PreviewShell } from '@/components/preview-shell'
import { MobileNavSheet } from '@/components/mobile-nav-sheet'
import { MobileBottomNav } from '@/components/mobile-bottom-nav'
import { saveUiPreference, useUiPreferences } from '@/lib/ui-preferences'
import { usePreview } from '@/lib/preview-context'
import { m } from '@b2b-saas-starter/i18n/messages'
import { LanguageSwitcher } from '@/components/language-switcher'
import { DisplayPreferencesMenu } from '@/components/display-preferences'

export { type StopImpersonating }

export function WorkspaceShell(
  props: ComponentProps<typeof AuthenticatedWorkspaceShell>
) {
  const preview = usePreview()
  return preview ? (
    <PreviewShell unreadCount={props.unreadCount} layout={props.layout}>
      {props.children}
    </PreviewShell>
  ) : (
    <AuthenticatedWorkspaceShell {...props} />
  )
}

function AuthenticatedWorkspaceShell({
  children,
  layout = 'standard',
  unreadCount,
  workspaceSlug,
  viewer,
  systemRole,
  stopImpersonating
}: {
  readonly children: ReactNode
  readonly layout?: 'standard' | 'wide' | undefined
  /**
   * Unread-notification badge count. Omit on surfaces without a workspace
   * notification feed (e.g. /admin) — no badge is rendered.
   */
  readonly unreadCount?: number
  /**
   * Current workspace slug. Pass `null` on non-workspace surfaces (e.g.
   * /admin): the sidebar then anchors to the last workspace the user visited
   * (router context) instead of emptying the column — see `sidebarWorkspace`
   * below.
   */
  readonly workspaceSlug: string | null
  /**
   * The viewer from the page's loader payload (`viewer: { role }`). The nav
   * asks `viewerCan` per gated row from this one value, so the same entries
   * are visible on every workspace page — the owner sees API tokens and
   * Webhooks on the dashboard exactly as on the webhooks page. Pass `null` on
   * surfaces without a workspace viewer; the gated rows stay hidden.
   */
  readonly viewer: Viewer
  /**
   * The signed-in user's Better Auth system role, when the route's session
   * context carries one. The "System admin" link renders only for
   * `admin` — every other role meets a 404 behind it, so the link was a dead
   * end for them.
   */
  readonly systemRole?: string | null | undefined
  /** The impersonation banner's one server call, forwarded for tests. */
  readonly stopImpersonating?: StopImpersonating | undefined
}) {
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const { sidebar } = useUiPreferences()
  const collapsed = sidebar === 'collapsed'
  // The viewer's recruitment role, resolved once by the workspace layout's
  // `beforeLoad`; null on surfaces outside a workspace.
  const recruitmentAccess =
    useMatch({ from: '/workspaces/$workspaceSlug', shouldThrow: false })?.context
      .recruitmentAccess ?? null
  // Read off the route context rather than threaded in: every gated route
  // carries `session`, and the banner has to show on all of them (ADR 0054).
  const impersonation = useImpersonation()
  // The sign-out call lives at the shell level so its failure can outlive the
  // menu that triggered it — a closed dropdown must not swallow the error.
  const router = useRouter()
  const signingOut = useServerAction(
    async () => {
      await authClient.signOut()
      // The remembered workspace is session memory: the next sign-in in this
      // tab may be someone else, and they have no business seeing which
      // workspace the last session had open.
      rememberWorkspace(router, null)
      await router.navigate({ to: '/sign-in' })
    },
    { failureMessage: m.auth_sign_out_failed(), invalidate: false }
  )
  const directory = useWorkspaceDirectory()
  const viewerRole = viewer?.role ?? null
  // The header names the workspace on every page. The directory carries the
  // display name; the slug is the fallback when the page's payload has none.
  const workspaceName =
    workspaceSlug === null
      ? null
      : (findWorkspace(directory, workspaceSlug)?.name ?? workspaceSlug)
  // The workspace the sidebar anchors to: the surface's own when it has one,
  // else the last one the user visited. `null` is the degenerate state (first
  // visit, no workspace opened yet) — the column keeps its shape and points
  // at the picker instead of pretending there is nothing to navigate.
  const sidebarWorkspace: SidebarWorkspace | null =
    workspaceSlug === null
      ? lastVisitedWorkspace(router)
      : {
          slug: workspaceSlug,
          name: workspaceName ?? workspaceSlug,
          recruitmentAccess,
          viewer
        }
  // Remember the visited workspace (client-session memory in router context)
  // so the next non-workspace surface can anchor its sidebar to it.
  useEffect(() => {
    if (workspaceSlug === null || workspaceName === null) {
      return
    }
    rememberWorkspace(router, {
      slug: workspaceSlug,
      name: workspaceName,
      recruitmentAccess,
      viewer: viewerRole === null ? null : { role: viewerRole }
    })
  }, [router, workspaceSlug, workspaceName, recruitmentAccess, viewerRole])
  return (
    // prettier-ignore
    <CommandPaletteProvider viewer={viewer} systemRole={systemRole} recruitmentAccess={recruitmentAccess}>
      <div className="grid min-h-dvh bg-background lg:grid-cols-[var(--sidebar-width)_minmax(0,1fr)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-50 focus:rounded-md focus:bg-primary px-3 py-2 text-sm focus:text-primary-foreground"
      >
        {m.common_skip_to_content()}
      </a>
      <aside
        id="workspace-sidebar"
        className={cn('sticky top-0 hidden h-dvh flex-col overflow-y-auto border-e border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex', collapsed ? 'items-center px-2 py-3' : 'p-3')}
      >
        <div className="flex-1">
          <WorkspaceNav
            workspace={sidebarWorkspace}
            viewer={viewer}
            systemRole={systemRole}
            recruitmentAccess={recruitmentAccess}
            collapsed={collapsed}
          />
        </div>
        {/* Collapsing keeps every destination one click away as an icon
            rail; the choice persists per device (cookie) so the server
            paints the same width on the next page — no layout shift. */}
        <Button
          type="button"
          variant="ghost"
          size={collapsed ? 'icon' : 'default'}
          aria-controls="workspace-sidebar"
          aria-expanded={!collapsed}
          title={collapsed ? m.nav_expand_sidebar() : undefined}
          className={cn('mt-3 text-muted-foreground aria-expanded:bg-transparent', collapsed ? '' : 'justify-start gap-2')}
          onClick={() => saveUiPreference('sidebar', collapsed ? 'expanded' : 'collapsed')}
        >
          {collapsed ? (
            <PanelLeftOpenIcon aria-hidden="true" className="size-4 rtl:-scale-x-100" />
          ) : (
            <PanelLeftCloseIcon aria-hidden="true" className="size-4 rtl:-scale-x-100" />
          )}
          <span className={collapsed ? 'sr-only' : undefined}>
            {collapsed ? m.nav_expand_sidebar() : m.nav_collapse_sidebar()}
          </span>
        </Button>
      </aside>
      <div className="min-w-0">
        {impersonation === null ? null : (
          <ImpersonationBanner
            impersonation={impersonation}
            {...(stopImpersonating === undefined ? {} : { stopImpersonating })}
          />
        )}
        <div>
          <header className="flex min-h-14 items-center gap-1.5 border-b border-border px-2 sm:gap-4 sm:px-6">
            <MobileNavSheet
              open={mobileNavOpen}
              onOpenChange={setMobileNavOpen}
              workspace={sidebarWorkspace}
              viewer={viewer}
              systemRole={systemRole}
              recruitmentAccess={recruitmentAccess}
              showTrigger={sidebarWorkspace === null}
            />
            {workspaceSlug === null ? (
              <div className="min-w-0 flex-1" />
            ) : (
              <Link
                to="/workspaces/$workspaceSlug"
                params={{ workspaceSlug }}
                // The sidebar's switcher names the company on wide screens;
                // the header takes over when it is a rail or a bottom bar.
                className={cn('min-w-0 flex-1 truncate text-sm font-medium text-foreground hover:underline underline-offset-4', !collapsed && 'lg:invisible')}
                title={workspaceName ?? workspaceSlug}
              >
                {/* Plaintext bidi lets an Arabic company name truncate at its
                    own end inside an English header, and vice versa. */}
                <span className="block truncate bidi-plaintext">
                  {workspaceName}
                </span>
              </Link>
            )}
            {/* The secondary controls move into the mobile sheet below md. */}
            <div className="shrink-0">
              <LanguageSwitcher />
            </div>
            <div className="hidden shrink-0 md:block lg:hidden">
              <SearchButton />
            </div>
            {unreadCount === undefined ? null : (
              // The badge is the notification feed's one always-visible entry
              // point: it lands on the user-level notifications route, where
              // the unread kinds are managed — same count, same label, now
              // clickable.
              <Badge
                variant="neutral"
                className="gap-1 font-mono tabular-nums max-md:min-h-11 max-md:min-w-11"
                render={
                  <Link
                    to="/account/notifications"
                    aria-label={m.unread_notifications({ count: unreadCount })}
                  />
                }
              >
                <BellIcon className="size-3" />
                {unreadCount}
              </Badge>
            )}
            <UserMenu
              workspaceSlug={workspaceSlug}
              signingOut={signingOut}
              systemRole={systemRole}
            />
          </header>
          {signingOut.error === null ? null : (
            <div className="border-b border-border px-4 py-2 sm:px-6">
              <ActionFeedback error={signingOut.error} />
            </div>
          )}
        </div>
        {/* Forms keep a reading width; operational lists can use the available space. */}
        {/* Below lg the bottom bar overlays the page: reserve its height. */}
        <main id="main-content" tabIndex={-1} className={cn('px-4 py-8 sm:px-8 outline-none', sidebarWorkspace !== null && 'max-lg:pb-28')}>
          <div className={cn('mx-auto grid w-full min-w-0 grid-cols-1 gap-8', layout === 'wide' ? 'max-w-7xl' : 'max-w-4xl')}>
            {children}
            <footer className="border-t border-border pt-6">
              <SupportDetails
                routeName={workspaceSlug === null ? 'application' : 'workspace'}
                workspaceId={
                  workspaceSlug === null
                    ? undefined
                    : findWorkspace(directory, workspaceSlug)?.id
                }
              />
            </footer>
          </div>
        </main>
      </div>
      </div>
      <MobileBottomNav
        workspace={sidebarWorkspace}
        viewer={viewer}
        recruitmentAccess={recruitmentAccess}
        moreOpen={mobileNavOpen}
        onMore={() => setMobileNavOpen(true)}
      />
    </CommandPaletteProvider>
  )
}

/**
 * The header's account menu: the signed-in identity, Account settings, a
 * switch-workspace submenu fed by the same directory the sidebar switcher
 * reads, and sign-out. The identity line hydrates client-side — the session
 * never rides the SSR payload (see `RouteSession`).
 */
function UserMenu({
  workspaceSlug,
  signingOut,
  systemRole
}: {
  readonly workspaceSlug: string | null
  /** The shell's own sign-out action, sliced to what the menu needs. */
  readonly signingOut: {
    readonly run: () => void
    readonly pending: boolean
    readonly error: string | null
  }
  readonly systemRole?: string | null | undefined
}) {
  const session = authClient.useSession()
  const router = useRouter()
  const directory = useWorkspaceDirectory()
  const admin = systemRole === adminSystemRole
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon" aria-label={m.open_user_menu()} />}
      >
        <UserRoundIcon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="px-2 py-1.5">
          {/* The identity line: name and email, once the client session hook
              has answered; a quiet placeholder before that. */}
          <p className="truncate text-sm font-medium">
            {session.data?.user.name ?? m.signed_in()}
          </p>
          {session.data === null ? null : (
            <p className="truncate text-xs text-muted-foreground">
              {session.data.user.email}
            </p>
          )}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void router.navigate({ to: '/account' })}>
          <UserRoundIcon />
          {m.nav_account()}
        </DropdownMenuItem>
        <DisplayPreferencesMenu />
        {directory !== null && directory.length > 0 ? (
          <DropdownMenuSubmenu>
            <DropdownMenuSubmenuTrigger>
              {m.common_switch_workspace()}
            </DropdownMenuSubmenuTrigger>
            <DropdownMenuSubmenuContent>
              {directory.map(({ workspace }) => (
                <DropdownMenuItem
                  key={workspace.id}
                  disabled={workspace.slug === workspaceSlug}
                  onClick={() =>
                    void router.navigate({
                      to: '/workspaces/$workspaceSlug',
                      params: { workspaceSlug: workspace.slug }
                    })
                  }
                >
                  <span className="min-w-0 truncate">{workspace.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubmenuContent>
          </DropdownMenuSubmenu>
        ) : null}
        {admin ? (
          <DropdownMenuItem onClick={() => void router.navigate({ to: '/admin' })}>
            <ShieldIcon />
            {m.nav_system_admin()}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signingOut.pending}
          onClick={() => signingOut.run()}
        >
          <LogOutIcon />
          {m.sign_out()}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
