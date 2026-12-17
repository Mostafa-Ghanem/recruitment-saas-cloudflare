import { useSearch, useRouterState } from '@tanstack/react-router'
import { viewerCan, type Viewer } from '@/lib/permissions'
import { previewWorkspaceLocation } from '@/lib/preview-navigation'
import { type WorkspaceView } from '@/lib/workspace-view'
import {
  recruitmentAllows,
  workspaceNav,
  type RecruitmentAccess,
  type WorkspaceNavRow
} from '@/lib/workspace-nav'

/**
 * The visible workspace rows for this viewer, in table order: a row is kept
 * when the viewer holds its workspace permission and its recruitment role
 * admits them. The sidebar and the bottom bar both filter through here (the
 * command palette applies the same two gates), so they never disagree about
 * what a role may open.
 */
export function visibleWorkspaceRows(
  viewer: Viewer,
  recruitmentAccess: RecruitmentAccess | null
): ReadonlyArray<WorkspaceNavRow> {
  return workspaceNav().filter(
    (row) =>
      (row.permission === undefined || viewerCan(viewer, row.permission)) &&
      (row.hiddenWhen === undefined || !viewerCan(viewer, row.hiddenWhen)) &&
      recruitmentAllows(row, recruitmentAccess)
  )
}

/** The part of the location the current-row test reads. */
export type CurrentLocation = {
  readonly pathname: string
  readonly search: Pick<WorkspaceView, 'tab' | 'view' | 'action'>
}

export function useCurrentLocation(): CurrentLocation {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const search = useSearch({ strict: false })
  return {
    pathname,
    search: { tab: search.tab, view: search.view, action: search.action }
  }
}

/** The concrete path a workspace row points at, for the current-page test. */
function workspaceRowPath(
  row: WorkspaceNavRow,
  slug: string,
  preview: boolean
): string {
  if (preview) {
    const location = previewWorkspaceLocation(row.to)
    return 'params' in location ? `/demo/${location.params.section}` : '/demo'
  }
  return row.to.replace('$workspaceSlug', encodeURIComponent(slug))
}

export function pathMatches(current: string, path: string, exact: boolean): boolean {
  const normalized = current.length > 1 ? current.replace(/\/$/, '') : current
  return exact
    ? normalized === path
    : normalized === path || normalized.startsWith(`${path}/`)
}

/**
 * Whether a workspace row is the current page. Rows that address a view of
 * one route (My day, Jobs, Pipeline…) are current only when every key of
 * their view matches the URL, a missing key included — so exactly one of
 * them is marked at a time.
 */
export function isCurrentRow(
  row: WorkspaceNavRow,
  location: CurrentLocation,
  slug: string,
  preview: boolean
): boolean {
  if (
    !pathMatches(
      location.pathname,
      workspaceRowPath(row, slug, preview),
      row.exact ?? false
    )
  ) {
    return false
  }
  const wanted = row.search
  if (wanted === undefined) {
    return true
  }
  return (
    location.search.tab === wanted.tab &&
    location.search.view === wanted.view &&
    location.search.action === wanted.action
  )
}
