# Design

The public site and the HireFlow application share shadcn/ui, Tailwind semantic tokens, and one violet brand identity in two schemes: light (the default) and dark. Public pages distinguish themselves through composition and landing-page display type. The 2D.1 research, prototype and the approved departures from the earlier dark-only design live in [docs/recruitment/design-2d](docs/recruitment/design-2d/PHASE_2D1_UX_AR.md). [PRODUCT.md](PRODUCT.md) defines the audience and voice.

[apps/web/src/index.css](apps/web/src/index.css) is the source of truth for color values, typography tokens, radii, and theme scopes. Component variants own control dimensions. Change those definitions rather than maintaining copies here.

## Colors

Use semantic utilities. Raw colors belong in the stylesheet, apart from the document's theme-color metadata. Every color token is a `light-dark()` pair, so components never branch on the theme and the `dark:` variant stays banned (`starter/no-dark-prefix`).

- Violet `primary` marks the main action or selection; `primary-hover` is its pressed/hover shade. Reserve one primary action per region. `primary-soft` with `primary-ink` text marks the current navigation row and selected chips; `primary-border` outlines them.
- Neutral `secondary` gives an action more weight than outline without competing with primary. `muted`/`surface-2` separate nested content; `accent`/`surface-3` supply hover states. `text-secondary` is the quieter body text; `muted-foreground` the quietest that still clears 4.5:1 on every surface.
- Cards and popovers use the `card`/`popover` surface with a one-pixel `border`; `border-strong` outlines buttons. Input edges use `input` (≥ 3:1 against every surface) and fills use `field`/`field-hover`, so controls stay distinguishable without grey fills.
- `destructive` marks destructive actions and refusals, on `status-danger-soft` when tinted. Use `status-ok`, `status-warn`, and `status-info` (each with a `-soft` fill) for operational states, in charts as well as chrome. `stage-screening` and `stage-offer` are the two recruitment stages that need a hue of their own.
- `signal`/`signal-ink` (amber) mark schematics on public pages. `.band-deep` sinks a landing section one step below the page without changing primary.
- Sidebar components use `sidebar-*` tokens. Overlays use `overlay/80`.

The `.marketing` wrapper owns public typography, prose, and focus treatment. It does not introduce another palette.

## Themes, density and preferences

Light is the default. Dark and "match system" are opt-in from the account menu (Theme), next to Density (comfortable, compact). The choices, and the desktop sidebar's collapsed state, are per-device preferences stored in first-party cookies (`hireflow_theme`, `hireflow_density`, `hireflow_sidebar`) — never account data. The server paints `<html data-theme data-density data-sidebar>` from them on the first byte, so there is no theme flash, no layout shift and no inline script; unknown values fall back to the defaults. Account language and time zone keep their existing server-side preferences.

Compact density tightens Tailwind's `--spacing` step (every padding, gap and row height follows) for long recruitment lists; touch targets keep their explicit 44px floors below `lg`.

## Typography

Self-hosted through Fontsource: `Inter Variable` for Latin and `IBM Plex Sans Arabic` (Arabic subset, weights 400–700) for Arabic, in one stack — Latin glyphs inside Arabic text render in Inter, Arabic glyphs in Plex. `Geist Mono Variable` stays for code and identifiers. The root route preloads the body face of the page's locale. There is no serif: `font-display` is the sans family at semibold with slightly tightened Latin tracking.

Arabic reads one step larger and looser than Latin at the same nominal size: under `dir=rtl` the `text-xs`/`text-sm`/`text-base` tokens become 13/15/17px with 1.6–1.65 line height, headings keep 1.45 line height, and letter-spacing is reset. Use `<bdi>` or the `bidi-plaintext` utility for user-entered names (people, jobs, companies) so mixed Arabic/Latin strings keep their own order and truncate at their own end; never wrap a translated label in a parenthesised duplicate of itself.

| Content                            | Treatment                                                                     |
| ---------------------------------- | ----------------------------------------------------------------------------- |
| Landing hero / section headings    | `font-display`, `text-4xl` to `text-7xl` / `text-3xl` to `text-5xl`, semibold |
| Public / entry-auth page titles    | `font-display text-3xl font-semibold`                                         |
| Workspace / account / admin titles | `font-display text-2xl font-semibold`                                         |
| Article section headings           | `text-xl` h2, `text-base` h3                                                  |
| Card titles                        | `text-lg font-semibold`                                                       |
| Body                               | `text-sm` at every width; long-form prose `text-lg`                           |
| Form controls and their labels     | `text-base` below `md`, `text-sm` above                                       |
| Micro text                         | Mono hints, table headers, and schematic labels only                          |

Use sentence case. Keep input text at 16px on mobile to avoid focus zoom. Micro sizes are unsuitable for prose or interactive labels.

## Layout and shape

