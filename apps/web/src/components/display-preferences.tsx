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
  accentPreferences,
  densityPreferences,
  saveUiPreference,
  themePreferences,
  useUiPreferences,
  type AccentPreference,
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

const accentLabels: Record<AccentPreference, () => string> = {
  violet: m.display_accent_violet,
  blue: m.display_accent_blue,
  green: m.display_accent_green,
  orange: m.display_accent_orange,
  rose: m.display_accent_rose,
  graphite: m.display_accent_graphite
}

const densityLabels: Record<DensityPreference, () => string> = {
  comfortable: m.display_density_comfortable,
  compact: m.display_density_compact
}

function Swatch({ accent }: { readonly accent: AccentPreference }) {
  return (
    <span
      aria-hidden="true"
      data-swatch={accent}
      className="size-3.5 shrink-0 rounded-full bg-primary"
    />
  )
}

/**
 * Theme, accent colour and density, as single-choice submenus of the account menu. Both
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
          <Swatch accent={preferences.accent} />
          {m.display_accent()}
        </DropdownMenuSubmenuTrigger>
        <DropdownMenuSubmenuContent>
          <DropdownMenuRadioGroup
            value={preferences.accent}
            onValueChange={(value: string) => {
              const accent = accentPreferences.find((item) => item === value)
              if (accent !== undefined) {
                saveUiPreference('accent', accent)
              }
            }}
          >
            {accentPreferences.map((accent) => (
              <DropdownMenuRadioItem key={accent} value={accent} closeOnClick>
                <Swatch accent={accent} />
                {accentLabels[accent]()}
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
