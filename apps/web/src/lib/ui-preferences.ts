import { useSyncExternalStore } from 'react'
import { createIsomorphicFn } from '@tanstack/react-start'
import { currentRequest } from './request-context'

/**
 * Per-device display preferences: theme, accent colour, density and the
 * desktop sidebar.
 *
 * They live in first-party cookies so the server can paint `<html>` with the
 * right `data-*` attributes on the first byte — no flash of the wrong theme and
 * no layout shift when the sidebar starts collapsed. They are not account data
 * and never leave this browser; the saved account language and time zone stay
 * where they are.
 */
export const themePreferences = ['light', 'dark', 'system'] as const
export const accentPreferences = [
  'violet',
  'blue',
  'green',
  'orange',
  'rose',
  'graphite'
] as const
export const densityPreferences = ['comfortable', 'compact'] as const
export const sidebarPreferences = ['expanded', 'collapsed'] as const

export type ThemePreference = (typeof themePreferences)[number]
export type AccentPreference = (typeof accentPreferences)[number]
export type DensityPreference = (typeof densityPreferences)[number]
export type SidebarPreference = (typeof sidebarPreferences)[number]

export type UiPreferences = {
  readonly theme: ThemePreference
  readonly accent: AccentPreference
  readonly density: DensityPreference
  readonly sidebar: SidebarPreference
}

/** Light is the product default; dark and system are opt-in. */
const defaultUiPreferences: UiPreferences = {
  theme: 'light',
  accent: 'violet',
  density: 'comfortable',
  sidebar: 'expanded'
}

const cookieNames = {
  theme: 'hireflow_theme',
  accent: 'hireflow_accent',
  density: 'hireflow_density',
  sidebar: 'hireflow_sidebar'
} as const

function pick<const T extends ReadonlyArray<string>>(
  allowed: T,
  value: string | undefined,
  fallback: T[number]
): T[number] {
  return allowed.find((item) => item === value) ?? fallback
}

function cookieValue(cookie: string, name: string): string | undefined {
  const prefix = `${name}=`
  return cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length)
}

/** Parses the request's cookie header; unknown values fall back to the defaults. */
export function readUiPreferences(cookie: string): UiPreferences {
  return {
    theme: pick(
      themePreferences,
      cookieValue(cookie, cookieNames.theme),
      defaultUiPreferences.theme
    ),
    accent: pick(
      accentPreferences,
      cookieValue(cookie, cookieNames.accent),
      defaultUiPreferences.accent
    ),
    density: pick(
      densityPreferences,
      cookieValue(cookie, cookieNames.density),
      defaultUiPreferences.density
    ),
    sidebar: pick(
      sidebarPreferences,
      cookieValue(cookie, cookieNames.sidebar),
      defaultUiPreferences.sidebar
    )
  }
}

/** The client reads back what the server painted on `<html>`. */
export function documentUiPreferences(): UiPreferences {
  const data = document.documentElement.dataset
  return {
    theme: pick(themePreferences, data.theme, defaultUiPreferences.theme),
    accent: pick(accentPreferences, data.accent, defaultUiPreferences.accent),
    density: pick(densityPreferences, data.density, defaultUiPreferences.density),
    sidebar: pick(sidebarPreferences, data.sidebar, defaultUiPreferences.sidebar)
  }
}

/**
 * The preferences `<html>` is painted with: the request cookie on the server,
 * the painted attributes on the client — the same value on both sides of
 * hydration, like `presentationSettings`.
 */
export const requestUiPreferences: () => UiPreferences = createIsomorphicFn()
  .server(() => readUiPreferences(currentRequest()?.headers.get('cookie') ?? ''))
  .client(() => clientSnapshot())

const listeners = new Set<() => void>()
let snapshot: UiPreferences | null = null

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function clientSnapshot(): UiPreferences {
  snapshot ??= documentUiPreferences()
  return snapshot
}

/**
 * The server renders from the request cookie and hydration reads the painted
 * attributes, so markup that depends on a preference (the sidebar rail) is
 * identical on both sides.
 */
const serverSnapshot = requestUiPreferences

/**
 * Saves one preference for a year and applies it at once. The attribute
 * change repaints through CSS tokens; React only re-renders the controls.
 */
export function saveUiPreference<K extends keyof UiPreferences>(
  key: K,
  value: UiPreferences[K]
) {
  const secure = location.protocol === 'https:' ? '; Secure' : ''
  // oxlint-disable-next-line unicorn/no-document-cookie -- The server reads it on the next request to paint the first byte.
  document.cookie = `${cookieNames[key]}=${value}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`
  document.documentElement.dataset[key] = value
  snapshot = documentUiPreferences()
  for (const listener of listeners) {
    listener()
  }
}

export function useUiPreferences(): UiPreferences {
  return useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot)
}