Use the four-pixel spacing scale through Tailwind utilities. Public layouts cap at `max-w-7xl`, articles at `max-w-3xl`, and workspace forms and overview at `max-w-4xl`. Member, audit, token, and webhook lists use `max-w-7xl` so comparable records have room to align. Sticky content clears the shared header; anchor offsets must leave headings visible.

The workspace navigation is recruitment-first and role-based (Phase 2D.3). Groups, in order: Daily work (My day, Jobs, Candidates, Hiring pipeline), Decisions (Hiring approvals), Workspace (Overview, Assistant), Company (Team & permissions, Company settings, Billing, Audit trail), Developer tools (API tokens, Webhooks — folded in a disclosure), then the personal rows at the foot. One table ([lib/workspace-nav.tsx](apps/web/src/lib/workspace-nav.tsx)) drives the sidebar, the bottom bar and the command palette; each row declares its workspace permission and the recruitment roles (`admin`, `recruiter`, `manager`, `interviewer`) that use it, so a role never sees a destination it cannot open. The recruitment rows address existing views of the recruitment page through the URL (`?tab=`, `&view=board`, `?action=hires`), which keeps deep links, Back/Forward and the current-row marker exact. The desktop sidebar collapses to a 68px icon rail (labels stay as accessible names and tooltips); below `lg` a bottom bar carries up to four primary destinations of the role plus More, which opens the full navigation sheet. The current row is `primary-soft` with `primary-ink` text; keyboard focus keeps its separate ring. Company names come from the membership directory — never the slug. Settings names the configuration destination; General names its identity tab. Touch controls render at least 44px tall below `md`. Desktop controls use 36px by default; 32px variants are limited to dense row/menu actions.

Corners are soft: 4px (`rounded-sm`) chips and checkboxes, 6px (`rounded-md`) controls, 8px (`rounded-lg`) panels, alerts, menus and list items, 12px (`rounded-xl`) cards and dialogs. Use separators between resource rows and contextual menus for secondary row actions. Search, filters, and pagination belong above or below the list, with selected views retained in the URL. Keep panels flat with one-pixel borders; reserve restrained shadows for floating menus and tooltips, and blur for overlays. Use `bg-muted` for nested content instead of nesting cards.

Tables and resource lists use a compact control for each filterable field. Select
fields open a searchable single-choice list; text, date, and number fields pair
their operator and value in a small popover. Dashed triggers show the selected
value in place, and an All/Any control appears when two or more filters are active.
On mobile, developer lists keep search visible and put filters and sort controls
in a disclosure with their active count. Sort rows run in their listed priority.
Tables put search and filters on the left
of one toolbar and the searchable column picker on the right. Changes reset
pagination and stay in the URL. Audit events and failed deliveries apply the
selected view on the server before paging. Keep field choices tied to each page's
records and translate the controls with the rest of the app.

## Page composition

The overview gives attention the main column and setup a narrower secondary column on wide screens. Notifications use a quieter separated list. Setup progress is a native progress element styled with the shared primary and muted tokens in both Chromium and Firefox; optional developer guidance opens in a disclosure.

Settings align the field explanation and a bounded control on desktop, stacking them on mobile. Save actions sit in a consistent footer. Separate destructive actions from everyday edits without making them the brightest region. Member rows group initials, name, and email; role and actions align at the end.

Audit places its toolbar directly above records. Keep pagination guidance at the footer rather than adding an extra panel heading. Delivery attempts use a status marker, summary, timestamp, and expandable request/response evidence. Diagnostic text has a labeled header, copy feedback, wrapping control, and a keyboard-scrollable body.

Sign-in and sign-up use a dedicated split shell. The form is the primary task, with one h1, a bounded width, and a quiet field background. A desktop-only panel introduces the reference workspace using factual product copy. Mobile keeps the form, legal links, language control, and support. Other authentication steps retain the compact shared shell.

The landing hero gives the value proposition the full width, with a two-line desktop headline and the demo action in the first mobile viewport. Runnable setup commands live in the closing section. Public demo actions consistently say Explore demo.

The request walkthrough exposes all four chapters. A bright Geist claim and a muted explanation share the same large type scale above each code example. The desktop architecture rail stays beside the evidence and marks the current chapter through scroll, focus, and navigation. Mobile uses a compact chapter index and an optional architecture disclosure. Only the supplementary caller comparison is collapsed. Code captions link to the quoted repository files; the response note distinguishes deployment data from the fixture fallback. Provider details, docs, and FAQ use aligned columns, thin rules, and compact spacing.

