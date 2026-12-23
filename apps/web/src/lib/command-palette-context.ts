import { createContext } from 'react'
import { type Viewer } from '@/lib/permissions'
import { type RecruitmentAccess } from '@/lib/workspace-nav'

type CommandPaletteContextValue = {
  readonly open: boolean
  readonly setOpen: (open: boolean) => void
  readonly viewer: Viewer
  readonly systemRole: string | null
  /** The viewer's recruitment role, so the palette lists the sidebar's rows. */
  readonly recruitmentAccess: RecruitmentAccess | null
}

export const CommandPaletteContext = createContext<CommandPaletteContextValue | null>(
  null
)
