import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { renderWithRouter } from '@/test/router-harness'
import { authClientDouble } from '@/test/fake-auth-client'
import { WorkspaceShell, type StopImpersonating } from './workspace-shell'
import { PreviewProvider } from '@/components/preview-provider'

// The identity line reads the live Better Auth client, whose session hook
// fetches a relative URL no jsdom test can answer — the shared double's
// `useSession` answers the pre-hydration shape the shell must render anyway.
// The sign-out endpoint is the shell's own server call, read straight off
// the client module.
vi.mock('@/lib/auth-client', async () => {
  const { authClientDouble: double } = await import('@/test/fake-auth-client')
  return { authClient: double }
})

const signOut = authClientDouble.signOut
const stopImpersonating = vi.fn<StopImpersonating>()

/** What a gated route's `beforeLoad` puts on the context: the projected session. */
function sessionContext(impersonatedBy: string | null) {
  return {
    session: {
      user: {
        id: 'usr_dev',
        name: 'Product Engineer',
        email: 'engineer@example.com',
        emailVerified: true,
        role: 'user',
        twoFactorEnabled: false
      },
      impersonatedBy
    }
  }
}

async function renderShell(props?: {
  readonly workspaceSlug?: string | null
  readonly unreadCount?: number
  /** The viewer's role; defaults to a member. */
  readonly role?: 'owner' | 'admin' | 'member'
  /** The Better Auth system role of the signed-in user. */
  readonly systemRole?: string | null
  /** The route context the shell is rendered under; gated routes carry `session`. */
  readonly routeContext?: Record<string, unknown>
  /** Router-level context the shell reads back — the remembered workspace. */
  readonly routerContext?: Record<string, unknown>
}) {
  return renderWithRouter(
    <WorkspaceShell
      stopImpersonating={stopImpersonating}
      workspaceSlug={
        props?.workspaceSlug === undefined ? 'starter-lab' : props.workspaceSlug
      }
      viewer={props?.workspaceSlug === null ? null : { role: props?.role ?? 'member' }}
      {...(props?.systemRole === undefined ? {} : { systemRole: props.systemRole })}
      {...(props?.unreadCount === undefined ? {} : { unreadCount: props.unreadCount })}
    >
      <p>Dashboard content</p>
    </WorkspaceShell>,
    renderOptions(props?.routeContext, props?.routerContext)
  )
}

function renderOptions(
  routeContext: Record<string, unknown> | undefined,
  routerContext: Record<string, unknown> | undefined
) {
  return {
    path: '/workspaces/starter-lab',
    destinations: ['/sign-in', '/admin'],
    routeContext: routeContext ?? {},
    routerContext: routerContext ?? {}
  }
}

/** The sidebar's navigation (the bottom bar repeats a few destinations). */
function sidebar() {
  return within(screen.getByRole('navigation', { name: 'Main navigation' }))
}