The public demo section leads with a labeled screenshot of the reference workspace linked to the demo, followed by compact counts from the showcase loader. Refresh `apps/web/public/images/workspace-preview.webp` when overview composition changes: capture `/demo` at 1440 by 1000 pixels and encode it as lossless WebP. Its mobile counterpart, `workspace-preview-mobile.webp`, is captured at 390 by 720 pixels with development tools hidden. Both show sample data. A picture source selects the mobile capture below 640px, keeping the interface readable instead of shrinking desktop chrome. The image loads eagerly just below the hero.

The docs entry redirects directly to Quickstart, preserving the public locale.
The article sidebar keeps the other guides accessible. Demo credential actions fill the sign-in form without
submitting it and focus the password field; dismissing the sheet returns focus
to its trigger. Inactive assistant views link to provider setup.

## Components

- Outline is the default action treatment; ghost suits row actions and dismissals. Confirm destructive changes.
- Alerts use their semantic tint and an icon, not an ordinary card treatment.
- [badge-variants.ts](apps/web/src/lib/badge-variants.ts) maps status and administrative role emphasis to variants. Member rosters use neutral role labels so identity leads the row; the administrative membership editor retains owner emphasis. Mauve means current/selected; unknown free-text status uses outline.
- Docs code blocks keep a fixed dark well (the compiled Shiki theme is tuned for it) in both schemes; landing snippets use scheme-aware token colors.

Avoid gradients, neon glows, glassmorphism, decorative notches, and illustration-heavy marketing. The interface should give commands, data, and decisions visual priority.

## Accessibility

Target WCAG 2.1 AA: body-text contrast at least 4.5:1, large-text and control contrast at least 3:1. Verify actual rendered surfaces, including deep bands and translucent fills. Every token pair below is computed from `index.css` for both schemes, and `apps/web/src/lib/design-contrast.test.ts` recomputes it on every `pnpm run check`, so an edit that drops a pair below its minimum fails the build. `x@20>card` is a 20% tint of `x` over `card`, the fill a badge paints at rest (10%) and on hover (20%).

`--primary` and `--signal` are fills and clear only 3:1 (`primary` on `card` is 3.65:1 in dark), so text uses `--primary-ink` and `--signal-ink`; the same test fails on a `text-primary` or `text-signal` class and on any hardcoded Tailwind palette colour.

2D.2 contrast fix: the audit measured the published-job badge at 1.7:1 in light (a hardcoded `text-emerald-400`) and `text-primary` at 3.3–3.6:1 in dark. Badges now use the status tokens, text uses the ink tokens, and five light hues were darkened within their hue so their 20% tints pass: `destructive` #b9302f→#aa2c2b (4.34→4.87 on its 20% tint), `status-ok` #1d7a45→#196a3c (4.04→4.88), `status-warn` #9a5207→#8f4c07 (4.37→4.83), `status-info` #2563b8→#225cab (4.42→4.85), and `stage-screening` #0e7f86→#0d7a80 (4.46→4.77 on `background`). Dark values are unchanged.

