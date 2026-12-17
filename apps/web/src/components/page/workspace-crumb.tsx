import { findWorkspace, useWorkspaceDirectory } from '@/lib/workspace-directory'
import { WorkspaceLink } from '@/components/workspace-link'
import { type ReactNode } from 'react'

/**
 * The one breadcrumb entry every workspace sub-page shares: the workspace
 * itself, linking back to its overview. The label is the company's display
 * name from the membership directory every workspace page provides; the slug
 * (an internal identifier) shows only where no directory is in context.
 */
export function WorkspaceCrumb({
  workspaceSlug,
  children
}: {
  readonly workspaceSlug: string
  readonly children?: ReactNode
}) {
  // The company's display name from the membership directory; the slug is
  // an internal identifier and only the last resort.
  const name =
    findWorkspace(useWorkspaceDirectory(), workspaceSlug)?.name ?? workspaceSlug
  return (
    <WorkspaceLink to="/workspaces/$workspaceSlug" workspaceSlug={workspaceSlug}>
      {children ?? <span className="bidi-plaintext">{name}</span>}
    </WorkspaceLink>
  )
}
