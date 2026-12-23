import { localeLinks } from '@/lib/i18n-seo'
import * as m from '@b2b-saas-starter/i18n/messages'
import { getLocale } from '@b2b-saas-starter/i18n/runtime'
import { InteractionModality } from '@/components/interaction-modality'
import { LocaleBootstrap } from '@/components/locale-preferences'
import { presentationSettings } from '@/lib/i18n'
// Self-hosted faces (2D.2): Inter (variable) for Latin, IBM Plex Sans Arabic
// for Arabic — only its Arabic subset, in the four weights the UI uses; Latin
// glyphs inside Arabic text fall through to Inter. Geist Mono stays for code.
import '@fontsource-variable/inter/index.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css'
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css'
import '@fontsource-variable/geist-mono/index.css'
// The above-the-fold text face for each locale, resolved by Vite so the
// preload href always matches the emitted asset. Without a preload the font
// starts loading two round-trips deep (CSS → font file) after first paint.
import interLatinWoff2 from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import plexArabicWoff2 from '@fontsource/ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2?url'
import { type QueryClient } from '@tanstack/react-query'
import { lazy, Suspense, type ReactNode } from 'react'
import {
  createRootRouteWithContext,
  HeadContent,
  Outlet,
  Scripts
} from '@tanstack/react-router'
import { Toaster } from '@/components/ui/sonner'
import { ClientTelemetry } from '@/lib/client-telemetry'
import { rootDataServerFn } from '@/lib/server/root-data'
import { type SidebarWorkspace } from '@/lib/workspace-directory'
import { requestUiPreferences } from '@/lib/ui-preferences'
import appCss from '../index.css?url'

// Browser `theme-color` meta requires literal color values — cannot use CSS
// vars. The page background of each scheme (index.css `--background`).
const THEME_COLOR_LIGHT = '#f7f7f9'
const THEME_COLOR_DARK = '#0e0e12'

// Named lazy loader: the devtools bundle must stay out of the production
// graph, so the import is deferred behind this one binding.
async function loadRouterDevtools() {
  const devtools = await import('@tanstack/react-router-devtools')
  return { default: devtools.TanStackRouterDevtools }
}

const TanStackRouterDevtools = import.meta.env.DEV
  ? lazy(loadRouterDevtools)
  : () => null

type RouterAppContext = {
  queryClient: QueryClient
  /**
   * Client-session memory for the last workspace visited: the workspace
   * shell writes it, surfaces without a workspace of their own (/account,
   * /admin, the picker) read it back so the sidebar keeps its shape instead
   * of collapsing to a logo. Declared here — the one owner of the router
   * context's shape — so the read/write helpers in
   * `lib/workspace-directory.ts` type it instead of asserting past it.
   * Server renders always start at `null`: never a cross-request fact.
   */
  lastWorkspace: SidebarWorkspace | null
}

export const Route = createRootRouteWithContext<RouterAppContext>()({
  // Server-side only: hands the browser beacon their public config, and tells
  // the public header whether the visitor is signed in. Undefined telemetry
  // fields keep Cloudflare Web Analytics inactive in the browser (see
  // lib/client-telemetry.tsx). The payload crosses through a server fn whose
  // env-bag and session reads live behind a dynamic import — the root route
  // is the one route the code splitter cannot split, so a static import of
  // the reader would ride the entry chunk every page preloads, pinning
  // `env/server`'s Effect Schema chunk with it.
  beforeLoad: ({ location }) => ({ canonicalPath: location.pathname }),
  loader: async () => rootDataServerFn(),
  head: ({ match }) => ({
    meta: [
      { charSet: 'utf8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { name: 'referrer', content: 'strict-origin' },
      { title: 'HireFlow' },
      {
        name: 'description',
        content: m.shell_description()
      },
      {
        name: 'theme-color',
        content: THEME_COLOR_LIGHT,
        media: '(prefers-color-scheme: light)'
      },
      {
        name: 'theme-color',
        content: THEME_COLOR_DARK,
        media: '(prefers-color-scheme: dark)'
      },
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: 'HireFlow' },
      { name: 'twitter:card', content: 'summary' }
    ],
    links: [
      ...localeLinks(match.context.canonicalPath),
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', type: 'image/png', href: '/assets/favicon.png' },
      /* Preload the body face the page's locale paints first: the family
         names in index.css resolve to the fontsource `@font-face` rules,
         which otherwise start loading two round-trips deep. */
      {
        rel: 'preload',
        href: getLocale() === 'ar' ? plexArabicWoff2 : interLatinWoff2,
        as: 'font',
        type: 'font/woff2',
        crossOrigin: 'anonymous'
      }
    ]
  }),
  component: RootComponent
})

function RootComponent() {
  const { telemetry } = Route.useLoaderData()
  return (
    <RootDocument>
      <ClientTelemetry config={telemetry} />
      <Outlet />
    </RootDocument>
  )
}

function RootDocument({ children }: { readonly children: ReactNode }) {
  const settings = presentationSettings()
  const ui = requestUiPreferences()
  return (
    // Theme, density and sidebar are painted from the preference cookies on
    // the server, so the first byte already has the right scheme — no flash,
    // no inline script. index.css resolves every token from `data-theme`.
    <html
      lang={getLocale()}
      dir={getLocale() === 'ar' ? 'rtl' : 'ltr'}
      data-theme={ui.theme}
      data-accent={ui.accent}
      data-density={ui.density}
      data-sidebar={ui.sidebar}
      data-time-zone={settings.timeZone}
      data-authenticated={String(settings.authenticated)}
      data-needs-time-zone={String(settings.needsTimeZone)}
    >
      <head>
        <HeadContent />
      </head>
      <body>
        <InteractionModality />
        <LocaleBootstrap />
        {children}
        {/* No `richColors`: success/warning paint from the same status tokens
              as badges and alerts (see ui/sonner.tsx), not Sonner's own hex. */}
        <Toaster
          containerAriaLabel={m.shell_toast_notifications()}
          toastOptions={{ closeButtonAriaLabel: m.shell_toast_close() }}
        />
        {import.meta.env.DEV && (
          <Suspense>
            <TanStackRouterDevtools position="bottom-right" />
          </Suspense>
        )}
        <Scripts />
      </body>
    </html>
  )
}