| Pair                                      | Needed | Light | Dark  | Result |
| ----------------------------------------- | ------ | ----- | ----- | ------ |
| `foreground` on `background`              | 4.5:1  | 16.53 | 16.36 | pass   |
| `foreground` on `card`                    | 4.5:1  | 17.69 | 15.44 | pass   |
| `foreground` on `surface-2`               | 4.5:1  | 15.97 | 14.53 | pass   |
| `foreground` on `surface-3`               | 4.5:1  | 14.89 | 13.05 | pass   |
| `foreground` on `sidebar`                 | 4.5:1  | 17.69 | 15.86 | pass   |
| `muted-foreground` on `background`        | 4.5:1  | 5.14  | 6.20  | pass   |
| `muted-foreground` on `card`              | 4.5:1  | 5.50  | 5.85  | pass   |
| `muted-foreground` on `surface-2`         | 4.5:1  | 4.96  | 5.51  | pass   |
| `muted-foreground` on `surface-3`         | 4.5:1  | 4.63  | 4.95  | pass   |
| `muted-foreground` on `sidebar`           | 4.5:1  | 5.50  | 6.01  | pass   |
| `text-secondary` on `background`          | 4.5:1  | 7.20  | 8.77  | pass   |
| `text-secondary` on `card`                | 4.5:1  | 7.70  | 8.28  | pass   |
| `text-secondary` on `surface-2`           | 4.5:1  | 6.95  | 7.79  | pass   |
| `primary-foreground` on `primary`         | 4.5:1  | 5.60  | 4.98  | pass   |
| `primary-foreground` on `primary-hover`   | 4.5:1  | 6.89  | 6.25  | pass   |
| `primary-ink` on `primary-soft`           | 4.5:1  | 6.16  | 7.15  | pass   |
| `primary-ink` on `card`                   | 4.5:1  | 7.14  | 8.29  | pass   |
| `primary-ink` on `background`             | 4.5:1  | 6.67  | 8.78  | pass   |
| `primary-ink` on `surface-2`              | 4.5:1  | 6.44  | 7.80  | pass   |
| `primary-ink` on `primary@10>card`        | 4.5:1  | 6.19  | 7.58  | pass   |
| `primary-ink` on `primary@10>background`  | 4.5:1  | 5.82  | 8.09  | pass   |
| `primary` on `card`                       | 3:1    | 5.60  | 3.65  | pass   |
| `primary` on `background`                 | 3:1    | 5.24  | 3.87  | pass   |
| `destructive` on `card`                   | 4.5:1  | 6.76  | 7.52  | pass   |
| `destructive` on `background`             | 4.5:1  | 6.32  | 7.97  | pass   |
| `destructive` on `status-danger-soft`     | 4.5:1  | 5.87  | 6.66  | pass   |
| `destructive` on `destructive@20>card`    | 4.5:1  | 4.87  | 5.34  | pass   |
| `destructive` on `destructive@10>card`    | 4.5:1  | 5.76  | 6.44  | pass   |
| `destructive-foreground` on `destructive` | 4.5:1  | 6.76  | 7.78  | pass   |
| `status-ok` on `status-ok-soft`           | 4.5:1  | 5.90  | 7.90  | pass   |
| `status-ok` on `card`                     | 4.5:1  | 6.63  | 9.35  | pass   |
| `status-ok` on `background`               | 4.5:1  | 6.20  | 9.91  | pass   |
| `status-ok` on `status-ok@10>card`        | 4.5:1  | 5.72  | 7.82  | pass   |
| `status-ok` on `status-ok@20>card`        | 4.5:1  | 4.88  | 6.26  | pass   |
| `status-warn` on `status-warn-soft`       | 4.5:1  | 5.88  | 8.17  | pass   |
| `status-warn` on `card`                   | 4.5:1  | 6.55  | 9.58  | pass   |
| `status-warn` on `background`             | 4.5:1  | 6.12  | 10.15 | pass   |
| `status-warn` on `status-warn@10>card`    | 4.5:1  | 5.65  | 8.03  | pass   |
| `status-warn` on `status-warn@20>card`    | 4.5:1  | 4.83  | 6.33  | pass   |
| `status-info` on `status-info-soft`       | 4.5:1  | 5.79  | 7.06  | pass   |
| `status-info` on `card`                   | 4.5:1  | 6.59  | 8.17  | pass   |
| `status-info` on `background`             | 4.5:1  | 6.16  | 8.65  | pass   |
| `status-info` on `status-info@10>card`    | 4.5:1  | 5.70  | 6.94  | pass   |
| `status-info` on `status-info@20>card`    | 4.5:1  | 4.85  | 5.61  | pass   |
| `stage-screening` on `card`               | 4.5:1  | 5.11  | 8.90  | pass   |
| `stage-screening` on `background`         | 4.5:1  | 4.77  | 9.43  | pass   |
| `stage-offer` on `card`                   | 4.5:1  | 5.87  | 7.82  | pass   |
| `stage-offer` on `background`             | 4.5:1  | 5.48  | 8.28  | pass   |
| `signal` on `background`                  | 3:1    | 3.95  | 9.64  | pass   |
| `signal-ink` on `background`              | 4.5:1  | 5.85  | 10.27 | pass   |
| `signal-ink` on `card`                    | 4.5:1  | 6.26  | 9.69  | pass   |
| `input` on `background`                   | 3:1    | 3.41  | 3.63  | pass   |
| `input` on `card`                         | 3:1    | 3.65  | 3.42  | pass   |
| `input` on `surface-2`                    | 3:1    | 3.30  | 3.22  | pass   |
| `ring` on `background`                    | 3:1    | 5.24  | 7.66  | pass   |
| `ring` on `card`                          | 3:1    | 5.60  | 7.23  | pass   |

Provide visible two-pixel focus rings with offsets, keyboard navigation, semantic landmarks, a skip link, and accessible names. Honor `prefers-reduced-motion` for every animation. The landing hero, closing section, and authentication shell retain the ambient light rays. Their renderer pauses off-screen and while the document is hidden, and draws a static frame for reduced motion. The hero keeps its brief entrance. Architecture diagrams are static apart from active-node feedback. Status meaning must remain understandable without color.

## Interaction feedback

Keyboard-operated overlays, buttons, switches, accordions, and documentation
jumps settle immediately. Pointer
presses on shared buttons use a small scale response. The document records the
input method before control handlers run, including controls in portals.

Base UI starting and ending states drive interruptible popup and sheet
transitions. Sheets move from their anchored edge; dialogs stay centered.
Reduced motion retains fades and removes movement. The command palette opens
and closes immediately, fits the dynamic viewport, and scrolls its results.
Accordion height transitions reverse from their current position.

Submit buttons reserve spinner space. Copy controls announce success or failure
beside the action and keep the source available for manual selection.
