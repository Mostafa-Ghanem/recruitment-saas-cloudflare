import { type SsoConnection } from '@b2b-saas-starter/capabilities/governance/workspace-sso-connections'
import { type WorkspaceViewer } from '@/lib/permissions'

import { type WorkspaceExportsSegment } from './workspace-exports'

/**
 * The workspace settings payload types, in a **client-safe** module — the
 * client-safe half of the `workspace-settings.effects.ts` split; see
 * apps/web/AGENTS.md for the rule and `scripts/assert-client-boundary.mjs`
 * for the enforcement. The route loads them through the settings hub
 * (`settings-hub.ts`, Phase 2D.7), whose server function holds the decode.
 *
 * The behaviour is tested as the plain loader function in the effects file
 * (`workspace-settings.test.ts`), driven directly with fixture actors.
 */

/**
 * The workspace settings payload, assembled per actor.
 *
 * Settings is the workspace's own identity surface: rename and delete. The
 * membership surface (roster, invitations) lives on the members page and the
 * developer surfaces (tokens, webhooks) own their pages — this payload once
 * carried pointer segments for all of them, which duplicated every other
 * page's data on a page that renders none of it.
 *
 * The exception is Single sign-on (ADR 0069): the connection list is security
 * posture (`sso:list`, withheld from members), and the settings page hosts the
 * management surface — so its segment rides here, soft-gated like every
 * second-permission segment. The DTO the capability returns is secret-free.
 *
 * `viewer` carries the actor's workspace role to the client, where the same
 * pure `authorize()` decides whether a control renders. The server enforcing
 * the mutation permissions is the boundary; the client check is what stops a
 * member being shown a form that would only fail on submit.
 */
export type WorkspaceSettingsPayload = {
  readonly viewer: WorkspaceViewer | null
  /** The workspace itself; every member may read its own name. */
  readonly workspaceName: string
  readonly unreadCount: number
  /** `null` for an actor without `sso:list`: the read never ran. */
  readonly ssoConnections: ReadonlyArray<SsoConnection> | null
  /**
   * Workspace data export (ADR 0055): owner-only, so `null` for every other
   * role — the card is absent, not disabled. Present, it carries whether this
   * deployment can produce exports at all, so the page explains an
   * unconfigured bucket instead of offering a button that fails.
   */
  readonly exports: WorkspaceExportsSegment | null
}

/** Decoded once by `loadSettingsHubServerFn`, which calls this page's handler. */
export type WorkspaceSettingsInput = { readonly workspaceSlug: string }
