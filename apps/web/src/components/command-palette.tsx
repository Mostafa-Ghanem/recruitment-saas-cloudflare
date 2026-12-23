import { Suspense, use, type ReactNode, useEffect, useState } from 'react'
import { SearchIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  CommandPaletteDialog,
  preloadCommandPalette
} from '@/components/command-palette-loader'
import { CommandPaletteContext } from '@/lib/command-palette-context'
import { useClientValue } from '@/lib/client-only-value'
import { type Viewer } from '@/lib/permissions'
import { type RecruitmentAccess } from '@/lib/workspace-nav'
import { m } from '@b2b-saas-starter/i18n/messages'

export function CommandPaletteProvider({
  children,
  viewer = null,
  systemRole = null,
  recruitmentAccess = null
}: {
  readonly children: ReactNode
  readonly viewer?: Viewer
  readonly systemRole?: string | null | undefined
  readonly recruitmentAccess?: RecruitmentAccess | null
}) {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        preloadCommandPalette()
        setOpen((current) => !current)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <CommandPaletteContext
      value={{ open, setOpen, viewer, systemRole, recruitmentAccess }}
    >
      {children}
      {open ? (
        <Suspense fallback={null}>
          <CommandPaletteDialog />
        </Suspense>
      ) : null}
    </CommandPaletteContext>
  )
}

// `navigator.platform` is a browser-only fact that never changes, so it is
// read through `useClientValue` (client snapshot reads the platform, server
// snapshot keeps the ⌘K default) rather than a mount effect flipping state.
// The modern UA-CH `platform` first, with the deprecated-but-universal
// `navigator.platform` behind it: `userAgentData` is absent on Firefox and
// pre-2026 Safari, and both of those run on Macs that own the ⌘ half of the
// shortcut — a missing fallback would label every one of them "Ctrl K".
type NavigatorWithUaData = Navigator & {
  readonly userAgentData?: { readonly platform: string }
}

function isMacPlatform(): boolean {
  const navigatorWithUaData: NavigatorWithUaData = navigator
  const uaData = navigatorWithUaData.userAgentData
  const platform = uaData?.platform ?? navigator.platform
  return platform.toUpperCase().includes('MAC')
}

export function SearchButton() {
  const value = use(CommandPaletteContext)
  const isMac = useClientValue(isMacPlatform, true)

  return (
    <>
      {/* Icon-only below md: below that width the full button is
          `hidden`, which left touch users with no way to open the
          palette except the ⌘K shortcut they do not have. */}
      <Button
        variant="outline"
        size="icon"
        onClick={() => value?.setOpen(true)}
        onMouseEnter={preloadCommandPalette}
        onFocus={preloadCommandPalette}
        aria-label={m.common_search()}
        className="md:hidden"
      >
        <SearchIcon className="size-4" />
      </Button>
      <Button
        variant="outline"
        onClick={() => value?.setOpen(true)}
        onMouseEnter={preloadCommandPalette}
        onFocus={preloadCommandPalette}
        aria-label={m.common_search()}
        className="hidden h-9 w-56 gap-2 rounded-md px-3 text-sm text-muted-foreground md:flex"
      >
        <SearchIcon className="size-4" />
        <span className="flex-1 text-start">{m.common_search_placeholder()}</span>
        <kbd className="flex items-center gap-0.5 rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs">
          {isMac ? (
            <>
              <span className="text-sm leading-none">⌘</span>K
            </>
          ) : (
            'Ctrl K'
          )}
        </kbd>
      </Button>
    </>
  )
}

/** The sidebar's quiet search and command entry, under the workspace switcher. */
export function SidebarSearch({
  collapsed,
  onOpen
}: {
  readonly collapsed: boolean
  /** Closes the mobile sheet before the palette opens. */
  readonly onOpen?: (() => void) | undefined
}) {
  const value = use(CommandPaletteContext)
  if (!value) {
    return null
  }
  return (
    <Button
      variant="ghost"
      size={collapsed ? 'icon' : 'default'}
      aria-label={m.common_search()}
      className={
        collapsed
          ? 'text-muted-foreground'
          : 'w-full justify-start gap-2 px-2 font-normal text-muted-foreground max-lg:min-h-11'
      }
      onMouseEnter={preloadCommandPalette}
      onFocus={preloadCommandPalette}
      onClick={() => {
        onOpen?.()
        value.setOpen(true)
      }}
    >
      <SearchIcon className="size-4" />
      {collapsed ? null : m.common_search()}
    </Button>
  )
}