describe('WorkspaceShell', () => {
  beforeEach(() => {
    signOut.mockClear()
    stopImpersonating.mockReset()
    stopImpersonating.mockResolvedValue(undefined)
  })

  it('keeps preview navigation public and leaves the signed-in workspace memory alone', async () => {
    const remembered = { slug: 'private-workspace', name: 'Private workspace' }
    const { router } = await renderWithRouter(
      <PreviewProvider>
        <WorkspaceShell
          workspaceSlug="starter-lab"
          viewer={{ role: 'owner' }}
          unreadCount={2}
        >
          <p>Preview content</p>
        </WorkspaceShell>
      </PreviewProvider>,
      {
        path: '/demo',
        destinations: ['/demo/settings', '/sign-in'],
        routerContext: { lastWorkspace: remembered },
        routeContext: sessionContext('usr_admin')
      }
    )
    expect(screen.queryByRole('button', { name: 'Open user menu' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Stop impersonating' })).toBeNull()
    expect(router.options.context.lastWorkspace).toEqual(remembered)
    // An owner manages the team from Settings & team; the roster row steps aside.
    expect(sidebar().queryByRole('link', { name: 'Team & permissions' })).toBeNull()
    const settings = sidebar().getByRole('link', { name: 'Settings & team' })
    expect(settings.getAttribute('href')).toBe('/demo/settings')
    fireEvent.click(settings)
    await waitFor(() => expect(router.state.location.pathname).toBe('/demo/settings'))
  })

  it('shows no impersonation banner for an ordinary session or a public page', async () => {
    const { unmount } = await renderShell({ routeContext: sessionContext(null) })
    expect(screen.queryByRole('button', { name: 'Stop impersonating' })).toBeNull()
    unmount()
    await renderShell()
    expect(screen.queryByRole('button', { name: 'Stop impersonating' })).toBeNull()
  })

  it('shows who is impersonated on an impersonation session, and Stop returns to /admin', async () => {
    // The banner reads the route's `session` context (what `requireSession`
    // puts there), so the test renders under a route carrying one.
    const { router } = await renderShell({ routeContext: sessionContext('usr_admin') })
    const banner = screen
      .getAllByRole('status')
      .find((status) => status.textContent.includes('Product Engineer'))
    expect(banner?.textContent).toContain('Product Engineer')
    expect(banner?.textContent).toContain('engineer@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Stop impersonating' }))
    await waitFor(() => expect(stopImpersonating).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin'))
  })

  it('renders the user menu with sign out, and signs out through the port', async () => {
    const { router } = await renderShell()
    // The visit is remembered before it is forgotten.
    await waitFor(() =>
      expect(router.options.context.lastWorkspace).toEqual({
        slug: 'starter-lab',
        name: 'starter-lab',
        recruitmentAccess: null,
        viewer: { role: 'member' }
      })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open user menu' }))
    screen.getByText('Sign out')
    fireEvent.click(screen.getByText('Sign out'))
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
    // Where the user ended up, read off the real router, rather than whether a
    // `navigate` double was called with the right argument.
    await waitFor(() => expect(router.state.location.pathname).toBe('/sign-in'))
    // Session memory does not outlive the session that earned it.
    await waitFor(() => expect(router.options.context.lastWorkspace).toBeNull())
  })

  it('shows the System admin link only to a system admin', async () => {
    // Every other role meets a 404 behind /admin, so the link is a dead end
    // for them — presentation mirrors the route's `requireAdmin` gate.
    await renderShell({ systemRole: 'user' })
    expect(screen.queryByRole('link', { name: 'System admin' })).toBeNull()
    await renderShell()
    expect(screen.queryByRole('link', { name: 'System admin' })).toBeNull()
  })

  it('groups the nav Workspace, Company, then the folded developer tools, then the user rows', async () => {
    // Owner: everything but the hiring work sits in the "More" group, which is
    // open here because the current page is inside it; the user rows close the
    // column after all of them.
    await renderShell({ role: 'owner', systemRole: 'admin' })
    const nav = sidebar()
    const workspaceLabel = nav.getByText('Workspace')
    const companyLabel = nav.getByText('Company')
    const developer = nav.getByText('Developer tools')
    expect(developer.closest('details')?.open).toBe(true)
    expect(developer.closest('details')?.querySelector('summary')?.textContent).toBe(
      'More'
    )
    expect(
      workspaceLabel.compareDocumentPosition(companyLabel) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      companyLabel.compareDocumentPosition(developer) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    for (const link of [
      nav.getByRole('link', { name: 'Account' }),
      nav.getByRole('link', { name: 'System admin' })
    ]) {
      expect(
        developer.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    }
    nav.getByRole('link', { name: 'Settings & team' })
  })

  it('keeps the sidebar column but not its workspace rows when no workspace is in play', async () => {
    await renderShell({ workspaceSlug: null, systemRole: 'admin' })
    expect(screen.queryByRole('link', { name: 'Overview' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Settings & team' })).toBeNull()
    // The degenerate column stays honest: the picker's doorway stands in for
    // the switcher, the user rows still close the column.
    screen.getByRole('link', { name: 'Choose a workspace…' })
    screen.getByRole('link', { name: 'Account' })
    screen.getByRole('link', { name: 'System admin' })
  })

  it('anchors a system surface to the last visited workspace', async () => {
    await renderShell({
      workspaceSlug: null,
      systemRole: 'admin',
      routerContext: {
        lastWorkspace: {
          slug: 'starter-lab',
          name: 'Starter Lab',
          viewer: { role: 'owner' }
        }
      }
    })
    const overview = sidebar().getByRole('link', { name: 'Overview' })
    expect(overview.getAttribute('href')).toBe('/workspaces/starter-lab')
    sidebar().getByRole('link', { name: 'Settings & team' })
    // The switcher names the remembered workspace even with no directory in
    // context to look it up in.
    screen.getByText('Starter Lab')
    screen.getByRole('link', { name: 'Account' })
    screen.getByRole('link', { name: 'System admin' })
  })

  it('hides permission-gated entries from a member and shows them to an owner', async () => {
    // Same nav, same page: the gated rows ask `viewerCan` on the shell's one
    // `viewer` prop, not per-page booleans that flicker between routes.
    const member = await renderShell({ role: 'member' })
    for (const name of [
      'API tokens',
      'Webhook endpoints',
      'Audit trail',
      'Settings & team',
      'Billing'
    ]) {
      expect(screen.queryByRole('link', { name })).toBeNull()
    }
    sidebar().getByRole('link', { name: 'Overview' })
    sidebar().getByRole('link', { name: 'Team & permissions' })
    member.unmount()

    const { unmount } = await renderShell({ role: 'owner' })
    for (const name of [
      'API tokens',
      'Webhook endpoints',
      'Audit trail',
      'Settings & team',
      'Billing'
    ]) {
      sidebar().getByRole('link', { name })
    }
    expect(sidebar().queryByRole('link', { name: 'Team & permissions' })).toBeNull()
    unmount()
  })

  it('renders the unread badge as a link to the notifications route', async () => {
    const { unmount } = await renderShell({ unreadCount: 4 })
    const badge = screen.getByRole('link', { name: '4 unread notifications' })
    expect(badge.getAttribute('href')).toBe('/account/notifications')
    screen.getByText('4')
    unmount()
    await renderShell()
    expect(screen.queryByRole('link', { name: '4 unread notifications' })).toBeNull()
  })
})
