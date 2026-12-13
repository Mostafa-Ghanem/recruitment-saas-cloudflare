import { type ReactNode } from 'react'
import { MonitorIcon, MoonIcon, Rows3Icon, SunIcon } from 'lucide-react'
import { m } from '@b2b-saas-starter/i18n/messages'
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSubmenu,
  DropdownMenuSubmenuContent,
  DropdownMenuSubmenuTrigger
} from '@/components/ui/dropdown-menu'
import {
  densityPreferences,
  saveUiPreference,
  themePreferences,
  useUiPreferences,
  type DensityPreference,
  type ThemePreference
} from '@/lib/ui-preferences'

const themeLabels: Record<ThemePreference, () => string> = {
  light: m.display_theme_light,
  dark: m.display_theme_dark,
  system: m.display_theme_system
}

const themeIcons: Record<ThemePreference, ReactNode> = {
  light: <SunIcon aria-hidden="true" />,
  dark: <MoonIcon aria-hidden="true" />,
  system: <MonitorIcon aria-hidden="true" />
}

const densityLabels: Record<DensityPreference, () => string> = {
  comfortable: m.display_density_comfortable,
  compact: m.display_density_compact
}

/**
 * Theme and density, as two single-choice submenus of the account menu. Both
 * apply at once (CSS tokens repaint) and persist per device in a cookie, so
 * the next server render paints the same choice before any script runs.
 */
export function DisplayPreferencesMenu() {
  const preferences = useUiPreferences()
  return (
    <>
      <DropdownMenuSubmenu>
        <DropdownMenuSubmenuTrigger>
          {themeIcons[preferences.theme]}
          {m.display_theme()}
        </DropdownMenuSubmenuTrigger>
        <DropdownMenuSubmenuContent>
          <DropdownMenuRadioGroup
            value={preferences.theme}
            onValueChange={(value: string) => {
              const theme = themePreferences.find((item) => item === value)
              if (theme !== undefined) {
                saveUiPreference('theme', theme)
              }
            }}
          >
            {themePreferences.map((theme) => (
              <DropdownMenuRadioItem key={theme} value={theme} closeOnClick>
                {themeLabels[theme]()}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubmenuContent>
      </DropdownMenuSubmenu>
      <DropdownMenuSubmenu>
        <DropdownMenuSubmenuTrigger>
          <Rows3Icon aria-hidden="true" />
          {m.display_density()}
        </DropdownMenuSubmenuTrigger>
        <DropdownMenuSubmenuContent>
          <DropdownMenuRadioGroup
            value={preferences.density}
            onValueChange={(value: string) => {
              const density = densityPreferences.find((item) => item === value)
              if (density !== undefined) {
                saveUiPreference('density', density)
              }
            }}
          >
            {densityPreferences.map((density) => (
              <DropdownMenuRadioItem key={density} value={density} closeOnClick>
                {densityLabels[density]()}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuSubmenuContent>
      </DropdownMenuSubmenu>
    </>
  )
}
