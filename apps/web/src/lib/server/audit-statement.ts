/**
 * An audit event as a D1 statement, so it commits in the same batch as the
 * change it records. `guard` writes it only while the condition holds.
 * Metadata holds ids, counts and reasons; never names or contact details.
 */
export function auditStatement(
  db: D1Database,
  event: {
    workspaceId: string
    actorUserId: string
    type: string
    targetType: string
    targetId: string
    metadata?: Readonly<Record<string, string | number>>
  },
  guard?: { sql: string; params: ReadonlyArray<string> }
) {
  return db
    .prepare(`INSERT INTO audit_events
      (id,workspace_id,actor_user_id,actor_type,event_type,target_type,target_id,metadata,created_at)
      SELECT ?,?,?,'user',?,?,?,?,? WHERE ${guard?.sql ?? '1'}`)
    .bind(
      `aud_${crypto.randomUUID()}`,
      event.workspaceId,
      event.actorUserId,
      event.type,
      event.targetType,
      event.targetId,
      JSON.stringify(event.metadata ?? {}),
      new Date().toISOString(),
      ...(guard?.params ?? [])
    )
}
